-- Aquryu Vault — Phase 1 core schema
-- Apply in the Supabase SQL editor (or `supabase db push` if the CLI is linked).
-- Idempotent: safe to re-run.
--
-- Money rules: every monetary amount is integer centavos (PHP) or integer
-- cents (USD). bsp_rate_used is a conversion factor, stored as exact numeric.
-- RLS ties every row to auth.uid(); the anon key is safe only because of these
-- policies.

-- ---------------------------------------------------------------------------
-- accounts (wallets)
-- ---------------------------------------------------------------------------
create table if not exists public.accounts (
	id uuid primary key default gen_random_uuid(),
	user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	name text not null,
	type text not null check (type in ('ewallet', 'bank', 'cash')),
	starting_balance_centavos bigint not null default 0,
	is_default boolean not null default false,
	is_archived boolean not null default false,
	created_at timestamptz not null default now(),
	unique (user_id, name)
);

-- ---------------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
	id uuid primary key default gen_random_uuid(),
	user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	name text not null,
	icon text not null default 'category',
	is_archived boolean not null default false,
	created_at timestamptz not null default now(),
	unique (user_id, name) -- makes the app-side default seed idempotent
);

-- ---------------------------------------------------------------------------
-- transactions
-- ---------------------------------------------------------------------------
create table if not exists public.transactions (
	-- id is client-generated for offline entries so a retried sync upserts
	-- instead of duplicating
	id uuid primary key default gen_random_uuid(),
	user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	type text not null check (type in ('expense', 'income', 'transfer')),
	amount_centavos bigint not null check (amount_centavos > 0),
	-- source account for expense/transfer, destination for income
	account_id uuid not null references public.accounts (id) on delete restrict,
	destination_account_id uuid references public.accounts (id) on delete restrict,
	category_id uuid references public.categories (id) on delete set null,
	note text,
	occurred_at timestamptz not null default now(),
	created_at timestamptz not null default now(),
	-- USD income only: the original amount and the BSP rate captured at log
	-- time. Historical income is never recomputed with a later rate.
	original_amount_usd_cents bigint check (original_amount_usd_cents is null or original_amount_usd_cents > 0),
	bsp_rate_used numeric(12, 6) check (bsp_rate_used is null or bsp_rate_used > 0),
	constraint transfer_has_destination
		check ((type = 'transfer') = (destination_account_id is not null)),
	constraint transfer_not_to_self
		check (destination_account_id is null or destination_account_id <> account_id),
	constraint usd_fields_paired
		check ((original_amount_usd_cents is null) = (bsp_rate_used is null)),
	constraint usd_only_on_income
		check (original_amount_usd_cents is null or type = 'income')
);

create index if not exists transactions_user_occurred_idx
	on public.transactions (user_id, occurred_at desc);
create index if not exists transactions_user_account_idx
	on public.transactions (user_id, account_id);

-- ---------------------------------------------------------------------------
-- settings (one row per user)
-- ---------------------------------------------------------------------------
create table if not exists public.settings (
	user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
	weekly_budget_target_centavos bigint not null default 500000, -- ₱5,000
	default_account_id uuid references public.accounts (id) on delete set null,
	cached_bsp_rate numeric(12, 6),
	bsp_rate_date date,
	main_currency text not null default 'PHP',
	created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- documents (stub in v1 — created now so tax data can be captured from day
-- one; no UI yet)
-- ---------------------------------------------------------------------------
create table if not exists public.documents (
	id uuid primary key default gen_random_uuid(),
	user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	direction text not null check (direction in ('inbound', 'outbound')),
	type text not null check (type in ('invoice', 'receipt', 'contract')),
	file_url text,
	amount_centavos bigint,
	counterparty text,
	doc_date date,
	transaction_id uuid references public.transactions (id) on delete set null,
	created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row Level Security — the actual security layer. Every policy is
-- auth.uid() = user_id on every operation.
-- ---------------------------------------------------------------------------
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.settings enable row level security;
alter table public.documents enable row level security;

do $$
declare
	t text;
begin
	foreach t in array array['accounts', 'categories', 'transactions', 'settings', 'documents']
	loop
		execute format('drop policy if exists "own rows select" on public.%I', t);
		execute format('drop policy if exists "own rows insert" on public.%I', t);
		execute format('drop policy if exists "own rows update" on public.%I', t);
		execute format('drop policy if exists "own rows delete" on public.%I', t);
		execute format(
			'create policy "own rows select" on public.%I for select to authenticated using (auth.uid() = user_id)', t);
		execute format(
			'create policy "own rows insert" on public.%I for insert to authenticated with check (auth.uid() = user_id)', t);
		execute format(
			'create policy "own rows update" on public.%I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
		execute format(
			'create policy "own rows delete" on public.%I for delete to authenticated using (auth.uid() = user_id)', t);
	end loop;
end $$;
