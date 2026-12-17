-- Phase 6 migration — direct operator accounts with a fixed password.
--
-- Run in Supabase Dashboard -> SQL Editor AFTER phase5-owner-code.sql.
-- Additive/idempotent: safe to re-run.
--
-- Outcomes:
--   * The owner adds an operator by email only. No invitation email, no
--     "set your password" step, no signup for the operator.
--   * Every operator starts with the password 11223344.
--   * Operators cannot change or reset that password. Owners keep the normal
--     forgot-password flow unchanged.

-- ---------------------------------------------------------------------------
-- 1. Let the login screen recognise an operator email without exposing rows
-- ---------------------------------------------------------------------------

create or replace function is_operator_email(p_email text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.operators
    where lower(btrim(email)) = lower(btrim(coalesce(p_email, '')))
  );
$$;

grant execute on function is_operator_email(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Freeze operator passwords at the database level
-- ---------------------------------------------------------------------------

-- This also blocks a reset link that was requested before this migration:
-- the recovery page calls updateUser({ password }), which becomes an UPDATE
-- of auth.users.encrypted_password and is rejected here.
create or replace function block_operator_password_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- This migration below temporarily allows one bulk reset of existing
  -- operator passwords to the shared default.
  if current_setting('operator_pw_reset.allowed', true) = 'on' then
    return new;
  end if;

  if new.encrypted_password is distinct from old.encrypted_password
     and exists (select 1 from public.operators op where op.id = old.id) then
    raise exception 'Operator passwords are fixed. Ask the owner for access.';
  end if;
  return new;
end;
$$;

drop trigger if exists prevent_operator_password_change on auth.users;
create trigger prevent_operator_password_change
  before update of encrypted_password on auth.users
  for each row execute function block_operator_password_change();

revoke all on function block_operator_password_change() from public, anon, authenticated;

-- Operators created by the old invite flow may have their own password.
-- Bring every existing operator onto the same default once. The setting above
-- lets this one bulk update through the trigger; it is reset immediately.
do $$
begin
  begin
    set local operator_pw_reset.allowed = 'on';
    update auth.users u
    set encrypted_password = extensions.crypt('11223344', extensions.gen_salt('bf'))
    where exists (select 1 from public.operators op where op.id = u.id);
    reset operator_pw_reset.allowed;
  exception when others then
    reset operator_pw_reset.allowed;
    raise notice 'Existing operator passwords could not be reset: %', sqlerrm;
  end;
end $$;

notify pgrst, 'reload schema';
