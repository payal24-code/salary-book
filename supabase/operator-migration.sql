-- Run this once in Supabase Dashboard -> SQL Editor -> New query.
-- Requires admin-migration.sql to already be applied (uses is_admin()).
-- This is additive only: it does not touch or delete any existing data.

-- 1. One row per operator login: which owner invited them, which single
--    company they're locked to, and exactly which actions they're allowed.
create table if not exists operators (
  id uuid primary key references auth.users(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references companies(id) on delete cascade,
  email text not null,
  status text not null default 'active' check (status in ('active', 'suspended')),
  can_mark_attendance boolean not null default true,
  can_add_advances boolean not null default true,
  created_at timestamptz default now()
);

alter table operators enable row level security;

-- Owner has full control over the operator accounts they created.
drop policy if exists "owner manages own operators" on operators;
create policy "owner manages own operators" on operators for all
  using (auth.uid() = owner_id or is_admin())
  with check (auth.uid() = owner_id or is_admin());

-- An operator can read their own row (so the app knows their company +
-- permissions right after login) but cannot change it themselves.
drop policy if exists "operator can view own record" on operators;
create policy "operator can view own record" on operators for select
  using (auth.uid() = id);

-- 2. Track who actually entered each attendance/advance row, separately
--    from user_id (which stays the owner's id, so the owner's existing
--    "own rows only" access and totals keep working exactly as before).
alter table monthly_records add column if not exists entered_by uuid references auth.users(id);
alter table advances add column if not exists entered_by uuid references auth.users(id);

-- 3. Let an operator see the one company (and its employees) they're
--    assigned to -- read-only; they can never add/edit/delete a company
--    or an employee record, only attendance and advances for employees
--    that already exist.
drop policy if exists "operator can view assigned company" on companies;
create policy "operator can view assigned company" on companies for select
  using (
    exists (
      select 1 from operators op
      where op.company_id = companies.id
        and op.id = auth.uid()
        and op.status = 'active'
    )
  );

drop policy if exists "operator can view assigned employees" on employees;
create policy "operator can view assigned employees" on employees for select
  using (
    exists (
      select 1 from operators op
      where op.company_id = employees.company_id
        and op.id = auth.uid()
        and op.status = 'active'
    )
  );

-- 4. Attendance: operator can view and add records for their company's
--    employees, only if can_mark_attendance is on, and can only edit an
--    entry they themselves made, and only within 2 days of creating it
--    (a rolling edit window -- older entries become read-only to them).
drop policy if exists "operator can view company attendance" on monthly_records;
create policy "operator can view company attendance" on monthly_records for select
  using (
    exists (
      select 1 from employees e
      join operators op on op.company_id = e.company_id
      where e.id = monthly_records.employee_id
        and op.id = auth.uid()
        and op.status = 'active'
    )
  );

drop policy if exists "operator can add attendance" on monthly_records;
create policy "operator can add attendance" on monthly_records for insert
  with check (
    entered_by = auth.uid()
    and exists (
      select 1 from employees e
      join operators op on op.company_id = e.company_id
      where e.id = monthly_records.employee_id
        and op.id = auth.uid()
        and op.status = 'active'
        and op.can_mark_attendance = true
        and monthly_records.user_id = op.owner_id
    )
  );

drop policy if exists "operator can edit recent own attendance" on monthly_records;
create policy "operator can edit recent own attendance" on monthly_records for update
  using (entered_by = auth.uid() and created_at > now() - interval '2 days')
  with check (entered_by = auth.uid());

-- 5. Advances: operator can view and add for their company's employees,
--    only if can_add_advances is on. No edit/delete for the operator --
--    once logged, an advance can only be corrected by the owner, which
--    keeps a clean, trustworthy trail of money handed out.
drop policy if exists "operator can view company advances" on advances;
create policy "operator can view company advances" on advances for select
  using (
    exists (
      select 1 from employees e
      join operators op on op.company_id = e.company_id
      where e.id = advances.employee_id
        and op.id = auth.uid()
        and op.status = 'active'
    )
  );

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
  );

-- Nothing above changes what the owner can do: the original "own rows
-- only" policies (auth.uid() = user_id) are untouched and still give the
-- owner full read/write/delete access to everything in their account.
