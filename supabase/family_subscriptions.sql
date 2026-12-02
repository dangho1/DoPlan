-- DoPlan Pro: family subscriptions and shared entitlements.
--
-- Model
-- -----
-- The payer's RevenueCat purchase is mirrored into `family_subscriptions`,
-- keyed by their Supabase user id. Pro is per *family*, not per seat: a
-- guardian is Pro when they, or anyone they share a child with, has a live
-- subscription. That is what lets the invited co-parent use expenses without
-- buying anything themselves.
--
-- Who writes the table
-- --------------------
-- 1. `supabase/functions/revenuecat-webhook/index.ts` (production, authoritative;
--    `source = 'revenuecat_webhook'`).
-- 2. `sync_family_subscription()` called by the payer's app after RevenueCat
--    confirms a purchase (`source = 'client_sync'`). This is an interim path so
--    the family works before the webhook is deployed. It trusts the client for
--    its own row only; it can never touch another user's row, and webhook/comp
--    rows are never overwritten. Once the webhook is live, treat client rows as
--    a cache and keep the function for offline/renewal refreshes.
--
-- Apply in the Supabase SQL editor after base_schema.sql. Idempotent.
-- Afterwards regenerate types: `npm run codegen`.

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------

create table if not exists public.family_subscriptions (
    user_id uuid primary key references auth.users(id) on delete cascade,
    entitlement text not null default 'pro',
    plan text not null default 'family',
    status text not null default 'inactive'
        check (status in ('active', 'trialing', 'in_grace', 'expired', 'refunded', 'inactive')),
    store text not null default 'app_store'
        check (store in ('app_store', 'play_store', 'stripe', 'promo', 'manual')),
    product_id text,
    expires_at timestamptz,
    original_transaction_id text,
    -- Where the row came from. Webhook and comp rows are authoritative.
    source text not null default 'client_sync'
        check (source in ('client_sync', 'revenuecat_webhook', 'comp')),
    updated_at timestamptz not null default now()
);

create index if not exists family_subscriptions_live_idx
    on public.family_subscriptions (status, expires_at);

alter table public.family_subscriptions enable row level security;

revoke all on public.family_subscriptions from anon;
revoke insert, update, delete on public.family_subscriptions from authenticated;
grant select on public.family_subscriptions to authenticated;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.subscription_is_live(
    p_status text,
    p_expires_at timestamptz
)
returns boolean
language sql
stable
as $$
    select p_status in ('active', 'trialing', 'in_grace')
       and (p_expires_at is null or p_expires_at > now());
$$;

revoke all on function public.subscription_is_live(text, timestamptz) from public;
grant execute on function public.subscription_is_live(text, timestamptz) to authenticated;

