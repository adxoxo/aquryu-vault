/**
 * Derived numbers: balances, period summaries, chart buckets, pace status.
 * Pure functions over accounts + transactions so every rule here is unit
 * testable. Transfers never touch income or spend totals.
 */
import type { Account, Category, Transaction } from './types';
import {
	dayKeys,
	elapsedFraction,
	inRange,
	localDayKey,
	localMonthKey,
	monthKeys,
	type Period,
	periodRange,
	previousRange,
	type Range
} from './dates';

/** starting balance + net of every transaction touching the account. */
export function accountBalance(account: Account, transactions: Transaction[]): number {
	let balance = account.starting_balance_centavos;
	for (const t of transactions) {
		if (t.type === 'expense' && t.account_id === account.id) balance -= t.amount_centavos;
		if (t.type === 'income' && t.account_id === account.id) balance += t.amount_centavos;
		if (t.type === 'transfer') {
			if (t.account_id === account.id) balance -= t.amount_centavos;
			if (t.destination_account_id === account.id) balance += t.amount_centavos;
		}
	}
	return balance;
}

export function totalBalance(accounts: Account[], transactions: Transaction[]): number {
	return accounts
		.filter((a) => !a.is_archived)
		.reduce((sum, a) => sum + accountBalance(a, transactions), 0);
}

export interface PeriodSummary {
	spent_centavos: number;
	income_centavos: number;
	net_centavos: number;
}

export function periodSummary(transactions: Transaction[], range: Range): PeriodSummary {
	let spent = 0;
	let income = 0;
	for (const t of transactions) {
		if (!inRange(t.occurred_at, range)) continue;
		if (t.type === 'expense') spent += t.amount_centavos;
		if (t.type === 'income') income += t.amount_centavos;
	}
	return { spent_centavos: spent, income_centavos: income, net_centavos: income - spent };
}

export interface CategorySpend {
	category: Category | null; // null = uncategorized
	spent_centavos: number;
	share: number; // 0..1 of period spend
}

export function spendByCategory(
	transactions: Transaction[],
	categories: Category[],
	range: Range
): CategorySpend[] {
	const byId = new Map<string, number>();
	let total = 0;
	for (const t of transactions) {
		if (t.type !== 'expense' || !inRange(t.occurred_at, range)) continue;
		const key = t.category_id ?? '';
		byId.set(key, (byId.get(key) ?? 0) + t.amount_centavos);
		total += t.amount_centavos;
	}
	const lookup = new Map(categories.map((c) => [c.id, c]));
	return [...byId.entries()]
		.map(([id, spent]) => ({
			category: lookup.get(id) ?? null,
			spent_centavos: spent,
			share: total > 0 ? spent / total : 0
		}))
		.sort((a, b) => b.spent_centavos - a.spent_centavos);
}

export interface ChartBucket {
	key: string;
	label: string;
	spent_centavos: number;
}

/** Spend per day (weekly view) or per month (monthly/yearly views). */
export function spendBuckets(
	transactions: Transaction[],
	period: Period,
	now: Date
): ChartBucket[] {
	const range = periodRange(period, now);
	const byDay = period === 'weekly';
	const keys = byDay ? dayKeys(range) : monthKeys(range);
	const sums = new Map<string, number>(keys.map((k) => [k, 0]));
	for (const t of transactions) {
		if (t.type !== 'expense' || !inRange(t.occurred_at, range)) continue;
		const d = new Date(t.occurred_at);
		const key = byDay ? localDayKey(d) : localMonthKey(d);
		if (sums.has(key)) sums.set(key, (sums.get(key) ?? 0) + t.amount_centavos);
	}
	const dayLetters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
	const monthLetters = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
	return keys.map((key, i) => ({
		key,
		label: byDay ? dayLetters[i] : monthLetters[Number(key.slice(5)) - 1],
		spent_centavos: sums.get(key) ?? 0
	}));
}

export type PaceStatus = 'on-track' | 'trending-over' | 'over';

export interface Pace {
	status: PaceStatus;
	spent_centavos: number;
	target_centavos: number;
	projected_centavos: number;
	/** 0..1 for the progress bar (spent vs target, capped at 1). */
	progress: number;
}

/**
 * Red once spent exceeds the target; amber when the linear projection of the
 * current pace lands past the target; green otherwise. The projection needs at
 * least one elapsed day of signal — earlier than that a single coffee projects
 * to thousands, so amber is suppressed until Tuesday.
 */
export function pace(
	transactions: Transaction[],
	targetCentavos: number,
	now: Date
): Pace {
	const range = periodRange('weekly', now);
	const { spent_centavos } = periodSummary(transactions, range);
	const elapsed = elapsedFraction(range, now);
	const projected = Math.round(spent_centavos / elapsed);
	let status: PaceStatus = 'on-track';
	if (spent_centavos > targetCentavos) status = 'over';
	else if (projected > targetCentavos && elapsed >= 1 / 7) status = 'trending-over';
	return {
		status,
		spent_centavos,
		target_centavos: targetCentavos,
		projected_centavos: projected,
		progress: targetCentavos > 0 ? Math.min(spent_centavos / targetCentavos, 1) : 1
	};
}

export interface CategoryAlert {
	category: Category;
	spent_centavos: number;
	usual_centavos: number;
}

/**
 * A category runs "hotter than usual" when this week's spend exceeds 1.5× its
 * average over the previous four weeks, with a ₱500 floor so tiny categories
 * don't alarm.
 */
export function categoryAlerts(
	transactions: Transaction[],
	categories: Category[],
	now: Date
): CategoryAlert[] {
	const thisWeek = periodRange('weekly', now);
	const alerts: CategoryAlert[] = [];
	for (const category of categories) {
		if (category.is_archived) continue;
		const inCategory = transactions.filter(
			(t) => t.type === 'expense' && t.category_id === category.id
		);
		const current = periodSummary(inCategory, thisWeek).spent_centavos;
		let past = 0;
		let cursor = thisWeek;
		for (let i = 0; i < 4; i++) {
			cursor = { start: previousRange('weekly', cursor.start).start, end: cursor.start };
			past += periodSummary(inCategory, cursor).spent_centavos;
		}
		const usual = past / 4;
		if (current >= 50_000 && current > usual * 1.5) {
			alerts.push({ category, spent_centavos: current, usual_centavos: Math.round(usual) });
		}
	}
	return alerts.sort((a, b) => b.spent_centavos - a.spent_centavos);
}

export interface Forecast {
	projected_income_centavos: number;
	projected_spent_centavos: number;
	projected_net_centavos: number;
}

/**
 * Projects income/spend to the end of the period at the current run-rate:
 * amount-so-far ÷ fraction-of-period-elapsed. Pure; used by reports and the
 * summary payload. No AI, no floats-as-money (centavos in, centavos out).
 */
export function forecast(transactions: Transaction[], period: Period, now: Date): Forecast {
	const range = periodRange(period, now);
	const { income_centavos, spent_centavos } = periodSummary(transactions, range);
	const elapsed = elapsedFraction(range, now);
	const projected_income = Math.round(income_centavos / elapsed);
	const projected_spent = Math.round(spent_centavos / elapsed);
	return {
		projected_income_centavos: projected_income,
		projected_spent_centavos: projected_spent,
		projected_net_centavos: projected_income - projected_spent
	};
}
