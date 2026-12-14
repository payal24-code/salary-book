-- Phase 2 migration — daily attendance, holidays, deductions, month locks,
-- correction requests, activity log and company-based employee IDs.
--
-- Run this in Supabase Dashboard -> SQL Editor -> New query AFTER schema.sql,
-- admin-migration.sql and operator-migration.sql have all been applied.
-- It is additive: it never deletes existing companies, employees or records.
--
-- Decisions built into this migration:
--   * The "7-day auto-absent" rule only FLAGS long gaps. It never writes
--     absent rows on its own (the frontend computes the flag).
--   * Weekly offs are intentionally not modelled — only explicit company
--     holidays are excluded from the missing-day flag.
--   * Employee IDs are PREFIX-001, where PREFIX is set by the company owner.

-- ---------------------------------------------------------------------------
-- 1. Company prefix + employee codes
-- ---------------------------------------------------------------------------

alter table companies add column if not exists code_prefix text;

create unique index if not exists companies_owner_code_prefix_key
  on companies (user_id, upper(code_prefix))
  where code_prefix is not null and btrim(code_prefix) <> '';

alter table employees add column if not exists employee_code text;

create unique index if not exists employees_company_code_key
  on employees (company_id, employee_code)
  where employee_code is not null;

-- Generates the next free PREFIX-NNN code for a company. Security definer so
-- it can read the company row even for an operator-triggered employee insert.
create or replace function generate_employee_code(p_company_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefix text;
  v_num int := 1;
  v_code text;
begin
  select upper(coalesce(nullif(btrim(code_prefix), ''),
                        regexp_replace(coalesce(name, 'EMP'), '[^A-Za-z0-9]', '', 'g'),
                        'EMP'))
  into v_prefix
  from companies where id = p_company_id;

  v_prefix := left(coalesce(nullif(v_prefix, ''), 'EMP'), 8);

  select coalesce(max((regexp_replace(employee_code, '^.*-', ''))::int), 0) + 1
  into v_num
  from employees
  where company_id = p_company_id
    and employee_code ~ '-[0-9]+$';

  loop
    v_code := v_prefix || '-' || lpad(v_num::text, 3, '0');
    exit when not exists (
      select 1 from employees
      where company_id = p_company_id and employee_code = v_code
    );
    v_num := v_num + 1;
  end loop;

  return v_code;
end;
$$;

create or replace function set_employee_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.employee_code is null or btrim(new.employee_code) = '' then
    new.employee_code := generate_employee_code(new.company_id);
  end if;
  if tg_op = 'UPDATE' and new.company_id is distinct from old.company_id then
    new.employee_code := generate_employee_code(new.company_id);
  end if;
  return new;
end;
$$;

drop trigger if exists employees_set_code on employees;
create trigger employees_set_code
  before insert or update of company_id, employee_code on employees
  for each row execute function set_employee_code();

-- When an owner changes a company's prefix, rewrite that company's codes in
-- created order so they stay sequential and readable.
create or replace function refresh_company_employee_codes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefix text;
begin
  if new.code_prefix is distinct from old.code_prefix then
    v_prefix := upper(coalesce(nullif(btrim(new.code_prefix), ''),
                               regexp_replace(coalesce(new.name, 'EMP'), '[^A-Za-z0-9]', '', 'g'),
                               'EMP'));
    v_prefix := left(coalesce(nullif(v_prefix, ''), 'EMP'), 8);

    update employees e
    set employee_code = v_prefix || '-' || lpad(s.n::text, 3, '0')
    from (
      select id, row_number() over (order by created_at, id) as n
      from employees where company_id = new.id
    ) s
    where e.id = s.id;
  end if;
  return new;
end;
$$;

drop trigger if exists companies_refresh_codes on companies;
create trigger companies_refresh_codes
  after update of code_prefix on companies
  for each row execute function refresh_company_employee_codes();

-- Backfill codes for employees created before this migration. Numbering is
-- done in one pass so two employees in the same company can't get the same
-- code (a row-by-row generate_employee_code() call would see the same snapshot
-- for every row of this UPDATE).
update employees e
set employee_code =
      upper(left(
        coalesce(
          nullif(btrim(c.code_prefix), ''),
          nullif(regexp_replace(coalesce(c.name, 'EMP'), '[^A-Za-z0-9]', '', 'g'), ''),
          'EMP'
        ), 8
      )) || '-' || lpad(n.row_num::text, 3, '0')
from companies c,
     (
       select id, row_number() over (partition by company_id order by created_at, id) as row_num
       from employees
       where employee_code is null or btrim(employee_code) = ''
     ) n
where e.id = n.id
  and c.id = e.company_id;

-- ---------------------------------------------------------------------------
-- 2. New columns and tables
-- ---------------------------------------------------------------------------

alter table monthly_records add column if not exists deduction_amount numeric not null default 0;

create table if not exists holidays (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references companies(id) on delete cascade,
  holiday_date date not null,
  label text not null default 'Holiday',
  created_at timestamptz not null default now(),
  unique (company_id, holiday_date)
);

create table if not exists attendance_days (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  day date not null,
  status text not null default 'present' check (status in ('present', 'absent')),
  ot_hours numeric not null default 0,
  note text,
  entered_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, day)
);

