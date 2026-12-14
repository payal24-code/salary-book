-- HOTFIX — run this in Supabase SQL Editor.
--
-- Fixes: Could not save attendance: record "new" has no field "deduction_amount"
--
-- The activity-log trigger function is shared by every table. The old version
-- referenced new.deduction_amount directly, which does not exist on tables
-- like attendance_days, so PL/pgSQL failed while saving attendance. Reading
-- the field through JSONB works for every table.
--
-- Replacing the function updates all existing triggers automatically — no need
-- to re-run the full phase2 migration for this fix.

-- Also make sure the column the trigger talks about actually exists.
alter table monthly_records
  add column if not exists deduction_amount numeric not null default 0;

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
  -- Skip the internal monthly-record rewrite when only the mirrored
  -- deduction total changed (the deductions table logs the real edit).
  -- JSONB access keeps this safe on tables without a deduction_amount field.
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
