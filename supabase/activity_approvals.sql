-- DOP-171: co-parent approval for recurring activities.
--
-- When a guardian adds an activity for a shared child, the activity lands in
-- both calendars immediately, but it is gated to `approval_status = 'pending'`
-- whenever another guardian of that child has "require approval" turned on
-- (their `notification_preferences.activities_require_approval`, default on).
-- Those co-parents are pushed a notification and approve the activity to flip
-- it to `approved`. A child with a single guardian never needs approval.
--
-- Run after supabase/base_schema.sql, supabase/recurring_activities_schema.sql
-- and supabase/push_notifications.sql. Idempotent.

-- ---------------------------------------------------------------------------
-- 1. Approval state on activities
-- ---------------------------------------------------------------------------

alter table public.recurring_activities
  add column if not exists approval_status text not null default 'approved'
  check (approval_status in ('approved', 'pending'));

-- ---------------------------------------------------------------------------
-- 2. Per-user setting: require approval for activities I co-parent
-- ---------------------------------------------------------------------------

alter table public.notification_preferences
  add column if not exists activities_require_approval boolean not null default true;

-- ---------------------------------------------------------------------------
-- 3. Gate approval on insert, based on the other guardians' settings
-- ---------------------------------------------------------------------------

create or replace function public.gate_activity_approval()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requires_approval boolean;
begin
  -- A co-parent who shares this child and has approval turned on means the
  -- new activity waits for their approval. `coalesce` keeps the default on
  -- for anyone who has not created a preferences row yet.
  select exists (
    select 1
      from public.user_children uc
      join public.notification_preferences np on np.user_id = uc.user_id
     where uc.child_id = new.child_id
       and uc.user_id <> new.user_id
       and coalesce(np.activities_require_approval, true)
  ) into requires_approval;

  new.approval_status := case when requires_approval then 'pending' else 'approved' end;
  return new;
end;
$$;

drop trigger if exists gate_activity_approval on public.recurring_activities;
create trigger gate_activity_approval
before insert on public.recurring_activities
for each row execute function public.gate_activity_approval();

-- ---------------------------------------------------------------------------
-- 4. Notify co-parents when a pending activity is created
-- ---------------------------------------------------------------------------

create or replace function public.notify_on_activity_created()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  recipients uuid[];
  child_name text;
  actor_name text;
begin
  if new.approval_status <> 'pending' then
    return new;
  end if;

  select array_agg(uc.user_id)
    into recipients
    from public.user_children uc
   where uc.child_id = new.child_id
     and uc.user_id <> new.user_id;

  select name into child_name from public.children where id = new.child_id;

  select coalesce(nullif(display_name, ''), 'A guardian')
    into actor_name
    from public.user_profiles
   where user_id = new.user_id;

  perform public.send_push_to_users(
    recipients,
    'Activity to approve',
    format('%s added "%s" for %s',
           coalesce(actor_name, 'A guardian'),
           new.activity_name,
           coalesce(child_name, 'your child')),
    jsonb_build_object('target', 'child', 'childId', new.child_id)
  );

  return new;
end;
$$;

drop trigger if exists notify_on_activity_created on public.recurring_activities;
create trigger notify_on_activity_created
after insert on public.recurring_activities
for each row execute function public.notify_on_activity_created();

notify pgrst, 'reload schema';
