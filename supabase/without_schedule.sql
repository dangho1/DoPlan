-- One parent uses the custody schedule and the other one has chosen not to.
--
-- How the children live is said for each account, so two parents can answer it
-- differently. The app then asks whoever does not see the schedule whether they
-- want to. A no is saved on their own link to the child, so that the other parent
-- can see it instead of waiting for an answer to their schedule.
--
-- Somebody who changes to "we live together" stops seeing the schedule at once.
-- The other parent, who still uses it, is asked whether that is ok: a yes hides
-- it for them too, and a no is told to whoever changed. Nothing is deleted.
--
-- Until this is run the app asks as well, but the other parent is not told.
-- After change_settings.sql, push_language.sql and child_accounts.sql. Idempotent.

begin;

alter table public.user_children
    add column if not exists without_schedule boolean not null default false,
    -- When this parent changed to "we live together" and the other one was asked.
    add column if not exists household_asked_at timestamptz,
    -- What the other one answered.
    add column if not exists household_answer text;

alter table public.user_children drop constraint if exists user_children_household_answer_check;
alter table public.user_children
    add constraint user_children_household_answer_check check (household_answer in ('yes', 'no'));

-- Links have no update policy, so this is the only way, and only for your own.
create or replace function public.set_without_schedule(p_children uuid[], p_without boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'Not authenticated';
    end if;
    update public.user_children
       set without_schedule = coalesce(p_without, false)
     where user_id = auth.uid()
       and child_id = any (p_children)
       and role = 'guardian';
end;
$$;
revoke all on function public.set_without_schedule(uuid[], boolean) from public, anon;
grant execute on function public.set_without_schedule(uuid[], boolean) to authenticated;

-- A push is never a reason to stop what it is about.
create or replace function public.push_household(
    p_to uuid[], title_en text, body_en text, title_sv text, body_sv text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    perform public.send_translated_push(
        (select array_agg(person) from unnest(p_to) person
          where not public.push_muted(person, 'custody_schedule')),
        title_en, body_en, title_sv, body_sv, jsonb_build_object('target', 'inbox'));
exception when others then
    raise warning 'push_household: %', sqlerrm;
end;
$$;
revoke all on function public.push_household(uuid[], text, text, text, text)
    from public, anon, authenticated;

-- How the children live, as the signed-in parent has just answered it. The
-- answer itself is saved with the account.
create or replace function public.set_household(p_household text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    my_name text;
    asked uuid[];
    answered uuid[];
begin
    if me is null then
        raise exception 'Not authenticated';
    end if;
    if p_household is null or p_household not in ('apart', 'together', 'alone', 'none') then
        raise exception 'Unknown household';
    end if;
    select nullif(trim(profile.display_name), '') into my_name
      from public.user_profiles profile where profile.user_id = me;

    -- The same as somebody has asked me about is a yes to them.
    if p_household = 'together' then
        with said as (
            update public.user_children theirs
               set household_answer = 'yes'
             where theirs.user_id <> me and theirs.household_asked_at is not null
               and theirs.household_answer is null
               and exists (select 1 from public.user_children mine
                            where mine.child_id = theirs.child_id and mine.user_id = me
                              and mine.role = 'guardian')
            returning theirs.user_id
        )
        select array_agg(distinct said.user_id) into answered from said;
    end if;

    update public.user_children mine
       set without_schedule = p_household in ('together', 'alone'),
           household_asked_at = null,
           household_answer = null
     where mine.user_id = me and mine.role = 'guardian';

    -- Only where there is one other parent, and they use the schedule.
    if p_household = 'together' then
        with others as (
            select mine.id, min(theirs.user_id::text)::uuid as other_id
              from public.user_children mine
              join public.user_children theirs
                on theirs.child_id = mine.child_id and theirs.user_id <> me
               and theirs.role = 'guardian'
             where mine.user_id = me and mine.role = 'guardian'
             group by mine.id
            having count(*) = 1
        ), now_asked as (
            update public.user_children mine
               set household_asked_at = now()
              from others
              join auth.users account on account.id = others.other_id
             where mine.id = others.id
               and coalesce(account.raw_user_meta_data ->> 'household', 'apart')
                   not in ('together', 'alone')
            returning others.other_id
        )
        select array_agg(distinct now_asked.other_id) into asked from now_asked;
    end if;

    if answered is not null then
        perform public.push_household(answered,
            'Custody schedule', format('%s says it is ok to stop using the custody schedule',
                                       coalesce(my_name, 'The other parent')),
            'Vårdnadsschema', format('%s godkände att ni slutar använda vårdnadsschemat',
                                     coalesce(my_name, 'Den andra föräldern')));
    end if;
    if asked is not null then
        perform public.push_household(asked,
            'Is this ok?', format('%s has changed to "We live together"',
                                  coalesce(my_name, 'The other parent')),
            'Är det ok?', format('%s har bytt till "Vi bor ihop"',
                                 coalesce(my_name, 'Den andra föräldern')));
    end if;
end;
$$;
revoke all on function public.set_household(text) from public, anon;
grant execute on function public.set_household(text) to authenticated;

-- No: I go on using the schedule. (A yes is set_household('together').)
create or replace function public.decline_household(p_children uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    my_name text;
    answered uuid[];
begin
    if me is null then
        raise exception 'Not authenticated';
    end if;
    with said as (
        update public.user_children theirs
           set household_answer = 'no'
         where theirs.child_id = any (p_children) and theirs.user_id <> me
           and theirs.household_asked_at is not null and theirs.household_answer is null
           and exists (select 1 from public.user_children mine
                        where mine.child_id = theirs.child_id and mine.user_id = me
                          and mine.role = 'guardian')
        returning theirs.user_id
    )
    select array_agg(distinct said.user_id) into answered from said;
    if answered is null then return; end if;

    select nullif(trim(profile.display_name), '') into my_name
      from public.user_profiles profile where profile.user_id = me;
    perform public.push_household(answered,
        'Custody schedule', format('%s wants to keep the custody schedule',
                                   coalesce(my_name, 'The other parent')),
        'Vårdnadsschema', format('%s vill behålla vårdnadsschemat',
                                 coalesce(my_name, 'Den andra föräldern')));
end;
$$;
revoke all on function public.decline_household(uuid[]) from public, anon;
grant execute on function public.decline_household(uuid[]) to authenticated;

-- So that the question is on the other parent's screen at once.
do $$
begin
    if not exists (select 1 from pg_publication_tables
                    where pubname = 'supabase_realtime' and schemaname = 'public'
                      and tablename = 'user_children') then
        alter publication supabase_realtime add table public.user_children;
    end if;
end;
$$;

commit;

notify pgrst, 'reload schema';