-- True when the caller and p_user are guardians of the same child.
create or replace function public.shares_child_with(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select auth.uid() is not null
       and (
            p_user = auth.uid()
            or exists (
                select 1
                  from public.user_children mine
                  join public.user_children peer
                    on peer.child_id = mine.child_id
                 where mine.user_id = auth.uid()
                   and peer.user_id = p_user
            )
       );
$$;

revoke all on function public.shares_child_with(uuid) from public, anon;
grant execute on function public.shares_child_with(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Read access
-- ---------------------------------------------------------------------------

-- A guardian may see their own subscription row and the rows of people they
-- co-parent with (so the app can show "Pro is shared by Alex").
drop policy if exists "Guardians can view their family subscription"
    on public.family_subscriptions;
create policy "Guardians can view their family subscription"
on public.family_subscriptions for select
to authenticated
using (public.shares_child_with(user_id));

-- No INSERT/UPDATE/DELETE policies: writes only through the functions below or
-- the service-role webhook.

-- ---------------------------------------------------------------------------
-- Family status for the current user
-- ---------------------------------------------------------------------------

create or replace function public.family_pro_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
    v_result jsonb;
begin
    if auth.uid() is null then
        return jsonb_build_object(
            'active', false, 'source', null, 'covered_by', null,
            'covered_by_name', null, 'expires_at', null, 'status', null
        );
    end if;

    -- 1. The caller's own subscription.
    select jsonb_build_object(
               'active', true,
               'source', 'self',
               'covered_by', s.user_id,
               'covered_by_name', null,
               'expires_at', s.expires_at,
               'status', s.status
           )
      into v_result
      from public.family_subscriptions s
     where s.user_id = auth.uid()
       and public.subscription_is_live(s.status, s.expires_at)
     limit 1;

    if v_result is not null then
        return v_result;
    end if;

    -- 2. A guardian who shares a child with the caller. The soonest-expiring
    --    live subscription wins so the label is stable.
    select jsonb_build_object(
               'active', true,
               'source', 'family',
               'covered_by', s.user_id,
               'covered_by_name',
                   coalesce(
                       nullif(btrim(p.display_name), ''),
                       nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
                       'your co-parent'
                   ),
               'expires_at', s.expires_at,
               'status', s.status
           )
      into v_result
      from public.user_children mine
      join public.user_children peer
        on peer.child_id = mine.child_id
       and peer.user_id <> auth.uid()
      join public.family_subscriptions s
        on s.user_id = peer.user_id
      left join public.user_profiles p
        on p.user_id = s.user_id
     where mine.user_id = auth.uid()
       and public.subscription_is_live(s.status, s.expires_at)
     order by (s.expires_at is null) asc, s.expires_at asc
     limit 1;

    if v_result is not null then
        return v_result;
    end if;

    return jsonb_build_object(
        'active', false, 'source', null, 'covered_by', null,
        'covered_by_name', null, 'expires_at', null, 'status', null
    );
end;
$$;

revoke all on function public.family_pro_status() from public, anon;
grant execute on function public.family_pro_status() to authenticated;

-- ---------------------------------------------------------------------------
-- Interim client sync
-- ---------------------------------------------------------------------------

create or replace function public.sync_family_subscription(
    p_active boolean,
    p_expires_at timestamptz default null,
    p_product_id text default null,
    p_store text default 'app_store',
    p_in_trial boolean default false
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_status text;
    v_store text;
begin
    if auth.uid() is null then
        raise exception 'not authenticated' using errcode = '42501';
    end if;

    v_status := case
        when not coalesce(p_active, false) then 'expired'
        when coalesce(p_in_trial, false) then 'trialing'
        else 'active'
    end;

    v_store := case
        when p_store in ('app_store', 'play_store', 'stripe', 'promo', 'manual')
            then p_store
        else 'app_store'
    end;

    insert into public.family_subscriptions (
        user_id, status, store, product_id, expires_at, source, updated_at
    )
    values (
        auth.uid(), v_status, v_store, p_product_id, p_expires_at, 'client_sync', now()
    )
    on conflict (user_id) do update
       set status = excluded.status,
           store = excluded.store,
           product_id = excluded.product_id,
           expires_at = excluded.expires_at,
           updated_at = now()
     where public.family_subscriptions.source = 'client_sync';
end;
$$;

revoke all on function public.sync_family_subscription(boolean, timestamptz, text, text, boolean)
    from public, anon;
grant execute on function public.sync_family_subscription(boolean, timestamptz, text, text, boolean)
    to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Verify (run manually after applying)
-- ---------------------------------------------------------------------------
-- 1. As a signed-in user in the app, open Expenses: the free banner shows and
--    "Add expense" opens the paywall.
-- 2. Buy/restore in the sandbox. `select * from family_subscriptions;` shows a
--    row with source = 'client_sync' and status = 'active'/'trialing'.
-- 3. Sign in as the co-parent of the same child. Expenses unlock without a
--    purchase; the payer's display name appears in the Pro card. (In the SQL
--    editor family_pro_status() is inactive because auth.uid() is null; query
--    family_subscriptions directly instead.)
-- 4. Expire the row manually (`update ... set expires_at = now() - interval '1 day'`)
--    and confirm both accounts fall back to free on the next launch.
--
-- Manual: the RevenueCat webhook (docs/billing.md) sets source =
-- 'revenuecat_webhook'. Comp an account without a purchase (e.g. the App Store
-- review account) with:
--   insert into public.family_subscriptions (user_id, status, source, expires_at)
--   values ('<user-id>', 'active', 'comp', now() + interval '10 years')
--   on conflict (user_id) do update
--     set status = 'active', source = 'comp', expires_at = excluded.expires_at;
