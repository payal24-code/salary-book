-- Phase 2 fixes — run this in Supabase SQL Editor AFTER phase2-migration.sql.
--
-- 1. Adds a real `deductions` table (the earlier migration only added a
--    deduction_amount column on monthly_records). Existing amounts are copied
--    across automatically.
-- 2. Stops overriding employee IDs: a non-empty ID entered by the owner is
--    always kept. An ID is generated only when the field is left blank.
--
-- This file is additive/idempotent and safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Custom employee IDs — never rewrite an ID the owner entered
-- ---------------------------------------------------------------------------

-- The old trigger renumbered every employee when a company prefix changed.
-- Remove it; prefixes are now only a default for blank IDs.
drop trigger if exists companies_refresh_codes on companies;
drop function if exists refresh_company_employee_codes();

create or replace function set_employee_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Only generate when the owner left the ID blank. If they typed an ID,
  -- including on an edit or a company change, leave it exactly as entered.
  if new.employee_code is null or btrim(new.employee_code) = '' then
    new.employee_code := generate_employee_code(new.company_id);
  end if;
  return new;
end;
$$;

drop trigger if exists employees_set_code on employees;
create trigger employees_set_code
  before insert or update of company_id, employee_code on employees
  for each row execute function set_employee_code();

-- ---------------------------------------------------------------------------
-- 2. Deductions table
-- ---------------------------------------------------------------------------

-- Make sure the ownership helper used by the policies below exists even if an
-- older copy of phase2-migration.sql was applied.
create or replace function owns_company(p_company_id uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from companies
    where id = p_company_id and user_id = auth.uid()
  );
$$;

grant execute on function owns_company(uuid) to authenticated;

create table if not exists deductions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  month text not null, -- 'YYYY-MM'
  amount numeric not null default 0,
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, month)
);

create index if not exists deductions_company_month_idx
  on deductions (company_id, month);

alter table deductions enable row level security;

drop policy if exists "owner manages deductions" on deductions;
create policy "owner manages deductions" on deductions for all
  using ((owner_id = auth.uid() and owns_company(company_id)) or is_admin())
  with check ((owner_id = auth.uid() and owns_company(company_id)) or is_admin());

drop policy if exists "operator can view company deductions" on deductions;
create policy "operator can view company deductions" on deductions for select
  using (is_active_operator_for(company_id));

-- Copy any deduction amounts already entered under the old column. Rows with
-- a zero amount are skipped so the table stays clean.
insert into deductions
  (owner_id, company_id, employee_id, month, amount, note)
select
  r.user_id,
  e.company_id,
  r.employee_id,
  r.month,
  r.deduction_amount,
  'Migrated from monthly record'
from monthly_records r
join employees e on e.id = r.employee_id
where coalesce(r.deduction_amount, 0) <> 0
on conflict (employee_id, month) do nothing;

-- Keep monthly_records.deduction_amount as a mirrored total so older reports
-- and any SQL that reads that column continue to work.
create or replace function sync_monthly_deduction_total()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_employee_id uuid;
  v_month text;
  v_total numeric;
begin
  if tg_op = 'DELETE' then
    v_employee_id := old.employee_id;
    v_month := old.month;
  else
    v_employee_id := new.employee_id;
    v_month := new.month;
  end if;

  select coalesce(sum(amount), 0) into v_total
  from deductions
  where employee_id = v_employee_id and month = v_month;

  insert into monthly_records (user_id, employee_id, month, deduction_amount)
  select e.user_id, v_employee_id, v_month, v_total
  from employees e
  where e.id = v_employee_id
  on conflict (employee_id, month) do update
    set deduction_amount = excluded.deduction_amount;

  return null;
end;
$$;

drop trigger if exists deductions_sync_monthly on deductions;
create trigger deductions_sync_monthly
  after insert or update or delete on deductions
  for each row execute function sync_monthly_deduction_total();

-- Deductions obey the same month lock as attendance/advances/payments.
create or replace function enforce_deduction_month_unlocked()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_employee_id uuid;
  v_month text;
begin
  if tg_op = 'DELETE' then
    v_company_id := old.company_id;
    v_employee_id := old.employee_id;
    v_month := old.month;
  else
    v_company_id := new.company_id;
    v_employee_id := new.employee_id;
    v_month := new.month;
  end if;

  -- Allow cascade cleanup when a company or employee is deleted.
  if tg_op = 'DELETE'
     and (
       not exists (select 1 from companies where id = v_company_id)
       or not exists (select 1 from employees where id = v_employee_id)
     ) then
    return old;
  end if;

  if is_month_locked(v_company_id, v_month) then
    raise exception 'Month % is locked for this company. Unlock it before changing deductions.', v_month
      using errcode = 'check_violation';
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists deductions_lock_guard on deductions;
create trigger deductions_lock_guard
  before insert or update or delete on deductions
  for each row execute function enforce_deduction_month_unlocked();

drop trigger if exists deductions_log_activity on deductions;
create trigger deductions_log_activity
  after insert or update or delete on deductions
  for each row execute function log_activity();

-- Make the REST API notice the new table without waiting for its cache timer.
notify pgrst, 'reload schema';
