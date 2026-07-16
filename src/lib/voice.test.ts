import { describe, expect, it } from 'vitest';
import type { Account, Category } from './types';
import {
	amountToInput,
	buildVoiceDraft,
	parseModelJson,
	resolveAccountId,
	resolveCategory
} from './voice';

const acct = (name: string): Account => ({
	id: `id-${name}`,
	user_id: 'u',
	name,
	type: 'ewallet',
	starting_balance_centavos: 0,
	is_default: false,
	is_archived: false,
	created_at: ''
});
const cat = (name: string): Category => ({
	id: `cat-${name}`,
	user_id: 'u',
	name,
	icon: 'category',
	is_archived: false,
	created_at: ''
});

const ACCOUNTS = [acct('GCash'), acct('GoTyme'), acct('BPI')];
const CATEGORIES = [cat('Food'), cat('Coffee'), cat('Transport')];

describe('parseModelJson', () => {
	it('reads a well-formed object', () => {
		const p = parseModelJson(
			'{"type":"expense","amount":250,"currency":"PHP","account_from":"GCash","account_to":null,"category":"Coffee","note":"latte"}'
		);
		expect(p.type).toBe('expense');
		expect(p.amount).toBe(250);
		expect(p.category).toBe('Coffee');
		expect(p.note).toBe('latte');
	});
	it('defaults currency to PHP and coerces missing fields to null', () => {
		const p = parseModelJson('{"type":"income","amount":500}');
		expect(p.currency).toBe('PHP');
		expect(p.account_from).toBeNull();
		expect(p.category).toBeNull();
	});
	it('keeps USD only when explicitly USD', () => {
		expect(parseModelJson('{"type":"income","amount":500,"currency":"USD"}').currency).toBe('USD');
	});
	it('throws on invalid JSON or a bad type', () => {
		expect(() => parseModelJson('not json')).toThrow();
		expect(() => parseModelJson('{"type":"foo","amount":1}')).toThrow();
	});
});

describe('resolveAccountId', () => {
	it('matches case-insensitively', () => {
		expect(resolveAccountId('gcash', ACCOUNTS)).toBe('id-GCash');
	});
	it('matches on contains (spoken names)', () => {
		expect(resolveAccountId('go tyme', ACCOUNTS)).toBe('id-GoTyme');
	});
	it('returns null for no match or null input', () => {
		expect(resolveAccountId('Maya', ACCOUNTS)).toBeNull();
		expect(resolveAccountId(null, ACCOUNTS)).toBeNull();
	});
	it('degrades a name fragment to null, never a wrong wallet', () => {
		expect(resolveAccountId('cash', ACCOUNTS)).toBeNull();
		expect(resolveAccountId('go', ACCOUNTS)).toBeNull();
		expect(resolveAccountId('   ', ACCOUNTS)).toBeNull();
	});
	it('resolves when the phrase contains a full wallet name', () => {
		expect(resolveAccountId('my gcash', ACCOUNTS)).toBe('id-GCash');
	});
});

describe('resolveCategory', () => {
	it('resolves to the category object or null', () => {
		expect(resolveCategory('coffee', CATEGORIES)?.id).toBe('cat-Coffee');
		expect(resolveCategory('rent', CATEGORIES)).toBeNull();
	});
	it('degrades a fragment to null but resolves a full name inside a phrase', () => {
		expect(resolveCategory('foo', CATEGORIES)).toBeNull();
		expect(resolveCategory('my food expense', CATEGORIES)?.id).toBe('cat-Food');
	});
});

describe('amountToInput', () => {
	it('formats to a keypad-valid string', () => {
		expect(amountToInput(250)).toBe('250');
		expect(amountToInput(12.5)).toBe('12.5');
		expect(amountToInput(12.05)).toBe('12.05');
	});
	it('rounds to 2 decimals and rejects junk', () => {
		expect(amountToInput(12.129)).toBe('12.13');
		expect(amountToInput(null)).toBe('');
		expect(amountToInput(0)).toBe('');
		expect(amountToInput(-5)).toBe('');
	});
	it('checks the bounds after rounding, not before', () => {
		expect(amountToInput(0.001)).toBe('');
		expect(amountToInput(999999999.999)).toBe('');
	});
});

describe('buildVoiceDraft', () => {
	it('builds a complete expense draft', () => {
		const d = buildVoiceDraft(
			{ type: 'expense', amount: 250, currency: 'PHP', account_from: 'gcash', account_to: null, category: 'coffee', note: null },
			ACCOUNTS,
			CATEGORIES,
			false
		);
		expect(d).toMatchObject({ type: 'expense', input: '250', fromId: 'id-GCash', toId: null, complete: true });
		expect(d.category?.id).toBe('cat-Coffee');
	});
	it('is incomplete when the wallet cannot be resolved', () => {
		const d = buildVoiceDraft(
			{ type: 'expense', amount: 250, currency: 'PHP', account_from: 'maya', account_to: null, category: null, note: null },
			ACCOUNTS,
			CATEGORIES,
			false
		);
		expect(d.fromId).toBeNull();
		expect(d.complete).toBe(false);
	});
	it('needs a destination for a transfer', () => {
		const d = buildVoiceDraft(
			{ type: 'transfer', amount: 1000, currency: 'PHP', account_from: 'gcash', account_to: 'bpi', category: null, note: null },
			ACCOUNTS,
			CATEGORIES,
			false
		);
		expect(d).toMatchObject({ toId: 'id-BPI', complete: true });
	});
	it('USD income is incomplete without a cached rate', () => {
		const p = { type: 'income' as const, amount: 500, currency: 'USD' as const, account_from: 'bpi', account_to: null, category: null, note: null };
		expect(buildVoiceDraft(p, ACCOUNTS, CATEGORIES, false).complete).toBe(false);
		expect(buildVoiceDraft(p, ACCOUNTS, CATEGORIES, true).complete).toBe(true);
	});
});