create index if not exists attendance_days_company_day_idx
  on attendance_days (company_id, day);

create table if not exists month_locks (
  company_id uuid not null references companies(id) on delete cascade,
  month text not null, -- 'YYYY-MM'
  owner_id uuid not null references auth.users(id) on delete cascade,
  locked_by uuid references auth.users(id),
  locked_at timestamptz not null default now(),
  primary key (company_id, month)
);

create table if not exists correction_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  month text not null,
  day date,
  entity_type text not null check (entity_type in ('attendance', 'advance', 'payment')),
  entity_id text,
  requested_value jsonb not null,
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_by uuid references auth.users(id),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now()
);

create index if not exists correction_requests_owner_status_idx
  on correction_requests (owner_id, status, created_at desc);

create table if not exists activity_log (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid,
  company_id uuid,
  actor_id uuid references auth.users(id),
  actor_email text,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb,
  created_at timestamptz not null default now()
);

create index if not exists activity_log_owner_time_idx
  on activity_log (owner_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 3. Shared helpers
-- ---------------------------------------------------------------------------

create or replace function is_active_operator_for(p_company_id uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from operators
    where id = auth.uid()
      and company_id = p_company_id
      and status = 'active'
  );
$$;

create or replace function operator_can(p_company_id uuid, p_permission text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from operators
    where id = auth.uid()
      and company_id = p_company_id
      and status = 'active'
      and case p_permission
          when 'attendance' then can_mark_attendance
          when 'advances' then can_add_advances
          else false
        end
  );
$$;

create or replace function is_month_locked(p_company_id uuid, p_month text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from month_locks
    where company_id = p_company_id and month = p_month
  );
$$;

-- Used by owner RLS policies so a user can't attach rows to somebody else's
-- company just by setting their own owner_id/user_id on the row.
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

-- ---------------------------------------------------------------------------
-- 4. Keep monthly totals in sync with the daily attendance rows
-- ---------------------------------------------------------------------------

create or replace function sync_monthly_from_attendance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_employee_id uuid;
  v_day date;
  v_month text;
  v_present numeric;
  v_ot numeric;
begin
  if tg_op = 'DELETE' then
    v_employee_id := old.employee_id;
    v_day := old.day;
  else
    v_employee_id := new.employee_id;
    v_day := new.day;
  end if;

  v_month := to_char(v_day, 'YYYY-MM');

  select
    count(*) filter (where status = 'present'),
    coalesce(sum(case when status = 'present' then ot_hours else 0 end), 0)
  into v_present, v_ot
  from attendance_days
  where employee_id = v_employee_id
    and to_char(day, 'YYYY-MM') = v_month;

  insert into monthly_records (user_id, employee_id, month, present_days, ot_hours, deduction_amount)
  select e.user_id, v_employee_id, v_month, v_present, v_ot, 0
  from employees e
  where e.id = v_employee_id
  on conflict (employee_id, month) do update
    set present_days = excluded.present_days,
        ot_hours = excluded.ot_hours;

  return null;
end;
$$;

drop trigger if exists attendance_sync_monthly on attendance_days;
create trigger attendance_sync_monthly
  after insert or update or delete on attendance_days
  for each row execute function sync_monthly_from_attendance();

-- ---------------------------------------------------------------------------
-- 5. Month lock enforcement (applies to owners and operators alike)
-- ---------------------------------------------------------------------------

create or replace function enforce_month_unlocked()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_employee_id uuid;
  v_day date;
  v_month text;
begin
  if tg_table_name = 'attendance_days' then
    if tg_op = 'DELETE' then
      v_company_id := old.company_id;
      v_employee_id := old.employee_id;
      v_day := old.day;
    else
      v_company_id := new.company_id;
      v_employee_id := new.employee_id;
      v_day := new.day;
    end if;
    v_month := to_char(v_day, 'YYYY-MM');
  elsif tg_table_name in ('advances', 'payments') then
    if tg_op = 'DELETE' then
      v_employee_id := old.employee_id;
      v_day := old.date;
    else
      v_employee_id := new.employee_id;
      v_day := new.date;
    end if;
    select company_id into v_company_id from employees where id = v_employee_id;
    v_month := to_char(v_day, 'YYYY-MM');
  elsif tg_table_name = 'monthly_records' then
    if tg_op = 'DELETE' then
      v_employee_id := old.employee_id;
      v_month := old.month;
    else
      v_employee_id := new.employee_id;
      v_month := new.month;
    end if;
    select company_id into v_company_id from employees where id = v_employee_id;
  else
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  -- Cascading deletes from deleting a company or employee must still work,
  -- even if a month is locked. An explicit delete while the parent still
  -- exists is blocked below.
  if tg_op = 'DELETE'
     and (
       not exists (select 1 from companies where id = v_company_id)
       or (v_employee_id is not null and not exists (select 1 from employees where id = v_employee_id))
     ) then
    return old;
  end if;

  if is_month_locked(v_company_id, v_month) then
    raise exception 'Month % is locked for this company. Unlock it before making changes.', v_month
      using errcode = 'check_violation';
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists attendance_lock_guard on attendance_days;
create trigger attendance_lock_guard
  before insert or update or delete on attendance_days
  for each row execute function enforce_month_unlocked();

drop trigger if exists advances_lock_guard on advances;
create trigger advances_lock_guard
  before insert or update or delete on advances
  for each row execute function enforce_month_unlocked();

drop trigger if exists payments_lock_guard on payments;
create trigger payments_lock_guard
  before insert or update or delete on payments
  for each row execute function enforce_month_unlocked();

drop trigger if exists monthly_lock_guard on monthly_records;
create trigger monthly_lock_guard
  before insert or update or delete on monthly_records
  for each row execute function enforce_month_unlocked();

-- ---------------------------------------------------------------------------
-- 6. Row level security
-- ---------------------------------------------------------------------------

alter table holidays enable row level security;
alter table attendance_days enable row level security;
alter table month_locks enable row level security;
alter table correction_requests enable row level security;
alter table activity_log enable row level security;

-- Holidays: owner manages, operator reads their assigned company.
drop policy if exists "owner manages holidays" on holidays;
create policy "owner manages holidays" on holidays for all
  using ((owner_id = auth.uid() and owns_company(company_id)) or is_admin())
  with check ((owner_id = auth.uid() and owns_company(company_id)) or is_admin());

drop policy if exists "operator can view company holidays" on holidays;
create policy "operator can view company holidays" on holidays for select
  using (is_active_operator_for(company_id));

-- Attendance days: owner manages, operator reads/writes only their company
-- while unlocked and only when the attendance permission is enabled.
drop policy if exists "owner manages attendance days" on attendance_days;
create policy "owner manages attendance days" on attendance_days for all
  using ((owner_id = auth.uid() and owns_company(company_id)) or is_admin())
  with check ((owner_id = auth.uid() and owns_company(company_id)) or is_admin());

drop policy if exists "operator can view company attendance days" on attendance_days;
create policy "operator can view company attendance days" on attendance_days for select
  using (is_active_operator_for(company_id));

drop policy if exists "operator can add attendance days" on attendance_days;
create policy "operator can add attendance days" on attendance_days for insert
  with check (
    entered_by = auth.uid()
    and operator_can(company_id, 'attendance')
    and owner_id = (select owner_id from operators where id = auth.uid())
    and not is_month_locked(company_id, to_char(day, 'YYYY-MM'))
  );

drop policy if exists "operator can edit own recent attendance days" on attendance_days;
create policy "operator can edit own recent attendance days" on attendance_days for update
  using (
    entered_by = auth.uid()
    and operator_can(company_id, 'attendance')
    and updated_at > now() - interval '2 days'
    and not is_month_locked(company_id, to_char(day, 'YYYY-MM'))
  )
  with check (
    entered_by = auth.uid()
    and operator_can(company_id, 'attendance')
    and not is_month_locked(company_id, to_char(day, 'YYYY-MM'))
  );

drop policy if exists "owner manages month locks" on month_locks;
create policy "owner manages month locks" on month_locks for all
  using ((owner_id = auth.uid() and owns_company(company_id)) or is_admin())
  with check ((owner_id = auth.uid() and owns_company(company_id)) or is_admin());

drop policy if exists "operator can view company month locks" on month_locks;
create policy "operator can view company month locks" on month_locks for select
  using (is_active_operator_for(company_id));

-- Correction requests: owner reviews, operator submits and tracks their own.
drop policy if exists "owner manages correction requests" on correction_requests;
create policy "owner manages correction requests" on correction_requests for all
  using ((owner_id = auth.uid() and owns_company(company_id)) or is_admin())
  with check ((owner_id = auth.uid() and owns_company(company_id)) or is_admin());

drop policy if exists "operator can submit correction requests" on correction_requests;
create policy "operator can submit correction requests" on correction_requests for insert
  with check (
    requested_by = auth.uid()
    and status = 'pending'
    and is_active_operator_for(company_id)
    and owner_id = (select owner_id from operators where id = auth.uid())
  );

drop policy if exists "operator can view own correction requests" on correction_requests;
create policy "operator can view own correction requests" on correction_requests for select
  using (requested_by = auth.uid());

-- Activity log is written by triggers only. Owners/admins read everything
-- in their account; operators only see actions they personally performed.
drop policy if exists "owner can view activity log" on activity_log;
create policy "owner can view activity log" on activity_log for select
  using (owner_id = auth.uid() or is_admin());

drop policy if exists "operator can view own activity" on activity_log;
create policy "operator can view own activity" on activity_log for select
  using (actor_id = auth.uid());

-- Tighten the existing operator advance insert policy so it also respects
-- month locks (the BEFORE trigger enforces this for every write path too).
drop policy if exists "operator can add advances" on advances;
create policy "operator can add advances" on advances for insert
  with check (
    entered_by = auth.uid()
    and exists (
      select 1 from employees e
      join operators op on op.company_id = e.company_id
      where e.id = advances.employee_id
        and op.id = auth.uid()
        and op.status = 'active'
        and op.can_add_advances = true
        and advances.user_id = op.owner_id
    )
    and not is_month_locked(
      (select company_id from employees where id = advances.employee_id),
      to_char(advances.date, 'YYYY-MM')
    )
  );

-- ---------------------------------------------------------------------------
-- 7. Approve / reject correction requests (applies the change atomically)
-- ---------------------------------------------------------------------------

create or replace function review_correction_request(
  p_request_id uuid,
  p_decision text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r correction_requests%rowtype;
  v_day date;
  v_status text;
  v_ot numeric;
  v_note text;
  v_date date;
  v_amount numeric;
begin
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;

  select * into r from correction_requests where id = p_request_id for update;
  if not found then
    raise exception 'Correction request not found';
  end if;
  if r.status <> 'pending' then
    raise exception 'This request has already been reviewed';
  end if;
  if not (r.owner_id = auth.uid() or is_admin()) then
    raise exception 'Only the account owner can review correction requests';
  end if;

  if p_decision = 'approved' then
    if r.entity_type = 'attendance' then
      v_day := (r.requested_value->>'day')::date;
      v_status := coalesce(r.requested_value->>'status', 'present');
      v_ot := coalesce((r.requested_value->>'ot_hours')::numeric,
                       (r.requested_value->>'otHours')::numeric, 0);
      v_note := r.requested_value->>'note';

      insert into attendance_days
        (owner_id, company_id, employee_id, day, status, ot_hours, note, entered_by)
      values
        (r.owner_id, r.company_id, r.employee_id, v_day, v_status, v_ot, v_note, auth.uid())
      on conflict (employee_id, day) do update
        set status = excluded.status,
            ot_hours = excluded.ot_hours,
            note = excluded.note,
            updated_at = now();
    elsif r.entity_type in ('advance', 'payment') then
      v_date := (r.requested_value->>'date')::date;
      v_amount := (r.requested_value->>'amount')::numeric;
      v_note := r.requested_value->>'note';

      if r.entity_type = 'advance' then
        update advances
        set date = v_date, amount = v_amount, note = v_note
        where id = r.entity_id::uuid and employee_id = r.employee_id;
      else
        update payments
        set date = v_date, amount = v_amount, note = v_note
        where id = r.entity_id::uuid and employee_id = r.employee_id;
      end if;
    end if;
  end if;

  update correction_requests
  set status = p_decision,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      review_note = p_note
  where id = r.id;
end;
$$;

grant execute on function review_correction_request(uuid, text, text) to authenticated;
grant execute on function is_month_locked(uuid, text) to authenticated;
grant execute on function operator_can(uuid, text) to authenticated;
grant execute on function is_active_operator_for(uuid) to authenticated;
grant execute on function owns_company(uuid) to authenticated;
grant execute on function generate_employee_code(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Activity log — one row for every meaningful write
-- ---------------------------------------------------------------------------

create or replace function log_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_owner_id uuid;
  v_company_id uuid;
  v_action text;
  v_email text;
  v_entity text;
  v_entity_id text;
begin
  -- Attendance summary rows are auto-recomputed by a trigger; don't spam the
  -- log with those internal writes. Deduction edits are logged below.
  -- Read the field through JSONB so this also works on databases where the
  -- deduction_amount column has not been added yet.
  if tg_table_name = 'monthly_records' and tg_op = 'UPDATE'
     and (to_jsonb(new)->>'deduction_amount') is not distinct from (to_jsonb(old)->>'deduction_amount') then
    return null;
  end if;

  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
    v_action := 'deleted';
  else
    v_row := to_jsonb(new);
    v_action := case when tg_op = 'INSERT' then 'created' else 'updated' end;
  end if;

  v_owner_id := coalesce((v_row->>'owner_id')::uuid, (v_row->>'user_id')::uuid);
  v_company_id := (v_row->>'company_id')::uuid;
  if v_company_id is null and tg_table_name in ('monthly_records', 'advances', 'payments', 'attendance_days') then
    select company_id into v_company_id from employees
    where id = (v_row->>'employee_id')::uuid;
  end if;
  if v_company_id is null and tg_table_name = 'companies' then
    v_company_id := (v_row->>'id')::uuid;
  end if;
  if v_company_id is null and tg_table_name = 'month_locks' then
    v_company_id := (v_row->>'company_id')::uuid;
  end if;
  if v_owner_id is null and tg_table_name = 'month_locks' then
    v_owner_id := (v_row->>'owner_id')::uuid;
  end if;

  v_entity := tg_table_name;
  v_entity_id := coalesce(v_row->>'id',
                          coalesce(v_row->>'company_id', '') || '/' || coalesce(v_row->>'month', ''));

  select email into v_email from profiles where id = auth.uid();

  insert into activity_log
    (owner_id, company_id, actor_id, actor_email, action, entity_type, entity_id, details)
  values
    (v_owner_id, v_company_id, auth.uid(), v_email, v_action, v_entity, v_entity_id, v_row);

  return null;
end;
$$;

drop trigger if exists companies_log_activity on companies;
create trigger companies_log_activity after insert or update or delete on companies
  for each row execute function log_activity();

drop trigger if exists employees_log_activity on employees;
create trigger employees_log_activity after insert or update or delete on employees
  for each row execute function log_activity();

drop trigger if exists holidays_log_activity on holidays;
create trigger holidays_log_activity after insert or update or delete on holidays
  for each row execute function log_activity();

drop trigger if exists attendance_days_log_activity on attendance_days;
create trigger attendance_days_log_activity after insert or update or delete on attendance_days
  for each row execute function log_activity();

drop trigger if exists monthly_records_log_activity on monthly_records;
create trigger monthly_records_log_activity after insert or update or delete on monthly_records
  for each row execute function log_activity();

drop trigger if exists advances_log_activity on advances;
create trigger advances_log_activity after insert or update or delete on advances
  for each row execute function log_activity();

drop trigger if exists payments_log_activity on payments;
create trigger payments_log_activity after insert or update or delete on payments
  for each row execute function log_activity();

drop trigger if exists month_locks_log_activity on month_locks;
create trigger month_locks_log_activity after insert or update or delete on month_locks
  for each row execute function log_activity();

drop trigger if exists correction_requests_log_activity on correction_requests;
create trigger correction_requests_log_activity after insert or update or delete on correction_requests
  for each row execute function log_activity();

drop trigger if exists operators_log_activity on operators;
create trigger operators_log_activity after insert or update or delete on operators
  for each row execute function log_activity();
