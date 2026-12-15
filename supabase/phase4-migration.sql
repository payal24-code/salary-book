-- Phase 4 migration — carried-forward advance balances and archived employees.
--
-- Run in Supabase Dashboard -> SQL Editor AFTER phase3-migration.sql.
-- Additive/idempotent; safe to re-run.
--
-- Decisions:
--   * An advance is no longer deducted simply because of its date. The owner
--     records how much of the worker's advance balance is used in each cycle;
--     the unused balance carries forward to later cycles.
--   * Archiving applies to employees only. An archived employee is frozen and
--     hidden from every normal screen until restored from the Archive tile.

-- ---------------------------------------------------------------------------
-- 1. Archived employees
-- ---------------------------------------------------------------------------

alter table employees add column if not exists archived boolean not null default false;
alter table employees add column if not exists archived_at timestamptz;
alter table employees add column if not exists archived_by uuid references auth.users(id);

create index if not exists employees_archived_idx on employees (archived);

-- The employee row itself is frozen too. Only the archive flag may change, so
-- Restore works but a frozen worker's name/wage/company cannot be edited.
create or replace function guard_archived_employee_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and old.archived then
    raise exception 'Archived employee "%" is frozen. Restore them from Archive before deleting.', old.name;
  end if;

  if tg_op = 'UPDATE' and old.archived then
    if new.archived is distinct from old.archived then
      return new; -- restoring the employee is the one allowed change
    end if;
    raise exception 'Archived employee "%" is frozen. Restore them from Archive before making changes.', old.name;
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists archived_guard_employee_row on employees;
create trigger archived_guard_employee_row before update or delete on employees
  for each row execute function guard_archived_employee_row();

-- ---------------------------------------------------------------------------
-- 2. Advance applications (how much of the balance a cycle actually used)
-- ---------------------------------------------------------------------------

create table if not exists advance_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  month text not null, -- cycle key, 'YYYY-MM'
  amount numeric not null default 0 check (amount >= 0),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, month)
);

create index if not exists advance_applications_company_month_idx
  on advance_applications (employee_id, month);

alter table advance_applications enable row level security;

drop policy if exists "owner manages advance applications" on advance_applications;
create policy "owner manages advance applications" on advance_applications for all
  using (
    (user_id = auth.uid() and exists (
      select 1 from employees e where e.id = employee_id and e.user_id = auth.uid()
    ))
    or is_admin()
  )
  with check (
    (user_id = auth.uid() and exists (
      select 1 from employees e where e.id = employee_id and e.user_id = auth.uid()
    ))
    or is_admin()
  );

grant select, insert, update, delete on advance_applications to authenticated;

-- Archived employees are frozen: no child-row writes until they are restored.
-- Cascade cleanup during a deliberate permanent delete is still allowed.
create or replace function guard_archived_employee_writes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_employee_id uuid;
  v_name text;
begin
  if tg_op = 'DELETE' then
    v_employee_id := old.employee_id;
  else
    v_employee_id := new.employee_id;
  end if;

  if not exists (select 1 from employees where id = v_employee_id) then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if exists (select 1 from employees where id = v_employee_id and archived) then
    select name into v_name from employees where id = v_employee_id;
    raise exception 'Archived employee "%" is frozen. Restore them from Archive before making changes.', v_name;
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists archived_guard_attendance on attendance_days;
create trigger archived_guard_attendance before insert or update or delete on attendance_days
  for each row execute function guard_archived_employee_writes();
drop trigger if exists archived_guard_advances on advances;
create trigger archived_guard_advances before insert or update or delete on advances
  for each row execute function guard_archived_employee_writes();
drop trigger if exists archived_guard_payments on payments;
create trigger archived_guard_payments before insert or update or delete on payments
  for each row execute function guard_archived_employee_writes();
drop trigger if exists archived_guard_monthly on monthly_records;
create trigger archived_guard_monthly before insert or update or delete on monthly_records
  for each row execute function guard_archived_employee_writes();
drop trigger if exists archived_guard_deductions on deductions;
create trigger archived_guard_deductions before insert or update or delete on deductions
  for each row execute function guard_archived_employee_writes();
drop trigger if exists archived_guard_corrections on correction_requests;
create trigger archived_guard_corrections before insert or update or delete on correction_requests
  for each row execute function guard_archived_employee_writes();
drop trigger if exists archived_guard_applications on advance_applications;
create trigger archived_guard_applications before insert or update or delete on advance_applications
  for each row execute function guard_archived_employee_writes();

-- Increasing/changing an advance cannot drop the total below what salary
-- cycles have already consumed. Deletes are guarded in the owner UI so that a
-- deliberate employee/company cleanup can still cascade safely. An application
-- can never exceed the worker's total advance balance.
create or replace function enforce_advance_application_balance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_employee_id uuid;
  v_advances numeric;
  v_applied numeric;
  v_old_employee_id uuid;
  v_old_advances numeric;
  v_old_applied numeric;
