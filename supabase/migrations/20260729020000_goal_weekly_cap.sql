-- Aquryu Vault — per-goal weekly cap
-- Apply in the Supabase SQL editor (or `supabase db push` if the CLI is linked).
-- Idempotent: safe to re-run.
--
-- Lets several goals be funded in the same week without giving up strict
-- priority. Null means this goal takes the whole weekly surplus until it is
-- reached, and the goal below it waits. A number means the goal takes at most
-- that much per week and the rest flows down the priority order, so a MacBook
-- fund and a laptop fund can both move every week.
--
-- Applies to the emergency fund too, since that is a goal row.

alter table public.goals
	add column if not exists weekly_cap_centavos bigint check (weekly_cap_centavos > 0);
