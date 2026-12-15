-- Phase 3 migration — late marks, per-company attendance cycles, and operator
-- wage isolation.
--
-- Run in Supabase Dashboard -> SQL Editor AFTER schema.sql, admin-migration.sql,
-- operator-migration.sql, phase2-migration.sql, phase2-fixes-migration.sql and
-- hotfix-log-activity.sql. Additive/idempotent; safe to re-run.
--
-- Decisions:
--   * 1 late mark = 1 hour x the employee's existing OT rate, deducted from pay.
--   * A cycle key (YYYY-MM) names the month in which the cycle starts.
--     Example: 25 Dec 2026 -> 26 Jan 2027 is stored as 2026-12.
--   * Changing a company prefix renumbers only auto-generated employee IDs.
--   * Operators cannot SELECT the employees base table. They get identity
--     fields through get_operator_employees() only.

-- ---------------------------------------------------------------------------
-- 1. New columns
-- ---------------------------------------------------------------------------

alter table companies add column if not exists custom_cycle boolean not null default false;
alter table companies add column if not exists cycle_start_day integer;
alter table companies add column if not exists cycle_end_day integer;
alter table companies add column if not exists cycle_end_offset integer not null default 0;

alter table attendance_days add column if not exists late_marks integer not null default 0;
alter table employees add column if not exists id_auto_generated boolean;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'companies_custom_cycle_days_valid'
  ) then
    alter table companies add constraint companies_custom_cycle_days_valid check (
      not custom_cycle or (
        coalesce(cycle_start_day, 0) between 1 and 31
        and coalesce(cycle_end_day, 0) between 1 and 31
      )
    );
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'companies_cycle_end_offset_valid'
  ) then
    alter table companies add constraint companies_cycle_end_offset_valid
      check (cycle_end_offset between 0 and 2);
  end if;
end $$;

-- Late marks only ever count on a present day, and can never be negative.
update attendance_days set late_marks = 0 where status <> 'present' or late_marks < 0;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'attendance_days_late_marks_nonnegative'
  ) then
    alter table attendance_days
      add constraint attendance_days_late_marks_nonnegative check (late_marks >= 0);
  end if;
end $$;

-- Existing codes that look like PREFIX-001 were most likely generated. Custom
-- IDs that do not follow that shape stay custom.
update employees
set id_auto_generated = true
where id_auto_generated is null
  and employee_code ~ '^[A-Z0-9]+-[0-9]+$';
update employees set id_auto_generated = false where id_auto_generated is null;

-- ---------------------------------------------------------------------------
-- 2. Cycle date helpers
-- ---------------------------------------------------------------------------

-- Same rules as src/lib/attendance.js. The config-taking variants let us map
-- existing rows from their old cycle settings to the new ones when a company
-- cycle is edited.
create or replace function cycle_bounds_for_config(
  p_custom boolean,
  p_start_day integer,
  p_end_day integer,
  p_end_offset integer,
  p_year integer,
  p_month integer,
  out p_start date,
  out p_end date
)
returns record
language plpgsql
immutable
as $$
declare
  v_start_day int;
  v_end_day int;
  v_end_date date;
  v_last_day int;
  v_end_last_day int;
begin
  if not coalesce(p_custom, false) then
    p_start := make_date(p_year, p_month, 1);
    p_end := (date_trunc('month', p_start::timestamp) + interval '1 month - 1 day')::date;
    return;
  end if;

  v_last_day := extract(day from
    (date_trunc('month', make_date(p_year, p_month, 1)::timestamp) + interval '1 month - 1 day'))::int;
  v_start_day := least(greatest(coalesce(p_start_day, 1), 1), v_last_day);
  p_start := make_date(p_year, p_month, v_start_day);

  v_end_date := (date_trunc('month', p_start::timestamp)
    + (coalesce(p_end_offset, 0) || ' months')::interval)::date;

  loop
    v_end_last_day := extract(day from
      (date_trunc('month', v_end_date::timestamp) + interval '1 month - 1 day'))::int;
    v_end_day := least(greatest(coalesce(p_end_day, v_end_last_day), 1), v_end_last_day);
    p_end := make_date(extract(year from v_end_date)::int, extract(month from v_end_date)::int, v_end_day);
    exit when p_end >= p_start;
    v_end_date := (date_trunc('month', v_end_date::timestamp) + interval '1 month')::date;
  end loop;
end;
$$;

