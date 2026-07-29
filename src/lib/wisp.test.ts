import { describe, expect, it } from 'vitest';
import type { Account, Category, Settings, Transaction } from './types';
import { buildWispContext } from './wisp';

const account = (id: string, name: string, start: number): Account => ({
	id, user_id: 'u', name, type: 'ewallet', starting_balance_centavos: start,
	is_default: false, is_archived: false, created_at: ''
});
const food: Category = { id: 'c1', user_id: 'u', name: 'Food', icon: 'restaurant', is_archived: false, created_at: '' };
const settings: Settings = {
	user_id: 'u', weekly_budget_target_centavos: 500000, default_account_id: null,
	cached_bsp_rate: null, bsp_rate_date: null, manual_rate: false, main_currency: 'PHP',
	weekly_food_floor_centavos: 150000, weekly_enjoyment_floor_centavos: 50000, created_at: ''
};
const now = new Date(2026, 6, 8, 12, 0, 0); // Wed 2026-07-08
const spend = (acc: string, amount: number): Transaction => ({
	id: Math.random().toString(), user_id: 'u', type: 'expense', amount_centavos: amount,
	account_id: acc, destination_account_id: null, category_id: 'c1', note: null,
	occurred_at: new Date(2026, 6, 7, 9, 0, 0).toISOString(), created_at: '',
	original_amount_usd_cents: null, bsp_rate_used: null
});

describe('buildWispContext', () => {
	const accounts = [account('a', 'GCash', 1000000), account('b', 'BPI', 5000000)];
	const ctx = buildWispContext(accounts, [spend('a', 120000)], [food], settings, now);

	it('reports formatted per-wallet and total balances', () => {
		expect(ctx.wallets).toEqual([
			{ name: 'GCash', balance: '₱8,800' },
			{ name: 'BPI', balance: '₱50,000' }
		]);
		expect(ctx.total_balance).toBe('₱58,800');
	});
	it('includes week and month summaries with the pace status', () => {
		expect(ctx.week.spent).toBe('₱1,200');
		expect(ctx.week.pace_status).toBe('on-track');
		expect(ctx.month.spent).toBe('₱1,200');
		expect(ctx.month.top_categories[0]).toEqual({ name: 'Food', amount: '₱1,200' });
	});
});
