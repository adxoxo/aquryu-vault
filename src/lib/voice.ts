/**
 * Pure helpers for voice logging: validate the model's JSON, resolve spoken
 * account/category NAMES to real ids (the model never emits ids), and shape a
 * draft for LogSheet. All pure so the name→id seam is unit-tested.
 */
import type { Account, Category, TransactionType } from './types';

export interface ParsedVoice {
	type: TransactionType;
	amount: number | null;
	currency: 'PHP' | 'USD';
	account_from: string | null;
	account_to: string | null;
	category: string | null;
	note: string | null;
}

export interface VoiceDraft {
	type: TransactionType;
	input: string; // keypad string, e.g. "250" or "12.50"
	currency: 'PHP' | 'USD';
	fromId: string | null;
	toId: string | null;
	category: Category | null;
	note: string | null;
	complete: boolean; // ready for a one-line confirm (else open full sheet)
}

const TYPES: TransactionType[] = ['expense', 'income', 'transfer'];

/** Parse + structurally validate the model's JSON. Names pass through as-is;
 * resolution to ids happens later so there is one place that maps names. */
export function parseModelJson(text: string): ParsedVoice {
	const raw = JSON.parse(text) as Record<string, unknown>;
	const type = raw.type as TransactionType;
	if (!TYPES.includes(type)) throw new Error(`bad type: ${String(raw.type)}`);
	const amount = typeof raw.amount === 'number' && Number.isFinite(raw.amount) ? raw.amount : null;
	const str = (v: unknown): string | null =>
		typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
	return {
		type,
		amount,
		currency: raw.currency === 'USD' ? 'USD' : 'PHP',
		account_from: str(raw.account_from),
		account_to: str(raw.account_to),
		category: str(raw.category),
		note: str(raw.note)
	};
}

function norm(s: string): string {
	return s.toLowerCase().replace(/\s+/g, '');
}

export function resolveAccountId(name: string | null, accounts: Account[]): string | null {
	if (!name) return null;
	const q = norm(name);
	if (q === '') return null;
	const exact = accounts.find((a) => norm(a.name) === q);
	if (exact) return exact.id;
	// Only when the spoken phrase contains a whole account name ("my gcash" -> GCash);
	// a mere fragment ("cash", "go", "pi") must NOT resolve — it degrades to null.
	const contained = accounts.find((a) => q.includes(norm(a.name)));
	return contained?.id ?? null;
}

export function resolveCategory(name: string | null, categories: Category[]): Category | null {
	if (!name) return null;
	const q = norm(name);
	if (q === '') return null;
	return (
		categories.find((c) => norm(c.name) === q) ??
		categories.find((c) => q.includes(norm(c.name))) ??
		null
	);
}

export function amountToInput(amount: number | null): string {
	if (amount == null || !Number.isFinite(amount) || amount <= 0) return '';
	const rounded = Math.round(amount * 100) / 100;
	if (rounded <= 0 || rounded >= 1_000_000_000) return '';
	return String(rounded);
}

export function buildVoiceDraft(
	parsed: ParsedVoice,
	accounts: Account[],
	categories: Category[],
	hasRate: boolean
): VoiceDraft {
	const fromId = resolveAccountId(parsed.account_from, accounts);
	const toId = parsed.type === 'transfer' ? resolveAccountId(parsed.account_to, accounts) : null;
	const category = parsed.type === 'expense' ? resolveCategory(parsed.category, categories) : null;
	const currency = parsed.type === 'income' && parsed.currency === 'USD' ? 'USD' : 'PHP';
	const input = amountToInput(parsed.amount);
	const complete =
		input !== '' &&
		fromId != null &&
		(parsed.type !== 'transfer' || (toId != null && toId !== fromId)) &&
		(currency !== 'USD' || hasRate);
	return { type: parsed.type, input, currency, fromId, toId, category, note: parsed.note, complete };
}
