-- Phase 7 migration — transfer an employee to another company while keeping
-- their identity and all of their history intact.
--
-- Run in Supabase Dashboard -> SQL Editor AFTER phase6-operator-direct-access.sql.
-- Additive/idempotent: safe to re-run.
--
-- The employee's ID, owner-wide employee code, attendance, monthly records,
-- advances, payments and deductions all stay attached to the SAME employee row.
-- Only the company tag on company-scoped child rows is moved, so month locks
-- and operator access follow the worker to the new company. Everything happens
-- in one transaction: if a target cycle is locked, the whole transfer rolls
-- back and the worker stays where they were.

create or replace function transfer_employee(p_employee_id uuid, p_new_company_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_emp employees%rowtype;
  v_company companies%rowtype;
begin
  select * into v_emp from employees where id = p_employee_id;
  if not found then
    raise exception 'Employee not found.' using errcode = 'no_data_found';
  end if;
  if v_emp.user_id <> auth.uid() then
    raise exception 'You do not own this employee.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_company from companies where id = p_new_company_id;
  if not found or v_company.user_id <> auth.uid() then
    raise exception 'Company not found.' using errcode = 'no_data_found';
  end if;

  if v_emp.archived then
    raise exception 'Archived employees are frozen. Restore them before transferring.' using errcode = 'check_violation';
  end if;
  if v_emp.company_id = p_new_company_id then
    return;
  end if;

  -- Employee first so the attendance/company guard sees the new company.
  -- The employee code is preserved by set_employee_code() (phase 5).
  update employees set company_id = p_new_company_id where id = p_employee_id;

  update attendance_days set company_id = p_new_company_id where employee_id = p_employee_id;
  update deductions set company_id = p_new_company_id where employee_id = p_employee_id;
  update correction_requests set company_id = p_new_company_id where employee_id = p_employee_id;
end;
$$;

revoke all on function transfer_employee(uuid, uuid) from public, anon;
grant execute on function transfer_employee(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