create or replace function cycle_month_bounds(
  p_company_id uuid,
  p_month text,
  out p_start date,
  out p_end date
)
returns record
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company companies%rowtype;
begin
  select * into v_company from companies where id = p_company_id;
  select * into p_start, p_end from cycle_bounds_for_config(
    v_company.custom_cycle,
    v_company.cycle_start_day,
    v_company.cycle_end_day,
    v_company.cycle_end_offset,
    left(p_month, 4)::int,
    right(p_month, 2)::int
  );
end;
$$;

create or replace function cycle_month_for_config(
  p_custom boolean,
  p_start_day integer,
  p_end_day integer,
  p_end_offset integer,
  p_day date
)
returns text
language plpgsql
immutable
as $$
declare
  v_offsets int[] := array[0, -1, 1, -2, 2, -3, 3];
  v_offset int;
  v_month text;
  v_start date;
  v_end date;
begin
  if not coalesce(p_custom, false) then
    return to_char(p_day, 'YYYY-MM');
  end if;

  foreach v_offset in array v_offsets loop
    v_month := to_char(
      (date_trunc('month', p_day::timestamp) + (v_offset || ' months')::interval)::date,
      'YYYY-MM'
    );
    select * into v_start, v_end from cycle_bounds_for_config(
      true, p_start_day, p_end_day, p_end_offset,
      left(v_month, 4)::int, right(v_month, 2)::int
    );
    if p_day >= v_start and p_day <= v_end then
      return v_month;
    end if;
  end loop;

  return to_char(p_day, 'YYYY-MM');
end;
$$;

create or replace function cycle_start_date_for_config(
  p_custom boolean,
  p_start_day integer,
  p_end_day integer,
  p_end_offset integer,
  p_month text
)
returns date
language plpgsql
immutable
as $$
declare
  v_start date;
  v_end date;
begin
  select * into v_start, v_end from cycle_bounds_for_config(
    p_custom, p_start_day, p_end_day, p_end_offset,
    left(p_month, 4)::int, right(p_month, 2)::int
  );
  return v_start;
end;
$$;

create or replace function cycle_month_for_date(p_company_id uuid, p_day date)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company companies%rowtype;
begin
  select * into v_company from companies where id = p_company_id;
  if not found then
    return to_char(p_day, 'YYYY-MM');
  end if;
  return cycle_month_for_config(
    v_company.custom_cycle,
    v_company.cycle_start_day,
    v_company.cycle_end_day,
    v_company.cycle_end_offset,
    p_day
  );
end;
$$;

