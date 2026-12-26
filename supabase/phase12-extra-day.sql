-- Phase 12: extra paid day marker on attendance.
-- An "extra day" means the worker earned one extra day's wage for that day.
-- Max 4 extra days per employee per cycle is enforced in app logic; the column
-- stores a simple boolean flag per attendance row.
-- Run in Supabase Dashboard -> SQL Editor. Additive/idempotent.

alter table attendance_days add column if not exists extra_day boolean not null default false;

-- Extra day only makes sense on a present day.
update attendance_days set extra_day = false where status <> 'present' or extra_day is null;
