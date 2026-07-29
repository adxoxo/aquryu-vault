-- Aquryu Vault — temporary manual USD→PHP rate override
-- Apply in the Supabase SQL editor (or `supabase db push` if the CLI is linked).
-- Idempotent: safe to re-run.
--
-- Why: until the Fexant feed is trusted, the rate has to be typeable by hand.
-- When manual_rate is true, /api/rate never calls Fexant and returns
-- cached_bsp_rate untouched, so a hand-entered rate is not silently replaced by
-- the next day's fetch. The rate keeps its exact numeric(12,6) type, so the
-- integer conversion math in src/lib/money.ts is unchanged, and every
-- transaction still stores the rate it was logged at in bsp_rate_used.
--
-- To retire the override later, in this order. Dropping the column first would
-- break the route's select, whose error is discarded, leaving `settings` null and
-- sending every request to Fexant instead of once per Manila day:
--   1. remove the rate-source toggle and the rate input from SettingsSheet.svelte
--   2. remove the manual/BSP label branch from LogSheet.svelte
--   3. remove `manual_rate` from the select and the branch in api/rate/+server.ts
--   4. remove `manual_rate` from the Settings type in src/lib/types.ts
--   5. alter table public.settings drop column manual_rate;

alter table public.settings
	add column if not exists manual_rate boolean not null default false;
