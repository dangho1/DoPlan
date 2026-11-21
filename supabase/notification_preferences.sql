-- DOP-120: user-controlled notification preferences.
--
-- The notification settings screen reads and writes this row. Defaults keep
-- both channels on, which matches the behaviour before the screen existed.
--
-- `push_enabled` gates registering an Expo push token (DOP-92).
-- `event_alerts_enabled` gates local event/activity reminders (DOP-98).
--
-- Run after supabase/base_schema.sql. Idempotent.

create table if not exists public.notification_preferences (
    user_id uuid primary key references auth.users(id) on delete cascade,
    push_enabled boolean not null default true,
    event_alerts_enabled boolean not null default true,
    updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;

revoke all on public.notification_preferences from anon;
grant select, insert, update, delete on public.notification_preferences to authenticated;

drop policy if exists "Users manage their own notification preferences"
    on public.notification_preferences;
create policy "Users manage their own notification preferences"
on public.notification_preferences for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

notify pgrst, 'reload schema';
