-- Phase 9: Operator archive + richer Activity Log changes.
--
-- Additive/idempotent. Apply after phase8-operator-ota.sql.
--
-- 1. Operators can be archived (hidden from the active team, login blocked,
--    all history kept) and restored later. Suspended remains separate.
-- 2. Deleting an operator login must not delete the attendance, advances,
--    payments or activity history they touched. Audit/reference columns that
--    point at auth.users become NULL on user deletion instead of blocking it.
-- 3. The activity-log trigger also stores the previous row for updates, so the
--    Activity page can show exactly which fields changed (old -> new).

-- ---------------------------------------------------------------------------
-- 1. Operator archive
-- ---------------------------------------------------------------------------

alter table public.operators drop constraint if exists operators_status_check;
alter table public.operators
  add constraint operators_status_check
  check (status in ('active', 'suspended', 'archived'));

alter table public.operators add column if not exists archived_at timestamptz;
alter table public.operators add column if not exists archived_by uuid
  references auth.users(id) on delete set null;

-- ---------------------------------------------------------------------------
-- 2. Keep history when an operator login (auth.users row) is deleted
-- ---------------------------------------------------------------------------

alter table public.employees drop constraint if exists employees_archived_by_fkey;
alter table public.employees
  add constraint employees_archived_by_fkey
  foreign key (archived_by) references auth.users(id) on delete set null;

alter table public.monthly_records drop constraint if exists monthly_records_entered_by_fkey;
alter table public.monthly_records
  add constraint monthly_records_entered_by_fkey
  foreign key (entered_by) references auth.users(id) on delete set null;

alter table public.advances drop constraint if exists advances_entered_by_fkey;
alter table public.advances
  add constraint advances_entered_by_fkey
  foreign key (entered_by) references auth.users(id) on delete set null;

alter table public.attendance_days drop constraint if exists attendance_days_entered_by_fkey;
alter table public.attendance_days
  add constraint attendance_days_entered_by_fkey
  foreign key (entered_by) references auth.users(id) on delete set null;

alter table public.month_locks drop constraint if exists month_locks_locked_by_fkey;
alter table public.month_locks
  add constraint month_locks_locked_by_fkey
  foreign key (locked_by) references auth.users(id) on delete set null;

alter table public.correction_requests drop constraint if exists correction_requests_requested_by_fkey;
alter table public.correction_requests
  add constraint correction_requests_requested_by_fkey
  foreign key (requested_by) references auth.users(id) on delete set null;

alter table public.correction_requests drop constraint if exists correction_requests_reviewed_by_fkey;
alter table public.correction_requests
  add constraint correction_requests_reviewed_by_fkey
  foreign key (reviewed_by) references auth.users(id) on delete set null;

alter table public.activity_log drop constraint if exists activity_log_actor_id_fkey;
alter table public.activity_log
  add constraint activity_log_actor_id_fkey
  foreign key (actor_id) references auth.users(id) on delete set null;

alter table public.deductions drop constraint if exists deductions_created_by_fkey;
alter table public.deductions
  add constraint deductions_created_by_fkey
  foreign key (created_by) references auth.users(id) on delete set null;

-- ---------------------------------------------------------------------------
-- 3. Activity log: store the previous row for updates
-- ---------------------------------------------------------------------------

create or replace function public.log_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_old jsonb;
  v_details jsonb;
  v_owner_id uuid;
  v_company_id uuid;
  v_action text;
  v_email text;
  v_entity text;
  v_entity_id text;
begin
  -- Skip the internal monthly-record rewrite when only the mirrored
  -- deduction total changed (the deductions table logs the real edit).
  if tg_table_name = 'monthly_records' and tg_op = 'UPDATE'
     and (to_jsonb(new)->>'deduction_amount') is not distinct from (to_jsonb(old)->>'deduction_amount') then
    return null;
  end if;

  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
    v_action := 'deleted';
    v_details := v_row;
  elsif tg_op = 'INSERT' then
    v_row := to_jsonb(new);
    v_action := 'created';
    v_details := v_row;
  else
    v_old := to_jsonb(old);
    v_row := to_jsonb(new);
    v_action := 'updated';
    -- Top-level fields stay the new row (same shape as older entries), with
    -- the previous row under _old so the app can show old -> new changes.
    v_details := v_row || jsonb_build_object('_old', v_old);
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
    (v_owner_id, v_company_id, auth.uid(), v_email, v_action, v_entity, v_entity_id, v_details);

  return null;
end;
$$;

notify pgrst, 'reload schema';
