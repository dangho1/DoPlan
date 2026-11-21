-- DOP-108: street address for child contacts (and the phone-book import that
-- populates it). Nullable, so no backfill is needed.
--
-- Run after supabase/contacts_schema.sql. Idempotent.

alter table public.contacts
    add column if not exists address text;

notify pgrst, 'reload schema';
