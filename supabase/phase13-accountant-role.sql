-- Phase 13 migration — accountant login (money-only role).
--
-- Additive and safe to re-run: creates the `accountants` registry, helper
-- functions, and read/money-write RLS policies. No existing table, row, or
-- policy is modified, so owner web and operator APK keep working unchanged.
--
-- An accountant is invited by an owner (see supabase/functions/invite-accountant),
-- sees ALL companies belonging to that owner (read-only), and may add, edit,
-- and delete advances, payments and deductions in unlocked cycles only.
-- Everything else — attendance, employees, companies, locks, corrections,
-- team, admin/settings — stays denied by the existing RLS policies.

-- ---------------------------------------------------------------------------
-- 1. Accountant accounts
-- ---------------------------------------------------------------------------

create table if not exists public.accountants (
  id uuid primary key references auth.users(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  email text,
  status text not null default 'active' check (status in ('active', 'suspended', 'archived')),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  archived_by uuid references auth.users(id) on delete set null
);

create index if not exists accountants_owner_id_idx on public.accountants (owner_id);

alter table public.accountants enable row level security;

drop policy if exists "owner manages own accountants" on public.accountants;
create policy "owner manages own accountants" on public.accountants for all
  using (auth.uid() = owner_id or public.is_admin())
  with check (auth.uid() = owner_id or public.is_admin());

drop policy if exists "accountant can view own record" on public.accountants;
create policy "accountant can view own record" on public.accountants for select
  using (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- 2. Security-definer helpers (avoid recursive RLS on accountants/employees)
-- ---------------------------------------------------------------------------

create or replace function public.is_active_accountant_for_owner(p_owner_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.accountants a
    where a.id = auth.uid()
      and a.owner_id = p_owner_id
      and a.status = 'active'
  );
$$;

create or replace function public.accountant_can_access_employee(p_employee_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.employees e
    join public.accountants a on a.owner_id = e.user_id
    where e.id = p_employee_id
      and a.id = auth.uid()
      and a.status = 'active'
  );
$$;

revoke all on function public.is_active_accountant_for_owner(uuid) from public, anon;
revoke all on function public.accountant_can_access_employee(uuid) from public, anon;
grant execute on function public.is_active_accountant_for_owner(uuid) to authenticated;
grant execute on function public.accountant_can_access_employee(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Read-only visibility of the owner's data
--    (additive SELECT policies; existing owner policies are untouched)
-- ---------------------------------------------------------------------------

drop policy if exists "accountant can view owner companies" on public.companies;
create policy "accountant can view owner companies" on public.companies for select
  using (public.is_active_accountant_for_owner(user_id));

drop policy if exists "accountant can view owner employees" on public.employees;
create policy "accountant can view owner employees" on public.employees for select
  using (public.is_active_accountant_for_owner(user_id));

drop policy if exists "accountant can view owner monthly records" on public.monthly_records;
create policy "accountant can view owner monthly records" on public.monthly_records for select
  using (public.is_active_accountant_for_owner(user_id));

drop policy if exists "accountant can view owner attendance days" on public.attendance_days;
create policy "accountant can view owner attendance days" on public.attendance_days for select
  using (public.is_active_accountant_for_owner(owner_id));

drop policy if exists "accountant can view owner holidays" on public.holidays;
create policy "accountant can view owner holidays" on public.holidays for select
  using (public.is_active_accountant_for_owner(owner_id));

drop policy if exists "accountant can view owner month locks" on public.month_locks;
create policy "accountant can view owner month locks" on public.month_locks for select
  using (public.is_active_accountant_for_owner(owner_id));

drop policy if exists "accountant can view owner advances" on public.advances;
create policy "accountant can view owner advances" on public.advances for select
  using (public.is_active_accountant_for_owner(user_id));

drop policy if exists "accountant can view owner payments" on public.payments;
create policy "accountant can view owner payments" on public.payments for select
  using (public.is_active_accountant_for_owner(user_id));

drop policy if exists "accountant can view owner deductions" on public.deductions;
create policy "accountant can view owner deductions" on public.deductions for select
  using (public.is_active_accountant_for_owner(owner_id));

drop policy if exists "accountant can view owner activity" on public.activity_log;
create policy "accountant can view owner activity" on public.activity_log for select
  using (public.is_active_accountant_for_owner(owner_id));

-- ---------------------------------------------------------------------------
-- 4. Money writes: advances, payments, deductions (unlocked cycles only)
--    Rows keep the owner's user_id/owner_id so all owner dashboards, advance
--    ledgers, reports and Excel exports pick them up automatically.
-- ---------------------------------------------------------------------------

drop policy if exists "accountant can add advances" on public.advances;
create policy "accountant can add advances" on public.advances for insert
  with check (
    public.accountant_can_access_employee(employee_id)
    and user_id = (select owner_id from public.accountants where id = auth.uid() and status = 'active')
    and entered_by = auth.uid()
    and not public.is_month_locked(
      public.employee_company_id(employee_id),
      public.cycle_month_for_date(public.employee_company_id(employee_id), date)
    )
  );

drop policy if exists "accountant can edit owner advances" on public.advances;
create policy "accountant can edit owner advances" on public.advances for update
  using (
    public.accountant_can_access_employee(employee_id)
    and user_id = (select owner_id from public.accountants where id = auth.uid() and status = 'active')
  )
  with check (
    public.accountant_can_access_employee(employee_id)
    and user_id = (select owner_id from public.accountants where id = auth.uid() and status = 'active')
    and not public.is_month_locked(
      public.employee_company_id(employee_id),
      public.cycle_month_for_date(public.employee_company_id(employee_id), date)
    )
  );

drop policy if exists "accountant can delete owner advances" on public.advances;
create policy "accountant can delete owner advances" on public.advances for delete
  using (
    public.accountant_can_access_employee(employee_id)
    and user_id = (select owner_id from public.accountants where id = auth.uid() and status = 'active')
    and not public.is_month_locked(
      public.employee_company_id(employee_id),
      public.cycle_month_for_date(public.employee_company_id(employee_id), date)
    )
  );

drop policy if exists "accountant can add payments" on public.payments;
create policy "accountant can add payments" on public.payments for insert
  with check (
    public.accountant_can_access_employee(employee_id)
    and user_id = (select owner_id from public.accountants where id = auth.uid() and status = 'active')
    and not public.is_month_locked(
      public.employee_company_id(employee_id),
      public.cycle_month_for_date(public.employee_company_id(employee_id), date)
    )
  );

drop policy if exists "accountant can edit owner payments" on public.payments;
create policy "accountant can edit owner payments" on public.payments for update
  using (
    public.accountant_can_access_employee(employee_id)
    and user_id = (select owner_id from public.accountants where id = auth.uid() and status = 'active')
  )
  with check (
    public.accountant_can_access_employee(employee_id)
    and user_id = (select owner_id from public.accountants where id = auth.uid() and status = 'active')
    and not public.is_month_locked(
      public.employee_company_id(employee_id),
      public.cycle_month_for_date(public.employee_company_id(employee_id), date)
    )
  );

drop policy if exists "accountant can delete owner payments" on public.payments;
create policy "accountant can delete owner payments" on public.payments for delete
  using (
    public.accountant_can_access_employee(employee_id)
    and user_id = (select owner_id from public.accountants where id = auth.uid() and status = 'active')
    and not public.is_month_locked(
      public.employee_company_id(employee_id),
      public.cycle_month_for_date(public.employee_company_id(employee_id), date)
    )
  );

drop policy if exists "accountant can add deductions" on public.deductions;
create policy "accountant can add deductions" on public.deductions for insert
  with check (
    public.accountant_can_access_employee(employee_id)
    and owner_id = (select owner_id from public.accountants where id = auth.uid() and status = 'active')
    and company_id = public.employee_company_id(employee_id)
    and created_by = auth.uid()
    and not public.is_month_locked(company_id, month)
  );

drop policy if exists "accountant can edit owner deductions" on public.deductions;
create policy "accountant can edit owner deductions" on public.deductions for update
  using (
    public.accountant_can_access_employee(employee_id)
    and owner_id = (select owner_id from public.accountants where id = auth.uid() and status = 'active')
  )
  with check (
    public.accountant_can_access_employee(employee_id)
    and owner_id = (select owner_id from public.accountants where id = auth.uid() and status = 'active')
    and company_id = public.employee_company_id(employee_id)
    and not public.is_month_locked(company_id, month)
  );

drop policy if exists "accountant can delete owner deductions" on public.deductions;
create policy "accountant can delete owner deductions" on public.deductions for delete
  using (
    public.accountant_can_access_employee(employee_id)
    and owner_id = (select owner_id from public.accountants where id = auth.uid() and status = 'active')
    and not public.is_month_locked(company_id, month)
  );
