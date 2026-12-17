-- Phase 5 migration — one employee-code prefix per owner.
--
-- Run in Supabase Dashboard -> SQL Editor AFTER phase4-migration.sql.
-- Additive/idempotent: safe to re-run.
--
-- Changes from the old code module:
--   * The company-level "Employee ID prefix" is removed.
--   * Owners no longer type a custom ID per employee.
--   * The owner sets ONE code on their account (at least 4 letters/numbers).
--     Every employee of that owner is numbered CODE-001, CODE-002, … across
--     all of that owner's companies. Changing the owner code renumbers them.

-- ---------------------------------------------------------------------------
-- 1. Owner code on the profile
-- ---------------------------------------------------------------------------

alter table profiles add column if not exists owner_code text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_owner_code_valid') then
    alter table profiles add constraint profiles_owner_code_valid
      check (
        owner_code is null
        or btrim(owner_code) = ''
        or btrim(owner_code) ~ '^[A-Za-z0-9]{4,}$'
      );
  end if;
end $$;

create or replace function owner_code_prefix(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select left(upper(coalesce(nullif(btrim(owner_code), ''), 'EMP')), 10)
  from profiles where id = p_user_id;
$$;

-- ---------------------------------------------------------------------------
-- 2. Renumber existing codes to be unique per owner
-- ---------------------------------------------------------------------------

-- Older data used one prefix per company, so the same number could exist in
-- two companies of one owner. Move every owner's workers out of the way, then
-- number them in created order with their existing prefix (or EMP).
do $$
declare
  r_owner record;
  r_emp record;
  v_prefix text;
  v_num int;
begin
  for r_owner in select distinct user_id from employees loop
    select upper(regexp_replace(employee_code, '-[0-9]+$', ''))
      into v_prefix
    from employees
    where user_id = r_owner.user_id
      and employee_code is not null
      and employee_code ~ '-[0-9]+$'
    order by created_at, id
    limit 1;

    v_prefix := left(coalesce(nullif(v_prefix, ''), 'EMP'), 10);

    update employees
    set employee_code = 'OWNERTMP-' || id::text
    where user_id = r_owner.user_id;

    v_num := 0;
    for r_emp in
      select id from employees where user_id = r_owner.user_id order by created_at, id
    loop
      v_num := v_num + 1;
      update employees
      set employee_code = v_prefix || '-' || lpad(v_num::text, 3, '0')
      where id = r_emp.id;
    end loop;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Remove the company-prefix code machinery
-- ---------------------------------------------------------------------------

drop trigger if exists companies_refresh_codes on companies;
drop trigger if exists companies_refresh_auto_codes on companies;
drop function if exists refresh_company_employee_codes();
drop function if exists refresh_company_auto_codes();
drop function if exists refresh_auto_employee_codes(uuid);

drop index if exists employees_company_code_key;
create unique index if not exists employees_owner_code_key
  on employees (user_id, employee_code)
  where employee_code is not null;

-- ---------------------------------------------------------------------------
-- 4. Code generation — one owner prefix, sequential across all companies
-- ---------------------------------------------------------------------------

create or replace function generate_employee_code(p_company_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_prefix text;
  v_num int := 1;
  v_code text;
begin
  select user_id into v_user_id from companies where id = p_company_id;
  v_prefix := coalesce(owner_code_prefix(v_user_id), 'EMP');

  select coalesce(max((regexp_replace(employee_code, '^.*-', ''))::int), 0) + 1
  into v_num
  from employees
  where user_id = v_user_id
    and employee_code ~ '-[0-9]+$';

  loop
    v_code := v_prefix || '-' || lpad(v_num::text, 3, '0');
    exit when not exists (
      select 1 from employees
      where user_id = v_user_id and employee_code = v_code
    );
    v_num := v_num + 1;
  end loop;

  return v_code;
end;
$$;

-- Every new employee gets a code from the owner's prefix. Moving a worker to
-- another company of the same owner keeps their code; there is no typed-ID
-- path any more.
create or replace function set_employee_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.employee_code := generate_employee_code(new.company_id);
  elsif new.company_id is distinct from old.company_id then
    new.employee_code := old.employee_code;
  end if;
  return new;
end;
$$;

drop trigger if exists employees_set_code on employees;
create trigger employees_set_code
  before insert or update of company_id, employee_code on employees
  for each row execute function set_employee_code();

-- Changing the owner code renumbers every employee of that owner. Temporary
-- codes avoid unique-index collisions while the final numbers are assigned.
create or replace function refresh_owner_employee_codes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefix text;
  r_emp record;
  v_num int := 0;
begin
  v_prefix := coalesce(owner_code_prefix(new.id), 'EMP');

  update employees
  set employee_code = 'OWNERTMP-' || id::text
  where user_id = new.id;

  for r_emp in
    select id from employees where user_id = new.id order by created_at, id
  loop
    v_num := v_num + 1;
    update employees
    set employee_code = v_prefix || '-' || lpad(v_num::text, 3, '0')
    where id = r_emp.id;
  end loop;

  return new;
end;
$$;

drop trigger if exists profiles_refresh_owner_codes on profiles;
create trigger profiles_refresh_owner_codes
  after update of owner_code on profiles
  for each row execute function refresh_owner_employee_codes();

-- These are internal helpers; the app only reads the resulting employee codes.
revoke all on function owner_code_prefix(uuid) from public, anon, authenticated;
revoke all on function generate_employee_code(uuid) from public, anon, authenticated;
revoke all on function refresh_owner_employee_codes() from public, anon, authenticated;

-- PostgREST caches column names, so pick up profiles.owner_code immediately.
notify pgrst, 'reload schema';
