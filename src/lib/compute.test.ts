import { describe, expect, it } from 'vitest';
import {
	accountBalance,
	categoryAlerts,
	forecast,
	pace,
	periodSummary,
	spendBuckets,
	spendByCategory,
	totalBalance
} from './compute';
import { periodRange } from './dates';
import type { Account, Category, Transaction } from './types';

// Fixed clock: Thursday 2026-07-09 12:00 local. Week = Mon Jul 6 → Mon Jul 13.
const NOW = new Date(2026, 6, 9, 12, 0, 0);

function account(overrides: Partial<Account> = {}): Account {
	return {
		id: 'acc-1',
		user_id: 'u',
		name: 'GCash',
		type: 'ewallet',
		starting_balance_centavos: 1000000, // ₱10,000
		is_default: true,
		is_archived: false,
		created_at: '2026-01-01T00:00:00+08:00',
		...overrides
	};
}

function txn(overrides: Partial<Transaction> = {}): Transaction {
	return {
		id: crypto.randomUUID(),
		user_id: 'u',
		type: 'expense',
		amount_centavos: 45000, // ₱450
		account_id: 'acc-1',
		destination_account_id: null,
		category_id: 'cat-food',
		note: null,
		occurred_at: new Date(2026, 6, 9, 10, 0).toISOString(),
		created_at: new Date(2026, 6, 9, 10, 0).toISOString(),
		original_amount_usd_cents: null,
		bsp_rate_used: null,
		...overrides
	};
}

const FOOD: Category = {
	id: 'cat-food',
	user_id: 'u',
	name: 'Food',
	icon: 'restaurant',
	is_archived: false,
	created_at: '2026-01-01T00:00:00+08:00'
};

describe('accountBalance', () => {
	it('is starting balance with no transactions', () => {
		expect(accountBalance(account(), [])).toBe(1000000);
	});
	it('subtracts expenses and adds income', () => {
		const txns = [
			txn({ amount_centavos: 45000 }),
			txn({ type: 'income', amount_centavos: 1500000, category_id: null })
		];
		expect(accountBalance(account(), txns)).toBe(1000000 - 45000 + 1500000);
	});
	it('moves money between accounts on transfer without changing the total', () => {
		const a = account({ id: 'acc-1' });
		const b = account({ id: 'acc-2', name: 'BPI', is_default: false });
		const txns = [
			txn({
				type: 'transfer',
				amount_centavos: 200000,
				account_id: 'acc-1',
				destination_account_id: 'acc-2',
				category_id: null
			})
		];
		expect(accountBalance(a, txns)).toBe(800000);
		expect(accountBalance(b, txns)).toBe(1200000);
		expect(totalBalance([a, b], txns)).toBe(2000000);
	});
	it('excludes archived accounts from the total', () => {
		const a = account();
		const gone = account({ id: 'acc-2', name: 'Old', is_archived: true });
		expect(totalBalance([a, gone], [])).toBe(1000000);
	});
});

describe('periodSummary', () => {
	const range = periodRange('weekly', NOW);
	it('sums spend and income, ignores transfers', () => {
		const txns = [
			txn({ amount_centavos: 45000 }),
			txn({ type: 'income', amount_centavos: 450000, category_id: null }),
			txn({
				type: 'transfer',
				amount_centavos: 999900,
				destination_account_id: 'acc-2',
				category_id: null
			})
		];
		const s = periodSummary(txns, range);
		expect(s.spent_centavos).toBe(45000);
		expect(s.income_centavos).toBe(450000);
		expect(s.net_centavos).toBe(405000);
	});
	it('excludes transactions outside the range', () => {
		const lastMonth = txn({ occurred_at: new Date(2026, 5, 9).toISOString() });
		expect(periodSummary([lastMonth], range).spent_centavos).toBe(0);
	});
});

describe('spendByCategory', () => {
	it('ranks categories with shares', () => {
		const range = periodRange('weekly', NOW);
		const txns = [
			txn({ amount_centavos: 120000 }),
			txn({ amount_centavos: 40000, category_id: null })
		];
		const rows = spendByCategory(txns, [FOOD], range);
		expect(rows[0].category?.name).toBe('Food');
		expect(rows[0].spent_centavos).toBe(120000);
		expect(rows[0].share).toBeCloseTo(0.75);
		expect(rows[1].category).toBeNull();
	});
});

