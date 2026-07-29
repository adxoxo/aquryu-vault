import { describe, expect, it } from 'vitest';
import type { Category, Settings, Transaction } from './types';
import { buildPeriodPayload, summaryCacheKey } from './summary';

const settings: Settings = {
	user_id: 'u',
	weekly_budget_target_centavos: 500000,
	default_account_id: null,
	cached_bsp_rate: null,
	bsp_rate_date: null,
	manual_rate: false,
	main_currency: 'PHP',
	weekly_food_floor_centavos: 150000,
	weekly_enjoyment_floor_centavos: 50000,
	created_at: ''
};
const food: Category = { id: 'c1', user_id: 'u', name: 'Food', icon: 'restaurant', is_archived: false, created_at: '' };

// Monday 2026-07-06 .. Sunday 2026-07-12; "now" = Wed 2026-07-08
const now = new Date(2026, 6, 8, 12, 0, 0);
function tx(partial: Partial<Transaction>): Transaction {
	return {
		id: Math.random().toString(),
		user_id: 'u',
		type: 'expense',
		amount_centavos: 10000,
		account_id: 'a1',
		destination_account_id: null,
		category_id: 'c1',
		note: null,
		occurred_at: new Date(2026, 6, 7, 9, 0, 0).toISOString(),
		created_at: '',
		original_amount_usd_cents: null,
		bsp_rate_used: null,
		...partial
	} as Transaction;
}

describe('buildPeriodPayload — weekly', () => {
	it('formats aggregates and the range label', () => {
		const p = buildPeriodPayload('weekly', [tx({ amount_centavos: 120000 })], [food], settings, now);
		expect(p.period).toBe('weekly');
		expect(p.spent).toBe('₱1,200');
		expect(p.target).toBe('₱5,000');
		expect(p.range_label).toBe('Jul 6–12');
		expect(p.top_categories[0]).toMatchObject({ name: 'Food', amount: '₱1,200', share_pct: 100 });
	});
	it('reports no previous-week comparison when last week was empty', () => {
		const p = buildPeriodPayload('weekly', [tx({})], [food], settings, now);
		expect(p.vs_previous.delta_pct).toBeNull();
	});
});

describe('summaryCacheKey — weekly', () => {
	it('keys by the Monday of the week', () => {
		expect(summaryCacheKey('weekly', now)).toBe('vault.summary.weekly.2026-07-06');
	});
});

describe('buildPeriodPayload (monthly)', () => {
	// now = Wed 2026-07-08; uses the same `settings`, `food`, `tx` helpers as the
	// existing weekly tests in this file.
	const nowMonthly = new Date(2026, 6, 8, 12, 0, 0);
	it('labels the month and omits weekly-only budget fields', () => {
		const p = buildPeriodPayload('monthly', [tx({ amount_centavos: 300000 })], [food], settings, nowMonthly);
		expect(p.period).toBe('monthly');
		expect(p.range_label).toBe('July 2026');
		expect(p.target).toBeNull();
		expect(p.pace_status).toBeNull();
		expect(p.hot_categories).toEqual([]);
		expect(p.forecast?.spent).toMatch(/^₱/); // a formatted projection is present
		expect(p.spent).toBe('₱3,000');
	});
});

describe('summaryCacheKey', () => {
	const d = new Date(2026, 6, 8, 12, 0, 0);
	it('keys per period', () => {
		expect(summaryCacheKey('weekly', d)).toBe('vault.summary.weekly.2026-07-06');
		expect(summaryCacheKey('monthly', d)).toBe('vault.summary.monthly.2026-07');
		expect(summaryCacheKey('yearly', d)).toBe('vault.summary.yearly.2026');
	});
});
