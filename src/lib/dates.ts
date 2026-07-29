/**
 * Period math in device-local time (the user lives in UTC+8; the device clock
 * is the reference for "this week"). Weeks start Monday.
 */

export type Period = 'weekly' | 'monthly' | 'yearly';

export interface Range {
	start: Date;
	end: Date; // exclusive
}

export function startOfDay(d: Date): Date {
	return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Inverse of localDayKey: "2026-07-31" → local midnight on that day. */
export function parseDayKey(key: string): Date {
	const [y, m, d] = key.split('-').map(Number);
	return new Date(y, m - 1, d);
}

/** `days` after `d`, at local midnight. */
export function addDays(d: Date, days: number): Date {
	const next = startOfDay(d);
	next.setDate(next.getDate() + days);
	return next;
}

export function startOfWeek(d: Date): Date {
	const day = startOfDay(d);
	const dow = (day.getDay() + 6) % 7; // Monday = 0
	day.setDate(day.getDate() - dow);
	return day;
}

export function periodRange(period: Period, now: Date): Range {
	if (period === 'weekly') {
		const start = startOfWeek(now);
		const end = new Date(start);
		end.setDate(end.getDate() + 7);
		return { start, end };
	}
	if (period === 'monthly') {
		return {
			start: new Date(now.getFullYear(), now.getMonth(), 1),
			end: new Date(now.getFullYear(), now.getMonth() + 1, 1)
		};
	}
	return {
		start: new Date(now.getFullYear(), 0, 1),
		end: new Date(now.getFullYear() + 1, 0, 1)
	};
}

/** The equivalent range one period earlier (for period-over-period compare). */
export function previousRange(period: Period, now: Date): Range {
	const { start } = periodRange(period, now);
	if (period === 'weekly') {
		const prevStart = new Date(start);
		prevStart.setDate(prevStart.getDate() - 7);
		return { start: prevStart, end: start };
	}
	if (period === 'monthly') {
		return { start: new Date(start.getFullYear(), start.getMonth() - 1, 1), end: start };
	}
	return { start: new Date(start.getFullYear() - 1, 0, 1), end: start };
}

export function inRange(iso: string, range: Range): boolean {
	const t = new Date(iso).getTime();
	return t >= range.start.getTime() && t < range.end.getTime();
}

/**
 * Fraction of the period elapsed at `now`, in (0, 1]. Drives the pace
 * projection; never 0 so a projection is always defined.
 */
export function elapsedFraction(range: Range, now: Date): number {
	const total = range.end.getTime() - range.start.getTime();
	const elapsed = Math.min(Math.max(now.getTime() - range.start.getTime(), 1), total);
	return elapsed / total;
}

/** Day-bucket keys ("2026-07-06") for every day of a range, in order. */
export function dayKeys(range: Range): string[] {
	const keys: string[] = [];
	const cursor = new Date(range.start);
	while (cursor < range.end) {
		keys.push(localDayKey(cursor));
		cursor.setDate(cursor.getDate() + 1);
	}
	return keys;
}

export function localDayKey(d: Date): string {
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${d.getFullYear()}-${m}-${day}`;
}

/** Month-bucket keys ("2026-01" … ) for a range, in order. */
export function monthKeys(range: Range): string[] {
	const keys: string[] = [];
	const cursor = new Date(range.start.getFullYear(), range.start.getMonth(), 1);
	while (cursor < range.end) {
		keys.push(localMonthKey(cursor));
		cursor.setMonth(cursor.getMonth() + 1);
	}
	return keys;
}

export function localMonthKey(d: Date): string {
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** List display: "12:30 pm" today, "Yesterday", else "Jul 9". */
export function formatOccurred(iso: string, now: Date = new Date()): string {
	const d = new Date(iso);
	const today = startOfDay(now).getTime();
	const day = startOfDay(d).getTime();
	if (day === today) {
		return d
			.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', hour12: true })
			.toLowerCase();
	}
	if (day === today - 86_400_000) return 'Yesterday';
	return d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
}
