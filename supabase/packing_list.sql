-- What a child takes along when changing hands: gym clothes, homework and so on.
--
-- One list per child, written once by the guardians and shown on every handover
-- in the calendar. Each phone also reminds whoever has the child the evening
-- before, so nothing is sent from here.
--
-- Who may read and change it follows from the policies on `children`: everyone
-- linked to the child reads it, and guardians change it (see base_schema.sql
-- and child_accounts.sql).
--
-- Run after base_schema.sql, in any order with the rest. Idempotent.

begin;

alter table public.children
    add column if not exists packing_list text[] not null default '{}';

alter table public.children drop constraint if exists children_packing_list_size;
alter table public.children add constraint children_packing_list_size
    check (cardinality(packing_list) <= 50
           and length(array_to_string(packing_list, '')) <= 2000);

commit;

notify pgrst, 'reload schema';