begin
  if tg_op = 'DELETE' then
    v_employee_id := old.employee_id;
    select coalesce(sum(amount), 0) into v_advances
      from advances where employee_id = v_employee_id and id <> old.id;
  else
    v_employee_id := new.employee_id;
    select coalesce(sum(amount), 0) into v_advances
      from advances where employee_id = v_employee_id;
    if tg_op = 'INSERT' then
      v_advances := v_advances + new.amount;
    elsif tg_op = 'UPDATE' then
      v_advances := v_advances
        - coalesce((select amount from advances where id = new.id), 0)
        + new.amount;
    end if;
  end if;

  select coalesce(sum(amount), 0) into v_applied
    from advance_applications where employee_id = v_employee_id;

  if v_applied > v_advances then
    raise exception 'This advance is already used in salary cycles. Reduce the advance deduction there first.';
  end if;

  if tg_op = 'UPDATE' and old.employee_id is distinct from new.employee_id then
    v_old_employee_id := old.employee_id;
    select coalesce(sum(amount), 0) into v_old_advances
      from advances where employee_id = v_old_employee_id;
    select coalesce(sum(amount), 0) into v_old_applied
      from advance_applications where employee_id = v_old_employee_id;
    if v_old_applied > v_old_advances then
      raise exception 'This advance is already used in salary cycles. Reduce the advance deduction there first.';
    end if;
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

create or replace function enforce_advance_application_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_employee_id uuid;
  v_advances numeric;
  v_applied numeric;
begin
  if tg_op = 'DELETE' then
    return old;
  end if;

  v_employee_id := new.employee_id;
  select coalesce(sum(amount), 0) into v_advances
    from advances where employee_id = v_employee_id;
  select coalesce(sum(amount), 0) into v_applied
    from advance_applications
    where employee_id = v_employee_id and id is distinct from new.id;
  v_applied := v_applied + new.amount;

  if v_applied > v_advances then
    raise exception 'Advance deduction cannot exceed the worker''s available advance balance.';
  end if;
  return new;
end;
$$;

drop trigger if exists advances_application_balance on advances;
create trigger advances_application_balance before insert or update on advances
  for each row execute function enforce_advance_application_balance();
drop trigger if exists applications_advance_limit on advance_applications;
create trigger applications_advance_limit before insert or update on advance_applications
  for each row execute function enforce_advance_application_limit();

-- ---------------------------------------------------------------------------
-- 3. Cycle changes rekey advance applications too
-- ---------------------------------------------------------------------------

create or replace function rekey_company_advance_applications(
  p_company_id uuid,
  p_old_custom boolean,
  p_old_start_day integer,
  p_old_end_day integer,
  p_old_end_offset integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_custom boolean;
  v_new_start_day integer;
  v_new_end_day integer;
  v_new_end_offset integer;
  v_row record;
  v_target_id uuid;
  v_day date;
  v_new_month text;
begin
  select custom_cycle, cycle_start_day, cycle_end_day, cycle_end_offset
    into v_new_custom, v_new_start_day, v_new_end_day, v_new_end_offset
  from companies where id = p_company_id;
  if not found then return; end if;

  if exists (select 1 from month_locks where company_id = p_company_id) then
    raise exception 'Unlock all cycles before changing a company attendance cycle.';
  end if;

  for v_row in
    select aa.* from advance_applications aa
    join employees e on e.id = aa.employee_id
    where e.company_id = p_company_id
  loop
    v_day := cycle_start_date_for_config(
      p_old_custom, p_old_start_day, p_old_end_day, p_old_end_offset, v_row.month
    );
    v_new_month := cycle_month_for_config(
      v_new_custom, v_new_start_day, v_new_end_day, v_new_end_offset, v_day
    );
    if v_new_month is distinct from v_row.month then
      select id into v_target_id
        from advance_applications
        where employee_id = v_row.employee_id and month = v_new_month and id <> v_row.id
        limit 1;
      if v_target_id is not null then
        -- Delete first so the balance trigger sees the final total, not a
        -- temporary double-count of the row being merged.
        delete from advance_applications where id = v_row.id;
        update advance_applications set amount = amount + v_row.amount where id = v_target_id;
      else
        update advance_applications set month = v_new_month where id = v_row.id;
      end if;
    end if;
  end loop;
end;
$$;

create or replace function refresh_company_advance_application_cycles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if row(new.custom_cycle, new.cycle_start_day, new.cycle_end_day, new.cycle_end_offset)
     is distinct from
     row(old.custom_cycle, old.cycle_start_day, old.cycle_end_day, old.cycle_end_offset) then
    perform rekey_company_advance_applications(
      new.id,
      old.custom_cycle,
      old.cycle_start_day,
      old.cycle_end_day,
      old.cycle_end_offset
    );
  end if;
  return new;
end;
$$;

drop trigger if exists companies_rekey_advance_applications on companies;
create trigger companies_rekey_advance_applications
  after update of custom_cycle, cycle_start_day, cycle_end_day, cycle_end_offset on companies
  for each row execute function refresh_company_advance_application_cycles();

revoke all on function guard_archived_employee_row() from public, anon, authenticated;
revoke all on function rekey_company_advance_applications(uuid, boolean, integer, integer, integer) from public, anon, authenticated;
revoke all on function refresh_company_advance_application_cycles() from public, anon, authenticated;
revoke all on function guard_archived_employee_writes() from public, anon, authenticated;
revoke all on function enforce_advance_application_balance() from public, anon, authenticated;
revoke all on function enforce_advance_application_limit() from public, anon, authenticated;

-- Operators never see archived workers.
create or replace function get_operator_employees(p_company_id uuid)
returns table (id uuid, employee_code text, name text, company_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select e.id, e.employee_code, e.name, e.company_id
  from employees e
  where e.company_id = p_company_id
    and not coalesce(e.archived, false)
    and exists (
      select 1 from operators op
      where op.id = auth.uid()
        and op.company_id = p_company_id
        and op.status = 'active'
    )
  order by e.employee_code nulls last, e.name
$$;

revoke all on function get_operator_employees(uuid) from public, anon, authenticated;
grant execute on function get_operator_employees(uuid) to authenticated;

notify pgrst, 'reload schema';
