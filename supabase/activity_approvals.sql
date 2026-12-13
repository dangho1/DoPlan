-- DOP-171. Run after base_schema, recurring_activities_schema,
-- notification_preferences and push_notifications. Existing rows stay approved.
alter table public.recurring_activities
  add column if not exists approval_status text not null default 'approved'
    check (approval_status in ('approved','pending'));
alter table public.calendar_events
  add column if not exists approval_status text not null default 'approved'
    check (approval_status in ('approved','pending'));
alter table public.notification_preferences
  add column if not exists activities_require_approval boolean not null default true;

create or replace function public.gate_activity_approval()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id or new.child_id is distinct from old.child_id then
      raise exception 'Cannot change activity author or child';
    end if;
    if new.approval_status is distinct from old.approval_status then
      if old.approval_status <> 'pending' or new.approval_status <> 'approved'
         or auth.uid() is null or auth.uid() = old.user_id
         or not exists (select 1 from public.user_children
                        where child_id = old.child_id and user_id = auth.uid()) then
        raise exception 'Another guardian must approve this activity';
      end if;
    end if;
    return new;
  end if;

  if auth.uid() is not null and new.user_id is distinct from auth.uid() then
    raise exception 'Invalid activity author';
  end if;
  new.approval_status := 'approved';
  -- Bulk calendar imports should not create hundreds of approval requests.
  if tg_table_name = 'calendar_events' then
    if new.event_type = 'imported' then return new; end if;
  end if;
  if exists (
    select 1 from public.user_children uc
    left join public.notification_preferences np on np.user_id = uc.user_id
    where uc.child_id = new.child_id and uc.user_id <> new.user_id
      and coalesce(np.activities_require_approval, true)
  ) then
    new.approval_status := 'pending';
  end if;
  return new;
end;
$$;

create or replace function public.notify_on_activity_created()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  recipients uuid[];
  child_name text;
begin
  if tg_table_name = 'calendar_events' then
    if new.event_type = 'imported' then return new; end if;
  end if;
  select array_agg(uc.user_id) into recipients
    from public.user_children uc
    left join public.notification_preferences np on np.user_id = uc.user_id
   where uc.child_id = new.child_id and uc.user_id <> new.user_id
     and coalesce(np.push_enabled, true);
  if recipients is null then return new; end if;
  select name into child_name from public.children where id = new.child_id;
  perform public.send_push_to_users(
    recipients,
    case when new.approval_status = 'pending' then 'Activity to approve' else 'New activity' end,
    format('%s · %s', child_name, new.activity_name),
    jsonb_build_object('target', 'calendar', 'childId', new.child_id,
                       'start', new.start_time)
  );
  return new;
end;
$$;

do $$
declare tbl text;
begin
  foreach tbl in array array['calendar_events','recurring_activities'] loop
    execute format('drop trigger if exists gate_activity_approval on public.%I', tbl);
    execute format('create trigger gate_activity_approval before insert or update on public.%I
                    for each row execute function public.gate_activity_approval()', tbl);
    execute format('drop trigger if exists notify_on_activity_created on public.%I', tbl);
    execute format('create trigger notify_on_activity_created after insert on public.%I
                    for each row execute function public.notify_on_activity_created()', tbl);
  end loop;
end;
$$;
notify pgrst, 'reload schema';
