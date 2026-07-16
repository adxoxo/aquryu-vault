/**
 * Builds the compact, pre-computed context Wisp answers from — balances and
 * period aggregates only, never raw transaction rows. Pure so it is unit
 * tested; the reactive chat store composes it with live vault state.
 */
import type { Account, Category, Settings, Transaction } from './types';
import type { PaceStatus } from './compute';
import { accountBalance, pace, periodSummary, spendByCategory, totalBalance } from './compute';
import { localDayKey, periodRange, previousRange } from './dates';
import { formatCentavos } from './money';

export interface WispContext {
	as_of: string;
	wallets: { name: string; balance: string }[];
	total_balance: string;
	week: { spent: string; income: string; net: string; target: string; pace_status: PaceStatus };
	month: { spent: string; income: string; net: string; top_categories: { name: string; amount: string }[] };
	vs_last_week: { spent: string; delta_pct: number | null };
	vs_last_month: { spent: string; delta_pct: number | null };
}

function deltaPct(current: number, previous: number): number | null {
	return previous === 0 ? null : Math.round(((current - previous) / previous) * 100);
}

export function buildWispContext(
	accounts: Account[],
	transactions: Transaction[],
	categories: Category[],
	settings: Settings | null,
	now: Date
): WispContext {
	const active = accounts.filter((a) => !a.is_archived);
	const week = periodSummary(transactions, periodRange('weekly', now));
	const month = periodSummary(transactions, periodRange('monthly', now));
	const lastWeek = periodSummary(transactions, previousRange('weekly', now));
	const lastMonth = periodSummary(transactions, previousRange('monthly', now));
	const target = settings?.weekly_budget_target_centavos ?? 0;
	const monthCats = spendByCategory(transactions, categories, periodRange('monthly', now));

	return {
		as_of: localDayKey(now),
		wallets: active.map((a) => ({
			name: a.name,
			balance: formatCentavos(accountBalance(a, transactions))
		})),
		total_balance: formatCentavos(totalBalance(accounts, transactions)),
		week: {
			spent: formatCentavos(week.spent_centavos),
			income: formatCentavos(week.income_centavos),
			net: formatCentavos(week.net_centavos),
			target: formatCentavos(target),
			pace_status: pace(transactions, target, now).status
		},
		month: {
			spent: formatCentavos(month.spent_centavos),
			income: formatCentavos(month.income_centavos),
			net: formatCentavos(month.net_centavos),
			top_categories: monthCats.slice(0, 5).map((c) => ({
				name: c.category?.name ?? 'Uncategorized',
				amount: formatCentavos(c.spent_centavos)
			}))
		},
		vs_last_week: { spent: formatCentavos(lastWeek.spent_centavos), delta_pct: deltaPct(week.spent_centavos, lastWeek.spent_centavos) },
		vs_last_month: { spent: formatCentavos(lastMonth.spent_centavos), delta_pct: deltaPct(month.spent_centavos, lastMonth.spent_centavos) }
	};
}
