-- Phase 14 — Open past attendance editing for operators.
-- Until the per-month 48-hour window is introduced, active operators with
-- attendance permission may edit any attendance day in their assigned,
-- unlocked companies' cycles, including past days and rows entered by the
-- owner or another operator. Month locks and company/employee permissions
-- still apply.

drop policy if exists "operator can edit own recent attendance days" on public.attendance_days;

create policy "operator can edit company attendance days" on public.attendance_days
  for update
  using (
    operator_can(company_id, 'attendance')
    and operator_can_access_employee(employee_id, 'attendance')
    and not is_month_locked(company_id, cycle_month_for_date(company_id, day))
  )
  with check (
    operator_can(company_id, 'attendance')
    and operator_can_access_employee(employee_id, 'attendance')
    and employee_company_id(employee_id) = company_id
    and not is_month_locked(company_id, cycle_month_for_date(company_id, day))
  );
