-- Run this once in Supabase Dashboard -> SQL Editor -> New query.
-- This is additive: it does not touch or delete any existing data in
-- companies / employees / monthly_records / advances / payments.

-- 1. A profile row per user, so the app can know who's an admin and
--    show a readable email next to each user's data in the admin view.
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  is_admin boolean not null default false,
  created_at timestamptz default now()
);

alter table profiles enable row level security;

-- Helper used by every policy below: true only for the logged-in admin.
-- security definer lets it read the profiles table even though RLS is on.
create or replace function is_admin()
returns boolean
language sql
security definer
set search_path = public
as $$
  select coalesce((select is_admin from profiles where id = auth.uid()), false);
$$;

-- Each user can always read/update their own profile row.
-- Admins can read every profile row (needed to show emails in the admin view).
drop policy if exists "own profile" on profiles;
create policy "own profile" on profiles for select
  using (auth.uid() = id or is_admin());
drop policy if exists "own profile update" on profiles;
create policy "own profile update" on profiles for update
  using (auth.uid() = id) with check (auth.uid() = id);

-- 2. Auto-create a profile row whenever someone signs up, so you never
--    have to do this by hand for new clients.
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into profiles (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- Backfill: create a profile row for every account that already exists
-- (your current clients), so nobody is missing one.
insert into profiles (id, email)
select id, email from auth.users
on conflict (id) do nothing;

-- 3. Widen the existing "own rows only" policies: an admin can now see
--    and manage every row, everyone else still only sees their own —
--    exactly as before. Nothing here changes who can see what unless
--    is_admin is set to true for a given account (step 4 below).
drop policy if exists "own rows only" on companies;
create policy "own rows only" on companies for all
  using (auth.uid() = user_id or is_admin())
  with check (auth.uid() = user_id or is_admin());

drop policy if exists "own rows only" on employees;
create policy "own rows only" on employees for all
  using (auth.uid() = user_id or is_admin())
  with check (auth.uid() = user_id or is_admin());

drop policy if exists "own rows only" on monthly_records;
create policy "own rows only" on monthly_records for all
  using (auth.uid() = user_id or is_admin())
  with check (auth.uid() = user_id or is_admin());

drop policy if exists "own rows only" on advances;
create policy "own rows only" on advances for all
  using (auth.uid() = user_id or is_admin())
  with check (auth.uid() = user_id or is_admin());

drop policy if exists "own rows only" on payments;
create policy "own rows only" on payments for all
  using (auth.uid() = user_id or is_admin())
  with check (auth.uid() = user_id or is_admin());

-- 4. Make yourself an admin. Run this line by itself, with your own
--    login email, AFTER everything above has run successfully:
--
--    update profiles set is_admin = true where email = 'your-login-email@example.com';
--
-- You can make more than one account an admin the same way.
