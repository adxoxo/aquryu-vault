-- Aquryu Vault — Phase 4 planner schema
-- Apply in the Supabase SQL editor (or `supabase db push` if the CLI is linked).
-- Idempotent: safe to re-run.
--
-- These three tables hold what the user *plans*, not what they logged.
-- transactions stay the record of money that actually moved; income_sources,
-- planned_expenses, and goals are the standing facts the weekly budget is
-- computed from. Nothing here writes to a balance.
--
-- Money rules, same as Phase 1: amount_minor is an integer in the currency's
-- minor unit (centavos for PHP, cents for USD), never a float. Goals are PHP
-- only, since PHP is the base currency.

-- ---------------------------------------------------------------------------
-- income_sources — what comes in, split by how much it can be relied on.
-- reliability is the whole point of this table: 'uncertain' money never funds
-- a fixed cost, only the emergency fund and goals.
-- ---------------------------------------------------------------------------
create table if not exists public.income_sources (
	id uuid primary key default gen_random_uuid(),
	user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	name text not null,
	amount_minor bigint not null check (amount_minor > 0),
	currency text not null default 'PHP' check (currency in ('PHP', 'USD')),
	frequency text not null default 'monthly' check (frequency in ('weekly', 'monthly', 'yearly')),
	reliability text not null default 'confirmed' check (reliability in ('confirmed', 'uncertain')),
	payout_schedule text,
	notes text,
	created_at timestamptz not null default now()
);

create index if not exists income_sources_user_idx on public.income_sources (user_id, created_at);

-- ---------------------------------------------------------------------------
-- planned_expenses — standing costs. type separates a monthly commitment from
-- a single dated payment; kind decides which line of the weekly budget it
-- lands on (bills_and_subscriptions vs debt).
-- ---------------------------------------------------------------------------
create table if not exists public.planned_expenses (
	id uuid primary key default gen_random_uuid(),
	user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	name text not null,
	amount_minor bigint not null check (amount_minor > 0),
	currency text not null default 'PHP' check (currency in ('PHP', 'USD')),
	type text not null default 'recurring' check (type in ('recurring', 'one_time')),
	kind text not null default 'bill' check (kind in ('bill', 'subscription', 'debt')),
	-- recurring rows carry a frequency; one_time rows carry a due_date.
	frequency text check (frequency in ('weekly', 'monthly', 'yearly')),
	due_date date,
	months_remaining integer check (months_remaining >= 0),
	created_at timestamptz not null default now(),
	constraint planned_expenses_shape check (
		(type = 'recurring' and frequency is not null)
		or (type = 'one_time' and due_date is not null)
	)
);

create index if not exists planned_expenses_user_idx on public.planned_expenses (user_id, created_at);

-- ---------------------------------------------------------------------------
-- goals — what the leftover is being saved toward, in priority order.
-- kind = 'emergency_fund' marks the one goal that gets the emergency fund line
-- of the weekly budget; everything else is a named savings goal.
-- target_centavos null + auto_target set means the target is derived (the
-- emergency fund's default is three months of recurring cost).
-- saved_centavos is what is already set aside, kept by hand. Wallet balances
-- cannot answer this, since one wallet holds food money and goal money mixed
-- together, so the planner projects from this number and never moves money.
-- ---------------------------------------------------------------------------
create table if not exists public.goals (
	id uuid primary key default gen_random_uuid(),
	user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	name text not null,
	kind text not null default 'savings' check (kind in ('emergency_fund', 'savings')),
	target_centavos bigint check (target_centavos > 0),
	saved_centavos bigint not null default 0 check (saved_centavos >= 0),
	priority integer not null default 10,
	auto_target text check (auto_target in ('3_months_recurring')),
	created_at timestamptz not null default now(),
	constraint goals_has_a_target check (target_centavos is not null or auto_target is not null)
);

create index if not exists goals_user_idx on public.goals (user_id, priority, created_at);

-- ---------------------------------------------------------------------------
-- settings — the floors the planner refuses to allocate below. Food and
-- enjoyment always get a weekly amount; if confirmed income cannot cover the
-- bills plus these two, the planner reports a shortfall instead of a budget
-- that only works on paper.
-- ---------------------------------------------------------------------------
alter table public.settings
	add column if not exists weekly_food_floor_centavos bigint not null default 150000; -- ₱1,500
alter table public.settings
	add column if not exists weekly_enjoyment_floor_centavos bigint not null default 50000; -- ₱500

-- ---------------------------------------------------------------------------
-- Row Level Security — same rule as every other table: auth.uid() = user_id.
-- ---------------------------------------------------------------------------
alter table public.income_sources enable row level security;
alter table public.planned_expenses enable row level security;
alter table public.goals enable row level security;

do $$
declare
	t text;
begin
	foreach t in array array['income_sources', 'planned_expenses', 'goals']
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
