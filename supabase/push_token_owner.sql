-- A phone gets pushes only for whoever signed in on it last.
--
-- The app removes the phone's token when somebody signs out. When that fails,
-- the row stays, and the next person to sign in on the same phone would also
-- get the first one's messages. The database now takes the token over instead:
-- the app saves it at every start, which removes it from everybody else.
--
-- Run after supabase/push_notifications.sql.

begin;

create or replace function public.take_over_push_token()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    -- Row level security hides the other accounts' rows from the app itself.
    delete from public.push_tokens
     where token = new.token
       and user_id <> new.user_id;
    return null;
end;
$$;

revoke all on function public.take_over_push_token() from public, anon, authenticated;

drop trigger if exists push_token_taken_over on public.push_tokens;
create trigger push_token_taken_over
after insert or update on public.push_tokens
for each row execute function public.take_over_push_token();

commit;

notify pgrst, 'reload schema';
