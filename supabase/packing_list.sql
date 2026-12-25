-- What a child takes along when changing hands: gym clothes, homework and so on.
--
-- * `packing_list` goes along every time, and is written once.
-- * `packing_once` goes along one day only: {"2026-12-28": ["Skates"]}.
--
-- The guardians write both, and the calendar shows them on the handovers. Each phone also reminds whoever has the child the evening
-- before, so nothing is sent from here.
--
-- Who may read and change it follows from the policies on `children`: everyone
-- linked to the child reads it, and guardians change it (see base_schema.sql
-- and child_accounts.sql).
--
-- Run after base_schema.sql, in any order with the rest. Idempotent.

begin;

alter table public.children
    add column if not exists packing_list text[] not null default '{}',
    add column if not exists packing_once jsonb not null default '{}'::jsonb;

alter table public.children drop constraint if exists children_packing_once_size;
alter table public.children add constraint children_packing_once_size
    check (jsonb_typeof(packing_once) = 'object' and length(packing_once::text) <= 20000);

alter table public.children drop constraint if exists children_packing_list_size;
alter table public.children add constraint children_packing_list_size
    check (cardinality(packing_list) <= 50
           and length(array_to_string(packing_list, '')) <= 2000);

commit;

notify pgrst, 'reload schema';