-- The app computes cycles locally, but RLS policies also call these helpers,
-- so the date-to-cycle lookup must stay executable by authenticated users.
-- The bounds helper is only called by that helper; keep it internal.
revoke all on function cycle_month_bounds(uuid, text) from public, anon, authenticated;
grant execute on function cycle_month_for_date(uuid, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Employee IDs — only auto-generated codes follow a changed prefix
-- ---------------------------------------------------------------------------

create or replace function set_employee_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.id_auto_generated := coalesce(new.id_auto_generated, false);
  if new.employee_code is null or btrim(new.employee_code) = '' then
    new.employee_code := generate_employee_code(new.company_id);
    new.id_auto_generated := true;
  end if;
  return new;
end;
$$;

drop trigger if exists employees_set_code on employees;
create trigger employees_set_code
  before insert or update of company_id, employee_code on employees
  for each row execute function set_employee_code();

create or replace function refresh_auto_employee_codes(p_company_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefix text;
  v_rec record;
  v_num int := 1;
  v_code text;
begin
  if not (owns_company(p_company_id) or is_admin()) then
    raise exception 'You do not own this company';
  end if;

  select upper(left(
    coalesce(
      nullif(btrim(c.code_prefix), ''),
      nullif(regexp_replace(coalesce(c.name, 'EMP'), '[^A-Za-z0-9]', '', 'g'), ''),
      'EMP'
    ), 8
  )) into v_prefix
  from companies c
  where c.id = p_company_id;

  if not found then return; end if;

  -- Move auto-generated codes out of the way first so numbering cannot hit
  -- the unique index while rows are being reassigned.
  update employees
  set employee_code = 'AUTOTMP-' || id::text
  where company_id = p_company_id
    and coalesce(id_auto_generated, false) = true;

  for v_rec in
    select id from employees
    where company_id = p_company_id
      and coalesce(id_auto_generated, false) = true
    order by created_at, id
  loop
    loop
      v_code := v_prefix || '-' || lpad(v_num::text, 3, '0');
      exit when not exists (
        select 1 from employees
        where company_id = p_company_id and employee_code = v_code
      );
      v_num := v_num + 1;
    end loop;
    update employees set employee_code = v_code where id = v_rec.id;
    v_num := v_num + 1;
  end loop;
end;
$$;

create or replace function refresh_company_auto_codes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.code_prefix is distinct from old.code_prefix then
    perform refresh_auto_employee_codes(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists companies_refresh_auto_codes on companies;
create trigger companies_refresh_auto_codes
  after update of code_prefix on companies
  for each row execute function refresh_company_auto_codes();

-- The app never calls this directly. It runs from the companies trigger below,
-- so no RPC access needs to be exposed to clients.
revoke all on function refresh_auto_employee_codes(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Operators — identity-only employee access, no wage columns
-- ---------------------------------------------------------------------------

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

-- Helpers used by policies that used to join the employees table directly.
create or replace function operator_can_access_employee(p_employee_id uuid, p_permission text default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from employees e
    join operators op on op.company_id = e.company_id
    where e.id = p_employee_id
      and op.id = auth.uid()
      and op.status = 'active'
      and case
        when p_permission is null then true
        when p_permission = 'attendance' then op.can_mark_attendance
        when p_permission = 'advances' then op.can_add_advances
        else false
      end
  );
$$;

create or replace function employee_company_id(p_employee_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select company_id from employees where id = p_employee_id
$$;

grant execute on function operator_can_access_employee(uuid, text) to authenticated;
grant execute on function employee_company_id(uuid) to authenticated;

-- Remove the row policy that allowed operators to select full employee rows,
-- including daily_wage and ot_rate, directly from PostgREST.
drop policy if exists "operator can view assigned employees" on employees;

drop policy if exists "operator can view company attendance" on monthly_records;
create policy "operator can view company attendance" on monthly_records for select
  using (operator_can_access_employee(employee_id));

drop policy if exists "operator can add attendance" on monthly_records;
create policy "operator can add attendance" on monthly_records for insert
  with check (
    entered_by = auth.uid()
    and operator_can_access_employee(employee_id, 'attendance')
    and user_id = (select owner_id from operators where id = auth.uid())
  );

drop policy if exists "operator can view company advances" on advances;
create policy "operator can view company advances" on advances for select
  using (operator_can_access_employee(employee_id));

drop policy if exists "operator can add advances" on advances;
create policy "operator can add advances" on advances for insert
  with check (
    entered_by = auth.uid()
    and operator_can_access_employee(employee_id, 'advances')
    and user_id = (select owner_id from operators where id = auth.uid())
    and not is_month_locked(
      employee_company_id(employee_id),
      cycle_month_for_date(employee_company_id(employee_id), date)
    )
  );

-- ---------------------------------------------------------------------------
-- 5. Keep totals, locks and corrections cycle-aware
-- ---------------------------------------------------------------------------

create or replace function rebuild_employee_monthly(
  p_employee_id uuid,
  p_company_id uuid,
  p_month text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_present numeric;
  v_ot numeric;
begin
  select
    count(*) filter (where status = 'present'),
    coalesce(sum(case when status = 'present' then ot_hours else 0 end), 0)
  into v_present, v_ot
  from attendance_days
  where employee_id = p_employee_id
    and cycle_month_for_date(p_company_id, day) = p_month;

  insert into monthly_records (user_id, employee_id, month, present_days, ot_hours, deduction_amount)
  select e.user_id, p_employee_id, p_month, v_present, v_ot, 0
  from employees e
  where e.id = p_employee_id
  on conflict (employee_id, month) do update
    set present_days = excluded.present_days,
        ot_hours = excluded.ot_hours;
end;
$$;

-- When cycle settings change, move existing derived data to the new cycle keys
-- without dropping anything. Locked cycles must be unlocked first so triggers
-- on monthly_records/deductions do not leave partial updates.
create or replace function rekey_company_cycle_data(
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
  v_day date;
  v_new_month text;
begin
  select custom_cycle, cycle_start_day, cycle_end_day, cycle_end_offset
    into v_new_custom, v_new_start_day, v_new_end_day, v_new_end_offset
  from companies
  where id = p_company_id;
  if not found then return; end if;

  if exists (select 1 from month_locks where company_id = p_company_id) then
    raise exception 'Unlock all cycles before changing a company attendance cycle.';
  end if;

  -- Rebuild both sides of every moved day using the NEW cycle rules. Old keys
  -- become zeroed while new keys receive the saved attendance totals.
  for v_row in
    select distinct
      d.employee_id,
      cycle_month_for_config(
        p_old_custom, p_old_start_day, p_old_end_day, p_old_end_offset, d.day
      ) as old_month,
      cycle_month_for_config(
        v_new_custom, v_new_start_day, v_new_end_day, v_new_end_offset, d.day
      ) as new_month
    from attendance_days d
    where d.company_id = p_company_id
  loop
    perform rebuild_employee_monthly(v_row.employee_id, p_company_id, v_row.old_month);
    perform rebuild_employee_monthly(v_row.employee_id, p_company_id, v_row.new_month);
  end loop;

  for v_row in select * from deductions where company_id = p_company_id loop
    v_day := cycle_start_date_for_config(
      p_old_custom, p_old_start_day, p_old_end_day, p_old_end_offset, v_row.month
    );
    v_new_month := cycle_month_for_config(
      v_new_custom, v_new_start_day, v_new_end_day, v_new_end_offset, v_day
    );
    if v_new_month is distinct from v_row.month then
      if exists (
        select 1 from deductions
        where employee_id = v_row.employee_id
          and month = v_new_month
          and id <> v_row.id
      ) then
        update deductions
        set amount = amount + v_row.amount
        where employee_id = v_row.employee_id
          and month = v_new_month
          and id <> v_row.id;
        delete from deductions where id = v_row.id;
      else
        update deductions set month = v_new_month where id = v_row.id;
      end if;
    end if;
  end loop;

  for v_row in select * from month_locks where company_id = p_company_id loop
    v_day := cycle_start_date_for_config(
      p_old_custom, p_old_start_day, p_old_end_day, p_old_end_offset, v_row.month
    );
    v_new_month := cycle_month_for_config(
      v_new_custom, v_new_start_day, v_new_end_day, v_new_end_offset, v_day
    );
    if v_new_month is distinct from v_row.month then
      insert into month_locks (company_id, month, owner_id, locked_by, locked_at)
      values (p_company_id, v_new_month, v_row.owner_id, v_row.locked_by, v_row.locked_at)
      on conflict (company_id, month) do nothing;
      delete from month_locks where company_id = p_company_id and month = v_row.month;
    end if;
  end loop;

  for v_row in select * from correction_requests where company_id = p_company_id loop
    v_day := coalesce(
      v_row.day,
      cycle_start_date_for_config(
        p_old_custom, p_old_start_day, p_old_end_day, p_old_end_offset, v_row.month
      )
    );
    v_new_month := cycle_month_for_config(
      v_new_custom, v_new_start_day, v_new_end_day, v_new_end_offset, v_day
    );
    if v_new_month is distinct from v_row.month then
      update correction_requests set month = v_new_month where id = v_row.id;
    end if;
  end loop;
end;
$$;

create or replace function refresh_company_cycle_data()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if row(new.custom_cycle, new.cycle_start_day, new.cycle_end_day, new.cycle_end_offset)
     is distinct from
     row(old.custom_cycle, old.cycle_start_day, old.cycle_end_day, old.cycle_end_offset) then
    perform rekey_company_cycle_data(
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

drop trigger if exists companies_rekey_cycle_data on companies;
create trigger companies_rekey_cycle_data
  after update of custom_cycle, cycle_start_day, cycle_end_day, cycle_end_offset on companies
  for each row execute function refresh_company_cycle_data();

-- These helpers are trigger-only/internal. Do not expose direct execution to
-- clients; a signed-in user must not be able to rewrite another owner's totals.
revoke all on function rebuild_employee_monthly(uuid, uuid, text) from public, anon, authenticated;
revoke all on function rekey_company_cycle_data(uuid, boolean, integer, integer, integer) from public, anon, authenticated;
revoke all on function refresh_company_cycle_data() from public, anon, authenticated;

create or replace function sync_monthly_from_attendance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_employee_id uuid;
  v_company_id uuid;
  v_day date;
  v_month text;
  v_old_company_id uuid;
  v_old_month text;
begin
  if tg_op = 'DELETE' then
    v_employee_id := old.employee_id;
    v_day := old.day;
    v_company_id := old.company_id;
    v_month := cycle_month_for_date(v_company_id, v_day);
    perform rebuild_employee_monthly(v_employee_id, v_company_id, v_month);
  else
    v_employee_id := new.employee_id;
    v_day := new.day;
    select company_id into v_company_id from employees where id = v_employee_id;
    if v_company_id is null then v_company_id := new.company_id; end if;
    v_month := cycle_month_for_date(v_company_id, v_day);
    perform rebuild_employee_monthly(v_employee_id, v_company_id, v_month);

    -- If a day was moved into another cycle, the old summary must be rebuilt too.
    if tg_op = 'UPDATE'
       and (old.employee_id is distinct from new.employee_id
            or old.day is distinct from new.day) then
      select company_id into v_old_company_id from employees where id = old.employee_id;
      if v_old_company_id is null then v_old_company_id := old.company_id; end if;
      v_old_month := cycle_month_for_date(v_old_company_id, old.day);
      perform rebuild_employee_monthly(old.employee_id, v_old_company_id, v_old_month);
    end if;
  end if;

  return null;
end;
$$;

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
    v_month := cycle_month_for_date(v_company_id, v_day);
  elsif tg_table_name in ('advances', 'payments') then
    if tg_op = 'DELETE' then
      v_employee_id := old.employee_id;
      v_day := old.date;
    else
      v_employee_id := new.employee_id;
      v_day := new.date;
    end if;
    select company_id into v_company_id from employees where id = v_employee_id;
    v_month := cycle_month_for_date(v_company_id, v_day);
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

  if tg_op = 'DELETE'
     and (
       not exists (select 1 from companies where id = v_company_id)
       or (v_employee_id is not null and not exists (select 1 from employees where id = v_employee_id))
     ) then
    return old;
  end if;

  if is_month_locked(v_company_id, v_month) then
    raise exception 'Cycle % is locked for this company. Unlock it before making changes.', v_month
      using errcode = 'check_violation';
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

-- Keep the rolling operator edit window based on real saves, not on whatever
-- timestamp a client happens to send.
create or replace function touch_attendance_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists attendance_days_touch_updated_at on attendance_days;
create trigger attendance_days_touch_updated_at
  before update on attendance_days
  for each row execute function touch_attendance_updated_at();

-- A day must belong to the company of the employee it references.
create or replace function validate_attendance_employee_company()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if employee_company_id(new.employee_id) is distinct from new.company_id then
    raise exception 'Attendance day company does not match the employee''s company';
  end if;
  return new;
end;
$$;

drop trigger if exists attendance_days_employee_company_guard on attendance_days;
create trigger attendance_days_employee_company_guard
  before insert or update of employee_id, company_id on attendance_days
  for each row execute function validate_attendance_employee_company();

-- Operator attendance policies use cycle keys and bind every row to one of
-- the operator's own employees.
drop policy if exists "operator can view company attendance days" on attendance_days;
create policy "operator can view company attendance days" on attendance_days for select
  using (
    is_active_operator_for(company_id)
    and operator_can_access_employee(employee_id, 'attendance')
  );

drop policy if exists "operator can add attendance days" on attendance_days;
create policy "operator can add attendance days" on attendance_days for insert
  with check (
    entered_by = auth.uid()
    and operator_can(company_id, 'attendance')
    and operator_can_access_employee(employee_id, 'attendance')
    and employee_company_id(employee_id) = company_id
    and owner_id = (select owner_id from operators where id = auth.uid())
    and not is_month_locked(company_id, cycle_month_for_date(company_id, day))
  );

drop policy if exists "operator can edit own recent attendance days" on attendance_days;
create policy "operator can edit own recent attendance days" on attendance_days for update
  using (
    entered_by = auth.uid()
    and operator_can(company_id, 'attendance')
    and operator_can_access_employee(employee_id, 'attendance')
    and updated_at > now() - interval '2 days'
    and not is_month_locked(company_id, cycle_month_for_date(company_id, day))
  )
  with check (
    entered_by = auth.uid()
    and operator_can(company_id, 'attendance')
    and operator_can_access_employee(employee_id, 'attendance')
    and employee_company_id(employee_id) = company_id
    and not is_month_locked(company_id, cycle_month_for_date(company_id, day))
  );

-- Apply late marks when a correction request is approved.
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
  v_late int;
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
      v_late := greatest(0, coalesce((r.requested_value->>'late_marks')::int,
                                     (r.requested_value->>'lateMarks')::int, 0));
      if v_status <> 'present' then
        v_ot := 0;
        v_late := 0;
      end if;
      v_note := r.requested_value->>'note';

      insert into attendance_days
        (owner_id, company_id, employee_id, day, status, ot_hours, late_marks, note, entered_by)
      values
        (r.owner_id, r.company_id, r.employee_id, v_day, v_status, v_ot, v_late, v_note, auth.uid())
      on conflict (employee_id, day) do update
        set status = excluded.status,
            ot_hours = excluded.ot_hours,
            late_marks = excluded.late_marks,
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

notify pgrst, 'reload schema';
