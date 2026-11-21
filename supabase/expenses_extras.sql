-- DOP-97: expense categories, receipts, recurring expenses and settle-up history.
--
-- * `category` groups spending (the app ships a fixed list; unknown values fall
--   back to "Other").
-- * `receipt_url` points at a private Storage object in the `receipts` bucket,
--   readable only by guardians of that child.
-- * `recurring_expenses` holds a template; the app materialises the current
--   month's row once per template/period, so the history stays editable.
-- * `expense_settlements` records an actual payment between guardians, so
--   "who owes whom" can show history instead of only a live balance.
--
-- Run after supabase/expenses_payer_user_id.sql. Idempotent.

alter table public.expenses
    add column if not exists category text not null default 'other';
alter table public.expenses
    add column if not exists receipt_url text;

create index if not exists expenses_category_idx on public.expenses (category);

-- ---------------------------------------------------------------------------
-- Recurring expense templates
-- ---------------------------------------------------------------------------

create table if not exists public.recurring_expenses (
    id uuid primary key default gen_random_uuid(),
    child_id uuid not null references public.children(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    description text not null,
    amount numeric not null check (amount > 0),
    category text not null default 'other',
    payer text not null,
    payer_user_id uuid references auth.users(id) on delete set null,
    day_of_month integer not null default 1 check (day_of_month between 1 and 28),
    start_date date not null default current_date,
    is_active boolean not null default true,
    created_at timestamptz not null default now()
);

alter table public.expenses
    add column if not exists recurring_expense_id uuid
    references public.recurring_expenses(id) on delete set null;
alter table public.expenses
    add column if not exists recurring_period date;

create unique index if not exists expenses_recurring_period_idx
    on public.expenses (recurring_expense_id, recurring_period)
    where recurring_expense_id is not null;

alter table public.recurring_expenses enable row level security;
revoke all on public.recurring_expenses from anon;
grant select, insert, update, delete on public.recurring_expenses to authenticated;

drop policy if exists "Guardians manage recurring expenses" on public.recurring_expenses;
create policy "Guardians manage recurring expenses"
on public.recurring_expenses for all
to authenticated
using (
    exists (
        select 1 from public.user_children link
         where link.child_id = recurring_expenses.child_id
           and link.user_id = auth.uid()
    )
)
with check (
    user_id = auth.uid()
    and exists (
        select 1 from public.user_children link
         where link.child_id = recurring_expenses.child_id
           and link.user_id = auth.uid()
    )
);

-- ---------------------------------------------------------------------------
-- Settle-up history
-- ---------------------------------------------------------------------------

create table if not exists public.expense_settlements (
    id uuid primary key default gen_random_uuid(),
    child_id uuid not null references public.children(id) on delete cascade,
    created_by uuid not null references auth.users(id) on delete cascade,
    from_user_id uuid not null references auth.users(id) on delete cascade,
    to_user_id uuid not null references auth.users(id) on delete cascade,
    amount numeric not null check (amount > 0),
    date date not null default current_date,
    note text,
    created_at timestamptz not null default now()
);

create index if not exists expense_settlements_child_idx
    on public.expense_settlements (child_id, date desc);

alter table public.expense_settlements enable row level security;
revoke all on public.expense_settlements from anon;
grant select, insert, delete on public.expense_settlements to authenticated;

drop policy if exists "Guardians view settlements" on public.expense_settlements;
create policy "Guardians view settlements"
on public.expense_settlements for select
to authenticated
using (
    exists (
        select 1 from public.user_children link
         where link.child_id = expense_settlements.child_id
           and link.user_id = auth.uid()
    )
);

drop policy if exists "Guardians record settlements" on public.expense_settlements;
create policy "Guardians record settlements"
on public.expense_settlements for insert
to authenticated
with check (
    created_by = auth.uid()
    and exists (
        select 1 from public.user_children link
         where link.child_id = expense_settlements.child_id
           and link.user_id = auth.uid()
    )
);

drop policy if exists "Creators delete settlements" on public.expense_settlements;
create policy "Creators delete settlements"
on public.expense_settlements for delete
to authenticated
using (created_by = auth.uid());

-- ---------------------------------------------------------------------------
-- Private receipts bucket
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

drop policy if exists "Guardians read receipts" on storage.objects;
create policy "Guardians read receipts"
on storage.objects for select
to authenticated
using (
    bucket_id = 'receipts'
    and exists (
        select 1 from public.user_children link
         where link.user_id = auth.uid()
           and link.child_id::text = (storage.foldername(name))[1]
    )
);

drop policy if exists "Guardians upload receipts" on storage.objects;
create policy "Guardians upload receipts"
on storage.objects for insert
to authenticated
with check (
    bucket_id = 'receipts'
    and exists (
        select 1 from public.user_children link
         where link.user_id = auth.uid()
           and link.child_id::text = (storage.foldername(name))[1]
    )
);

drop policy if exists "Guardians update receipts" on storage.objects;
create policy "Guardians update receipts"
on storage.objects for update
to authenticated
using (
    bucket_id = 'receipts'
    and exists (
        select 1 from public.user_children link
         where link.user_id = auth.uid()
           and link.child_id::text = (storage.foldername(name))[1]
    )
);

drop policy if exists "Guardians delete receipts" on storage.objects;
create policy "Guardians delete receipts"
on storage.objects for delete
to authenticated
using (
    bucket_id = 'receipts'
    and exists (
        select 1 from public.user_children link
         where link.user_id = auth.uid()
           and link.child_id::text = (storage.foldername(name))[1]
    )
);

notify pgrst, 'reload schema';
