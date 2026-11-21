-- DOP-106: friend requests in the messages list update in realtime.
--
-- `messages`, `conversations` and `conversation_participants` were already in
-- the `supabase_realtime` publication. The Messages screen also listens to
-- `friendships` (a new request, acceptance or removal), which was missing, so
-- that list only updated on the next refetch.
--
-- Idempotent: safe to re-run.

do $$
begin
    if not exists (
        select 1
          from pg_publication_tables
         where pubname = 'supabase_realtime'
           and schemaname = 'public'
           and tablename = 'friendships'
    ) then
        alter publication supabase_realtime add table public.friendships;
    end if;
end;
$$;

notify pgrst, 'reload schema';
