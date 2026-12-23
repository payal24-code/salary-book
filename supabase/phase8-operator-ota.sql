-- Phase 8: self-hosted OTA for the Operator APK.
--
-- Adds ONLY new objects. No existing table, column, row or policy is changed,
-- so this is safe to run after Phases 1-7. Updates are web bundles (HTML/CSS/JS)
-- stored in a PRIVATE Supabase Storage bucket and served by the `app-updates`
-- Edge Function, which checks the app's anon key (not a user session) so
-- updates work before sign-in as well.

-- 1. Update registry -------------------------------------------------------
create table if not exists public.app_updates (
  id uuid primary key default gen_random_uuid(),
  version text not null,                 -- bundle version, e.g. '1.0.7'
  channel text not null default 'production',
  min_native_build integer not null default 1, -- APK versionCode must be >= this
  bundle_path text not null,             -- object path inside the private bucket
  sha256 text not null,                  -- 64 lowercase hex chars
  signature text,                        -- base64 ECDSA P-256 signature over sha256
  notes text,
  mandatory boolean not null default false,
  active boolean not null default false,
  created_at timestamptz not null default now(),
  constraint app_updates_sha256_format check (sha256 ~ '^[0-9a-f]{64}$'),
  constraint app_updates_version_not_blank check (length(trim(version)) > 0),
  constraint app_updates_min_build_positive check (min_native_build > 0)
);

-- Only one active bundle per channel.
create unique index if not exists app_updates_active_channel_key
  on public.app_updates (channel) where active;
create index if not exists app_updates_created_at_idx
  on public.app_updates (channel, created_at desc);

alter table public.app_updates enable row level security;

-- No anon/authenticated policies by design: clients MUST go through the Edge
-- Function, which checks the app key and mints a short-lived signed URL. The
-- service role bypasses RLS and is the only key that can read/write here.
revoke all on public.app_updates from anon, authenticated;
grant usage on schema public to service_role;
grant select, insert, update, delete on public.app_updates to service_role;

-- 2. Private bundle storage ------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'operator-app-updates',
  'operator-app-updates',
  false,
  20971520, -- 20 MB, plenty for a ~250 KB web bundle
  array['application/zip']
)
on conflict (id) do nothing;

-- No storage policies for anon/authenticated. The Edge Function creates a
-- short-lived signed URL with the service role; nobody can list or read the
-- bucket directly.

notify pgrst, 'reload schema';
