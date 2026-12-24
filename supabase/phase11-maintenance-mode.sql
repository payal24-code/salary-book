-- Phase 11: admin-only site pause ("masti mode").
-- A single DB-backed flag pauses BOTH the owner web app and the operator APK.
-- Everyone can read it so the pause screen appears without a sign-in; only
-- profiles.is_admin = true can change it. Admin accounts bypass the screen so
-- they can always turn the site back on.

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

alter table public.app_settings enable row level security;

grant select on public.app_settings to anon, authenticated;
grant insert, update, delete on public.app_settings to authenticated;

drop policy if exists "anyone can read app settings" on public.app_settings;
create policy "anyone can read app settings" on public.app_settings
  for select using (true);

drop policy if exists "only admin can write app settings" on public.app_settings;
create policy "only admin can write app settings" on public.app_settings
  for all using (public.is_admin()) with check (public.is_admin());

insert into public.app_settings (key, value)
values ('maintenance', '{"enabled": false}'::jsonb)
on conflict (key) do nothing;
