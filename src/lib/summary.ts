/**
 * Builds the compact, pre-formatted aggregate payload the /api/summary route
 * hands to Llama (the model narrates; it never computes), plus localStorage
 * caching keyed per period so a digest costs one Groq call per period.
 */
import type { Category, Settings, Transaction } from './types';
import type { PaceStatus } from './compute';
import { categoryAlerts, forecast, pace, periodSummary, spendByCategory } from './compute';
import {
	elapsedFraction,
	localDayKey,
	localMonthKey,
	type Period,
	periodRange,
	previousRange,
	startOfWeek,
	type Range
} from './dates';
import { formatCentavos } from './money';

export interface SummaryPayload {
	period: Period;
	range_label: string;
	spent: string;
	income: string;
	net: string;
	vs_previous: { spent: string; delta_pct: number | null };
	top_categories: { name: string; amount: string; share_pct: number }[];
	target: string | null;
	pace_status: PaceStatus | null;
	projected: string | null;
	hot_categories: { name: string; amount: string; usual: string }[];
	forecast: { income: string; spent: string; net: string } | null;
}

export interface SummaryResult {
	summary: string;
	watch: string;
	generated_at: string;
}

function periodLabel(period: Period, range: Range): string {
	if (period === 'monthly') {
		return range.start.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
	}
	if (period === 'yearly') return String(range.start.getFullYear());
	const last = new Date(range.end.getTime() - 86_400_000);
	const month = range.start.toLocaleDateString('en-PH', { month: 'short' });
	const endMonth = last.toLocaleDateString('en-PH', { month: 'short' });
	return month === endMonth
		? `${month} ${range.start.getDate()}–${last.getDate()}`
		: `${month} ${range.start.getDate()} – ${endMonth} ${last.getDate()}`;
}

export function buildPeriodPayload(
	period: Period,
	transactions: Transaction[],
	categories: Category[],
	settings: Settings | null,
	now: Date
): SummaryPayload {
	const range = periodRange(period, now);
	const summary = periodSummary(transactions, range);
	const prev = periodSummary(transactions, previousRange(period, now));
	const cats = spendByCategory(transactions, categories, range);
	const isWeekly = period === 'weekly';
	const target = settings?.weekly_budget_target_centavos ?? 0;
	const p = isWeekly ? pace(transactions, target, now) : null;
	const hot = isWeekly ? categoryAlerts(transactions, categories, now) : [];
	const f = forecast(transactions, period, now);
	const enoughElapsed = elapsedFraction(range, now) >= 1 / 7;

	const delta_pct =
		prev.spent_centavos === 0
			? null
			: Math.round(((summary.spent_centavos - prev.spent_centavos) / prev.spent_centavos) * 100);

	return {
		period,
		range_label: periodLabel(period, range),
		spent: formatCentavos(summary.spent_centavos),
		income: formatCentavos(summary.income_centavos),
		net: formatCentavos(summary.net_centavos),
		vs_previous: { spent: formatCentavos(prev.spent_centavos), delta_pct },
		top_categories: cats.slice(0, 5).map((c) => ({
			name: c.category?.name ?? 'Uncategorized',
			amount: formatCentavos(c.spent_centavos),
			share_pct: Math.round(c.share * 100)
		})),
		target: isWeekly ? formatCentavos(target) : null,
		pace_status: p ? p.status : null,
		projected: p ? formatCentavos(p.projected_centavos) : null,
		hot_categories: hot.map((h) => ({
			name: h.category.name,
			amount: formatCentavos(h.spent_centavos),
			usual: formatCentavos(h.usual_centavos)
		})),
		forecast: enoughElapsed
			? {
					income: formatCentavos(f.projected_income_centavos),
					spent: formatCentavos(f.projected_spent_centavos),
					net: formatCentavos(f.projected_net_centavos)
				}
			: null
	};
}

export function summaryCacheKey(period: Period, now: Date): string {
	if (period === 'monthly') return `vault.summary.monthly.${localMonthKey(now)}`;
	if (period === 'yearly') return `vault.summary.yearly.${now.getFullYear()}`;
	return `vault.summary.weekly.${localDayKey(startOfWeek(now))}`;
}

export function readSummaryCache(key: string): SummaryResult | null {
	if (typeof localStorage === 'undefined') return null;
	try {
		const raw = localStorage.getItem(key);
		return raw ? (JSON.parse(raw) as SummaryResult) : null;
	} catch {
		return null;
	}
}

export function writeSummaryCache(key: string, value: SummaryResult): void {
	if (typeof localStorage === 'undefined') return;
	localStorage.setItem(key, JSON.stringify(value));
}
