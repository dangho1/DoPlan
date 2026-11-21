-- DOP-101: identify the expense payer by user, not by display name.
--
-- Balances used to compare `expenses.payer` with the guardian's display name.
-- Renaming a parent (or a typo) silently moved money between people. This adds
-- `payer_user_id`, backfills what can be matched confidently by name, and keeps
-- `payer` as the display fallback for legacy rows and non-app payers.
--
-- Run after supabase/base_schema.sql. Idempotent.

alter table public.expenses
    add column if not exists payer_user_id uuid
    references auth.users(id) on delete set null;

create index if not exists expenses_payer_user_id_idx
    on public.expenses (payer_user_id);

-- Backfill only exact display-name matches inside the same child's guardians.
with guardians as (
    select
        link.child_id,
        profile.user_id,
        lower(trim(coalesce(
            nullif(profile.display_name, ''),
            profile.first_name || ' ' || profile.last_name
        ))) as name_key
      from public.user_children link
      join public.user_profiles profile on profile.user_id = link.user_id
)
update public.expenses expense
   set payer_user_id = guardian.user_id
  from guardians guardian
 where expense.payer_user_id is null
   and guardian.child_id = expense.child_id
   and guardian.name_key = lower(trim(expense.payer));

notify pgrst, 'reload schema';

-- Verification:
--   select payer, payer_user_id, count(*)
--     from public.expenses
--    group by 1, 2
--    order by 3 desc;
--
-- Rows that stay null were paid by someone outside the guardian list; the
-- screen still shows the stored name and excludes them from the split.
