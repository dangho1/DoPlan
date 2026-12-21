-- DOP-189: who created an activity, and who approved or declined it.
-- Run after activity_approvals.sql and push_language.sql (it uses
-- send_translated_push). Idempotent.
--
-- * A guardian other than the author can now decline a pending activity as
--   well as approve it. A declined activity stays in the calendar, marked.
-- * decided_by / decided_at record who answered and when. Only this trigger
--   writes them; activities approved before this file have no decider.
-- * When the author edits a declined activity it asks for approval again.
-- * The author gets a push when their activity is approved or declined, and
--   the other guardians get one when a declined activity is sent again.

begin;

do $$
declare tbl text;
begin
  foreach tbl in array array['calendar_events', 'recurring_activities'] loop
    execute format('alter table public.%I drop constraint if exists %I', tbl, tbl || '_approval_status_check');
    execute format($f$alter table public.%I add constraint %I
                     check (approval_status in ('approved', 'pending', 'declined'))$f$,
                   tbl, tbl || '_approval_status_check');
    execute format('alter table public.%I add column if not exists decided_by uuid
                    references auth.users (id) on delete set null', tbl);
    execute format('alter table public.%I add column if not exists decided_at timestamptz', tbl);
  end loop;
end;
$$;

create or replace function public.activity_needs_approval(p_child_id uuid, p_author uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.user_children uc
    left join public.notification_preferences np on np.user_id = uc.user_id
    where uc.child_id = p_child_id and uc.user_id <> p_author
      and coalesce(np.activities_require_approval, true)
  );
$$;

revoke all on function public.activity_needs_approval(uuid, uuid) from public, anon, authenticated;

create or replace function public.gate_activity_approval()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id or new.child_id is distinct from old.child_id then
      raise exception 'Cannot change activity author or child';
    end if;

    if new.approval_status is distinct from old.approval_status then
      if old.approval_status <> 'pending' or new.approval_status not in ('approved', 'declined')
         or auth.uid() is null or auth.uid() = old.user_id
         or not exists (select 1 from public.user_children
                        where child_id = old.child_id and user_id = auth.uid()) then
        raise exception 'Another guardian must approve or decline this activity';
      end if;
      new.decided_by := auth.uid();
      new.decided_at := now();
      return new;
    end if;

    -- Nobody writes the decision by hand.
    new.decided_by := old.decided_by;
    new.decided_at := old.decided_at;

    -- The author changing a declined activity asks for approval again.
    if old.approval_status = 'declined' and auth.uid() = old.user_id then
      new.decided_by := null;
      new.decided_at := null;
      new.approval_status := case
        when public.activity_needs_approval(new.child_id, new.user_id) then 'pending'
        else 'approved'
      end;
    end if;
    return new;
  end if;

  if auth.uid() is not null and new.user_id is distinct from auth.uid() then
    raise exception 'Invalid activity author';
  end if;
  new.approval_status := 'approved';
  new.decided_by := null;
  new.decided_at := null;
  -- Bulk calendar imports should not create hundreds of approval requests.
  if tg_table_name = 'calendar_events' then
    if new.event_type = 'imported' then return new; end if;
  end if;
  if public.activity_needs_approval(new.child_id, new.user_id) then
    new.approval_status := 'pending';
  end if;
  return new;
end;
$$;

create or replace function public.notify_on_activity_decision()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  child_name text;
  actor_name text;
  recipients uuid[];
begin
  if new.approval_status is not distinct from old.approval_status then
    return new;
  end if;
  select name into child_name from public.children where id = new.child_id;

  if new.approval_status in ('approved', 'declined') and new.decided_by is not null then
    if new.user_id is null then return new; end if;
    select coalesce(nullif(trim(display_name), ''), 'Your co-parent') into actor_name
      from public.user_profiles where user_id = new.decided_by;
    if not exists (select 1 from public.notification_preferences
                   where user_id = new.user_id and push_enabled = false) then
      perform public.send_translated_push(
        array[new.user_id],
        case when new.approval_status = 'approved'
             then format('%s approved', coalesce(actor_name, 'Your co-parent'))
             else format('%s declined', coalesce(actor_name, 'Your co-parent')) end,
        format('%s · %s', child_name, new.activity_name),
        case when new.approval_status = 'approved'
             then format('%s godkände', coalesce(actor_name, 'Din medförälder'))
             else format('%s avböjde', coalesce(actor_name, 'Din medförälder')) end,
        format('%s · %s', child_name, new.activity_name),
        jsonb_build_object('target', 'calendar', 'childId', new.child_id, 'start', new.start_time)
      );
    end if;
    return new;
  end if;

  if old.approval_status = 'declined' and new.approval_status = 'pending' then
    select array_agg(uc.user_id) into recipients
      from public.user_children uc
      left join public.notification_preferences np on np.user_id = uc.user_id
     where uc.child_id = new.child_id and uc.user_id <> new.user_id
       and coalesce(np.push_enabled, true);
    perform public.send_translated_push(
      recipients,
      'Activity to approve',
      format('%s · %s', child_name, new.activity_name),
      'Aktivitet att godkänna',
      format('%s · %s', child_name, new.activity_name),
      jsonb_build_object('target', 'calendar', 'childId', new.child_id, 'start', new.start_time)
    );
  end if;
  return new;
end;
$$;

do $$
declare tbl text;
begin
  foreach tbl in array array['calendar_events', 'recurring_activities'] loop
    execute format('drop trigger if exists notify_on_activity_decision on public.%I', tbl);
    -- Not "update of approval_status": an edit of a declined activity changes
    -- the status in the gate trigger, outside the statement's column list.
    execute format('create trigger notify_on_activity_decision after update on public.%I
                    for each row when (old.approval_status is distinct from new.approval_status)
                    execute function public.notify_on_activity_decision()', tbl);
  end loop;
end;
$$;

commit;

notify pgrst, 'reload schema';
