-- Nobody can say yes to a custody day or schedule from a parent who has left the
-- child. It was still waiting for an answer, and a yes brought the parent back
-- into the schedule and sent them a push about a child they no longer have.
--
-- What they had asked is closed ('lapsed') when they leave, as it already is when
-- an account is deleted: it can be seen, but not answered. So is what the last
-- parent left had asked, since there is nobody to answer it. ("Can you have the
-- children?" in a chat already checks this in answer_care_request().)
--
-- After family_safety.sql, which adds 'lapsed' and other_guardian(). Idempotent.

begin;

create or replace function public.lapse_custody_requests()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    update public.custody_override_requests request
       set status = 'lapsed'
     where request.child_id = old.child_id and request.status = 'pending'
       and (public.other_guardian(old.child_id, request.requested_by) is null
            or not exists (select 1 from public.user_children link
                            where link.child_id = old.child_id
                              and link.user_id = request.requested_by));
    update public.custody_schedule_change_requests request
       set status = 'lapsed'
     where request.child_id = old.child_id and request.status = 'pending'
       and (public.other_guardian(old.child_id, request.requested_by) is null
            or not exists (select 1 from public.user_children link
                            where link.child_id = old.child_id
                              and link.user_id = request.requested_by));
    return null;
end;
$$;
revoke all on function public.lapse_custody_requests() from public, anon, authenticated;

drop trigger if exists lapse_custody_requests on public.user_children;
create trigger lapse_custody_requests
after delete on public.user_children
for each row execute function public.lapse_custody_requests();

-- From those who had left before this file.
update public.custody_override_requests request
   set status = 'lapsed'
 where request.status = 'pending'
   and not exists (select 1 from public.user_children link
                    where link.child_id = request.child_id
                      and link.user_id = request.requested_by);
update public.custody_schedule_change_requests request
   set status = 'lapsed'
 where request.status = 'pending'
   and not exists (select 1 from public.user_children link
                    where link.child_id = request.child_id
                      and link.user_id = request.requested_by);

commit;

notify pgrst, 'reload schema';
