-- Phase 10 migration — let one operator manage one or more companies.
--
-- Run in Supabase Dashboard -> SQL Editor AFTER phase9-operator-archive-activity.sql.
--
-- What changes:
--   * New `operator_companies` table (operator_id, company_id, owner_id).
--     Every existing single-company assignment is copied into it.
--   * Operator helper functions and the companies RLS policy now check the
--     many-to-many assignments instead of operators.company_id.
--   * `set_operator_companies()` lets the owner replace an operator's
--     companies atomically from Team -> Edit companies.
--   * Assignment changes are recorded in the Activity Log.
--   * The old single-company `operators.company_id` column is dropped.
--
-- Transactional and safe to re-run. Existing operators keep their company.

begin;

-- ---------------------------------------------------------------------------
-- 1. Many-to-many operator <-> company assignments
-- ---------------------------------------------------------------------------

create table if not exists public.operator_companies (
  operator_id uuid not null references public.operators(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (operator_id, company_id)
);

create index if not exists operator_companies_company_idx
  on public.operator_companies (company_id);

-- Copy existing single-company assignments before removing the old column.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'operators'
      and column_name = 'company_id'
  ) then
    insert into public.operator_companies (operator_id, company_id, owner_id)
    select id, company_id, owner_id
    from public.operators
    where company_id is not null
    on conflict (operator_id, company_id) do nothing;
  end if;
end $$;

alter table public.operator_companies enable row level security;

grant select, insert, update, delete on public.operator_companies to authenticated;
grant select, insert, update, delete on public.operator_companies to service_role;

drop policy if exists "owner manages operator companies" on public.operator_companies;
create policy "owner manages operator companies" on public.operator_companies for all
  using (owner_id = auth.uid() or is_admin())
  with check (
    (owner_id = auth.uid() or is_admin())
    and exists (
      select 1 from public.operators o
      where o.id = operator_id
        and (o.owner_id = auth.uid() or is_admin())
    )
    and exists (
      select 1 from public.companies c
      where c.id = company_id
        and (c.user_id = auth.uid() or is_admin())
    )
  );

drop policy if exists "operator can view own companies" on public.operator_companies;
create policy "operator can view own companies" on public.operator_companies for select
  using (
    operator_id = auth.uid()
    and exists (
      select 1 from public.operators o
      where o.id = operator_id
        and o.status = 'active'
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Operator helpers now consult operator_companies
-- ---------------------------------------------------------------------------

create or replace function public.is_active_operator_for(p_company_id uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.operators op
    join public.operator_companies oc on oc.operator_id = op.id
    where op.id = auth.uid()
      and op.status = 'active'
      and oc.company_id = p_company_id
  );
$$;

create or replace function public.operator_can(p_company_id uuid, p_permission text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.operators op
    join public.operator_companies oc on oc.operator_id = op.id
    where op.id = auth.uid()
      and op.status = 'active'
      and oc.company_id = p_company_id
      and case p_permission
          when 'attendance' then op.can_mark_attendance
          when 'advances' then op.can_add_advances
          else false
        end
  );
$$;

create or replace function public.operator_can_access_employee(p_employee_id uuid, p_permission text default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.employees e
    join public.operator_companies oc on oc.company_id = e.company_id
    join public.operators op on op.id = oc.operator_id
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

create or replace function public.get_operator_employees(p_company_id uuid)
returns table (id uuid, employee_code text, name text, company_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select e.id, e.employee_code, e.name, e.company_id
  from public.employees e
  where e.company_id = p_company_id
    and not coalesce(e.archived, false)
    and exists (
      select 1
      from public.operators op
      join public.operator_companies oc on oc.operator_id = op.id
      where op.id = auth.uid()
        and op.status = 'active'
        and oc.company_id = p_company_id
    )
  order by e.employee_code nulls last, e.name
$$;

revoke all on function public.is_active_operator_for(uuid) from public, anon;
grant execute on function public.is_active_operator_for(uuid) to authenticated;
revoke all on function public.operator_can(uuid, text) from public, anon;
grant execute on function public.operator_can(uuid, text) to authenticated;
revoke all on function public.operator_can_access_employee(uuid, text) from public, anon;
grant execute on function public.operator_can_access_employee(uuid, text) to authenticated;
revoke all on function public.get_operator_employees(uuid) from public, anon;
grant execute on function public.get_operator_employees(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Company visibility for assigned operators
-- ---------------------------------------------------------------------------

drop policy if exists "operator can view assigned company" on public.companies;
create policy "operator can view assigned company" on public.companies for select
  using (is_active_operator_for(id));

-- ---------------------------------------------------------------------------
-- 4. Owner action: atomically replace an operator's companies
-- ---------------------------------------------------------------------------

create or replace function public.set_operator_companies(p_operator_id uuid, p_company_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id uuid;
  v_caller uuid := auth.uid();
  v_ids uuid[];
begin
  if v_caller is null then
    raise exception 'You must be signed in.' using errcode = '42501';
  end if;

  select owner_id into v_owner_id
  from public.operators
  where id = p_operator_id;
  if not found then
    raise exception 'Operator not found.' using errcode = 'P0002';
  end if;

  if v_owner_id <> v_caller and not public.is_admin() then
    raise exception 'You can only manage companies for your own operators.' using errcode = '42501';
  end if;

  select array_agg(distinct t.cid) into v_ids
  from unnest(coalesce(p_company_ids, array[]::uuid[])) as t(cid)
  where t.cid is not null;

  if v_ids is null or coalesce(array_length(v_ids, 1), 0) = 0 then
    raise exception 'Select at least one company for this operator.';
  end if;

  if (
    select count(*)
    from public.companies c
    where c.id = any(v_ids)
      and c.user_id = v_owner_id
  ) <> array_length(v_ids, 1) then
    raise exception 'One or more selected companies do not belong to this operator''s owner.' using errcode = '42501';
  end if;

  delete from public.operator_companies
  where operator_id = p_operator_id
    and not (company_id = any(v_ids));

  insert into public.operator_companies (operator_id, company_id, owner_id)
  select p_operator_id, t.cid, v_owner_id
  from unnest(v_ids) as t(cid)
  on conflict (operator_id, company_id) do nothing;
end;
$$;

revoke all on function public.set_operator_companies(uuid, uuid[]) from public, anon;
grant execute on function public.set_operator_companies(uuid, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Record assignment additions / removals in the Activity Log
-- ---------------------------------------------------------------------------

drop trigger if exists operator_companies_log_activity on public.operator_companies;
create trigger operator_companies_log_activity
  after insert or update or delete on public.operator_companies
  for each row execute function public.log_activity();

-- ---------------------------------------------------------------------------
-- 6. Remove the old single-company column
-- ---------------------------------------------------------------------------

alter table public.operators drop column if exists company_id;

notify pgrst, 'reload schema';

commit;
