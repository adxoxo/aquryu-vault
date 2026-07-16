import { describe, expect, it } from 'vitest';
import {
	dayKeys,
	elapsedFraction,
	inRange,
	monthKeys,
	periodRange,
	previousRange,
	startOfWeek
} from './dates';

// Thursday 2026-07-09
const NOW = new Date(2026, 6, 9, 12, 0, 0);

describe('startOfWeek', () => {
	it('lands on Monday', () => {
		expect(startOfWeek(NOW).getDay()).toBe(1);
		expect(startOfWeek(NOW).getDate()).toBe(6);
	});
	it('keeps a Monday as-is and wraps Sunday back', () => {
		expect(startOfWeek(new Date(2026, 6, 6, 3, 0)).getDate()).toBe(6);
		expect(startOfWeek(new Date(2026, 6, 12, 23, 0)).getDate()).toBe(6);
	});
});

describe('periodRange', () => {
	it('weekly spans Monday to next Monday', () => {
		const r = periodRange('weekly', NOW);
		expect(r.start.getDate()).toBe(6);
		expect(r.end.getDate()).toBe(13);
	});
	it('monthly spans the calendar month', () => {
		const r = periodRange('monthly', NOW);
		expect(r.start.getDate()).toBe(1);
		expect(r.end.getMonth()).toBe(7); // Aug 1 exclusive
	});
	it('yearly spans the calendar year', () => {
		const r = periodRange('yearly', NOW);
		expect(r.start.getFullYear()).toBe(2026);
		expect(r.end.getFullYear()).toBe(2027);
	});
});

describe('previousRange', () => {
	it('returns the immediately preceding week', () => {
		const r = previousRange('weekly', NOW);
		expect(r.start.getDate()).toBe(29); // Mon Jun 29
		expect(r.end.getDate()).toBe(6);
	});
	it('handles the January → December year boundary', () => {
		const jan = new Date(2026, 0, 15);
		const r = previousRange('monthly', jan);
		expect(r.start.getFullYear()).toBe(2025);
		expect(r.start.getMonth()).toBe(11);
	});
});

describe('inRange', () => {
	const r = periodRange('weekly', NOW);
	it('start inclusive, end exclusive', () => {
		expect(inRange(new Date(2026, 6, 6, 0, 0).toISOString(), r)).toBe(true);
		expect(inRange(new Date(2026, 6, 13, 0, 0).toISOString(), r)).toBe(false);
	});
});

describe('elapsedFraction', () => {
	it('is 0.5 at Thursday noon', () => {
		expect(elapsedFraction(periodRange('weekly', NOW), NOW)).toBeCloseTo(0.5);
	});
	it('never returns 0 or exceeds 1', () => {
		const r = periodRange('weekly', NOW);
		expect(elapsedFraction(r, r.start)).toBeGreaterThan(0);
		expect(elapsedFraction(r, new Date(2027, 0, 1))).toBe(1);
	});
});

describe('bucket keys', () => {
	it('seven day keys for a week', () => {
		const keys = dayKeys(periodRange('weekly', NOW));
		expect(keys).toHaveLength(7);
		expect(keys[0]).toBe('2026-07-06');
		expect(keys[6]).toBe('2026-07-12');
	});
	it('twelve month keys for a year', () => {
		const keys = monthKeys(periodRange('yearly', NOW));
		expect(keys).toHaveLength(12);
		expect(keys[0]).toBe('2026-01');
		expect(keys[11]).toBe('2026-12');
	});
});