describe('spendBuckets', () => {
	it('buckets the week by day, Monday first', () => {
		const txns = [
			txn({ occurred_at: new Date(2026, 6, 6, 9, 0).toISOString(), amount_centavos: 10000 }),
			txn({ occurred_at: new Date(2026, 6, 9, 9, 0).toISOString(), amount_centavos: 20000 })
		];
		const buckets = spendBuckets(txns, 'weekly', NOW);
		expect(buckets).toHaveLength(7);
		expect(buckets[0].spent_centavos).toBe(10000); // Monday
		expect(buckets[3].spent_centavos).toBe(20000); // Thursday
	});
	it('buckets the year by month', () => {
		const txns = [txn({ occurred_at: new Date(2026, 0, 15).toISOString() })];
		const buckets = spendBuckets(txns, 'yearly', NOW);
		expect(buckets).toHaveLength(12);
		expect(buckets[0].spent_centavos).toBe(45000);
		expect(buckets[0].label).toBe('J');
	});
});

describe('pace', () => {
	const target = 500000; // ₱5,000
	it('is on track when projection lands under target', () => {
		// ₱1,000 by Thursday noon (half the week) → projects ₱2,000
		const p = pace([txn({ amount_centavos: 100000 })], target, NOW);
		expect(p.status).toBe('on-track');
		expect(p.progress).toBeCloseTo(0.2);
	});
	it('trends over when the pace projects past the target', () => {
		// ₱3,000 by Thursday noon → projects ₱6,000 > ₱5,000
		const p = pace([txn({ amount_centavos: 300000 })], target, NOW);
		expect(p.status).toBe('trending-over');
		expect(p.projected_centavos).toBe(600000);
	});
	it('is over once spend exceeds the target', () => {
		const p = pace([txn({ amount_centavos: 600000 })], target, NOW);
		expect(p.status).toBe('over');
		expect(p.progress).toBe(1);
	});
	it('suppresses the projection on Monday', () => {
		// Monday 6am: one ₱200 coffee projects wildly but must stay green
		const monday = new Date(2026, 6, 6, 6, 0);
		const p = pace(
			[txn({ amount_centavos: 20000, occurred_at: monday.toISOString() })],
			target,
			monday
		);
		expect(p.status).toBe('on-track');
	});
});

describe('categoryAlerts', () => {
	it('flags a category running hotter than its four-week usual', () => {
		const past = [1, 2, 3, 4].map((weeks) =>
			txn({
				amount_centavos: 50000,
				occurred_at: new Date(2026, 6, 9 - 7 * weeks).toISOString()
			})
		);
		const hot = txn({ amount_centavos: 120000 });
		const alerts = categoryAlerts([...past, hot], [FOOD], NOW);
		expect(alerts).toHaveLength(1);
		expect(alerts[0].usual_centavos).toBe(50000);
	});
	it('stays quiet under the ₱500 floor', () => {
		const alerts = categoryAlerts([txn({ amount_centavos: 40000 })], [FOOD], NOW);
		expect(alerts).toHaveLength(0);
	});
});

describe('forecast', () => {
	// Week starts Mon 2026-07-06 00:00; Thu 2026-07-09 12:00 is exactly half the
	// 7-day week elapsed, so the run-rate projection is 2× the amount so far.
	const now = new Date(2026, 6, 9, 12, 0, 0);
	function expense(amount: number): Transaction {
		return {
			id: 'e', user_id: 'u', type: 'expense', amount_centavos: amount,
			account_id: 'a', destination_account_id: null, category_id: null, note: null,
			occurred_at: new Date(2026, 6, 7, 9, 0, 0).toISOString(), created_at: '',
			original_amount_usd_cents: null, bsp_rate_used: null
		};
	}
	function income(amount: number): Transaction {
		return { ...expense(amount), id: 'i', type: 'income' };
	}

	it('projects to end of the week at the current run-rate', () => {
		const f = forecast([expense(100000), income(200000)], 'weekly', now);
		expect(f.projected_spent_centavos).toBe(200000);
		expect(f.projected_income_centavos).toBe(400000);
		expect(f.projected_net_centavos).toBe(200000);
	});
	it('returns zeros when there is no activity', () => {
		expect(forecast([], 'monthly', now)).toEqual({
			projected_income_centavos: 0,
			projected_spent_centavos: 0,
			projected_net_centavos: 0
		});
	});
});
