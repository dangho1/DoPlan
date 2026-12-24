-- A change of responsibility for several days is saved as one request per
-- child and day, all in one statement. Without this file every one of those
-- days sends its own push, and its own reminder every day after that.
--
-- Rows from the same statement share `created_at`, and rows answered in the
-- same statement share `reviewed_at`. Only the first day of such a group sends
-- a push, and it names the first and the last day. Whoever asked is told both
-- when it is approved and when it is declined, and by whom.
--
-- Replaces three functions from push_language.sql: run this again after
-- re-running that file. No tables or columns change.
--
-- Run after custody_request_reminders.sql and push_language.sql. Idempotent.

begin;

-- ---------------------------------------------------------------------------
-- Asked, and answered: whoever asked is told, whatever the answer is
-- ---------------------------------------------------------------------------

create or replace function public.notify_on_custody_override_request()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    recipients uuid[];
    child_name text;
    reviewer text;
    first_day date;
    last_day date;
    days_en text;
    days_sv text;
begin
    -- After-row triggers run when the whole statement is done, so every row of
    -- the group is there.
    select min(r.date), max(r.date)
      into first_day, last_day
      from public.custody_override_requests r
     where r.child_id = new.child_id
       and r.requested_by is not distinct from new.requested_by
       and r.created_at = new.created_at
       and r.status = new.status
       and r.reviewed_at is not distinct from new.reviewed_at;

    if new.date <> first_day then
        return new;
    end if;

    days_en := to_char(first_day, 'DD Mon');
    days_sv := public.swedish_day(first_day);
    if last_day > first_day then
        days_en := days_en || ' – ' || to_char(last_day, 'DD Mon');
        days_sv := days_sv || ' – ' || public.swedish_day(last_day);
    end if;

    select name into child_name from public.children where id = new.child_id;

    if tg_op = 'INSERT' then
        select array_agg(user_id)
          into recipients
          from public.user_children
         where child_id = new.child_id
           and user_id <> coalesce(new.requested_by, '00000000-0000-0000-0000-000000000000'::uuid);

        perform public.send_translated_push(
            recipients,
            'Day change request',
            format('A change for %s on %s needs your approval',
                   coalesce(child_name, 'your child'), days_en),
            'Förfrågan om ändrad dag',
            format('En ändring för %s den %s behöver ditt godkännande',
                   coalesce(child_name, 'ditt barn'), days_sv),
            jsonb_build_object('target', 'child', 'childId', new.child_id)
        );
    elsif old.status = 'pending' and new.status in ('approved', 'rejected') then
        select nullif(trim(display_name), '') into reviewer
          from public.user_profiles where user_id = new.reviewed_by;

        perform public.send_translated_push(
            array[new.requested_by],
            format(case when new.status = 'approved' then '%s approved your request'
                        else '%s declined your request' end,
                   coalesce(reviewer, 'Your co-parent')),
            format('%s · %s', coalesce(child_name, 'Your child'), days_en),
            format(case when new.status = 'approved' then '%s godkände din förfrågan'
                        else '%s avslog din förfrågan' end,
                   coalesce(reviewer, 'Din medförälder')),
            format('%s · %s', coalesce(child_name, 'Ditt barn'), days_sv),
            jsonb_build_object('target', 'child', 'childId', new.child_id)
        );
    end if;

    return new;
exception when others then
    return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Approved: the change itself is saved, one row per day
-- ---------------------------------------------------------------------------

create or replace function public.notify_on_custody_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    recipients uuid[];
    child_name text;
    actor uuid := coalesce(auth.uid(), new.created_by);
    approved boolean;
    first_day date;
    last_day date;
    days_en text;
    days_sv text;
begin
    -- The days approved in this very statement together with this one, if any.
    -- now() is when the transaction began, which is what reviewed_at was set to.
    select min(other.date), max(other.date)
      into first_day, last_day
      from public.custody_override_requests this
      join public.custody_override_requests other
        on other.child_id = this.child_id
       and other.requested_by is not distinct from this.requested_by
       and other.created_at = this.created_at
       and other.status = 'approved'
       and other.reviewed_at = this.reviewed_at
     where this.child_id = new.child_id
       and this.date = new.date
       and this.status = 'approved'
       and this.reviewed_at = now();

    approved := first_day is not null;
    if not approved then
        first_day := new.date;
        last_day := new.date;
    end if;
    if new.date <> first_day then
        return new;
    end if;

    days_en := to_char(first_day, 'DD Mon');
    days_sv := public.swedish_day(first_day);
    if last_day > first_day then
        days_en := days_en || ' – ' || to_char(last_day, 'DD Mon');
        days_sv := days_sv || ' – ' || public.swedish_day(last_day);
    end if;

    select array_agg(user_id)
      into recipients
      from public.user_children
     where child_id = new.child_id
       and user_id <> coalesce(actor, '00000000-0000-0000-0000-000000000000'::uuid)
       -- Whoever asked gets the answer to the request instead.
       and not (approved and user_id is not distinct from new.created_by);

    select name into child_name from public.children where id = new.child_id;

    perform public.send_translated_push(
        recipients,
        'Custody change',
        format('Custody for %s changed on %s', coalesce(child_name, 'your child'), days_en),
        'Ändrad vårdnad',
        format('Vårdnaden för %s har ändrats den %s', coalesce(child_name, 'ditt barn'), days_sv),
        jsonb_build_object('target', 'child', 'childId', new.child_id)
    );

    return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Still waiting: one reminder a day per child and request
-- ---------------------------------------------------------------------------

create or replace function public.remind_pending_custody_requests()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    req record;
    recipients uuid[];
    days_en text;
    days_sv text;
begin
    for req in
        select r.child_id, r.requested_by, r.created_at,
               min(r.date) as first_day, max(r.date) as last_day,
               max(c.name) as child_name
          from public.custody_override_requests r
          join public.children c on c.id = r.child_id
         where r.status = 'pending'
         group by r.child_id, r.requested_by, r.created_at
        having max(coalesce(r.last_reminded_at, r.created_at)) <= now() - interval '24 hours'
    loop
        update public.custody_override_requests r
           set last_reminded_at = now()
         where r.child_id = req.child_id
           and r.requested_by is not distinct from req.requested_by
           and r.created_at = req.created_at
           and r.status = 'pending';
        -- Answered or withdrawn since the list was made.
        continue when not found;

        select array_agg(uc.user_id)
          into recipients
          from public.user_children uc
          left join public.notification_preferences np on np.user_id = uc.user_id
         where uc.child_id = req.child_id
           and coalesce(np.push_enabled, true)
           and uc.user_id <> coalesce(req.requested_by, '00000000-0000-0000-0000-000000000000'::uuid);

        days_en := to_char(req.first_day, 'DD Mon');
        days_sv := public.swedish_day(req.first_day);
        if req.last_day > req.first_day then
            days_en := days_en || ' – ' || to_char(req.last_day, 'DD Mon');
            days_sv := days_sv || ' – ' || public.swedish_day(req.last_day);
        end if;

        perform public.send_translated_push(
            recipients,
            'Still waiting on approval',
            format('A day-change request for %s on %s is still waiting for your approval',
                   coalesce(req.child_name, 'your child'), days_en),
            'Väntar fortfarande på godkännande',
            format('En förfrågan om ändrad dag för %s den %s väntar fortfarande på ditt godkännande',
                   coalesce(req.child_name, 'ditt barn'), days_sv),
            jsonb_build_object('target', 'calendar', 'childId', req.child_id, 'date', req.first_day)
        );
    end loop;
end;
$$;

revoke all on function public.remind_pending_custody_requests() from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';
