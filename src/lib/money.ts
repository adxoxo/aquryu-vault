/**
 * Money math. All PHP amounts are integer centavos, all USD amounts are
 * integer cents. Floats never carry a monetary value; the BSP rate is held as
 * integer micro-units (rate × 1,000,000) so USD→PHP conversion is exact
 * integer arithmetic.
 */

/** "₱48,200" for whole pesos, "₱1,234.56" when centavos are present. */
export function formatCentavos(centavos: number, currency = '₱'): string {
	const sign = centavos < 0 ? '-' : '';
	const abs = Math.abs(centavos);
	const pesos = Math.floor(abs / 100);
	const cents = abs % 100;
	const grouped = pesos.toLocaleString('en-PH');
	return cents === 0
		? `${sign}${currency}${grouped}`
		: `${sign}${currency}${grouped}.${String(cents).padStart(2, '0')}`;
}

/** Signed display used in transaction lists: "-₱450", "+₱15,000". */
export function formatSigned(centavos: number, direction: 1 | -1): string {
	const prefix = direction === 1 ? '+' : '-';
	return prefix + formatCentavos(Math.abs(centavos));
}

/**
 * Keypad input ("1234" or "1234.5") → integer minor units. Returns null for
 * empty/invalid input or more than 2 decimal places.
 */
export function parseAmountToMinorUnits(input: string): number | null {
	if (!/^\d+(\.\d{1,2})?$/.test(input)) return null;
	const [whole, frac = ''] = input.split('.');
	const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
	if (!Number.isSafeInteger(minor) || minor <= 0) return null;
	return minor;
}

/**
 * A hand-typed USD→PHP rate → the number stored on settings.cached_bsp_rate.
 * Bounded to numeric(12,6), the column's actual type: up to 6 integer digits
 * and 6 decimals. Anything larger would pass validation here and then come back
 * as a raw Postgres overflow, so it is rejected at the input instead.
 */
export function parseRateInput(input: string): number | null {
	const s = input.trim();
	if (!/^\d{1,6}(\.\d{1,6})?$/.test(s)) return null;
	const rate = Number(s);
	return rate > 0 ? rate : null;
}

/**
 * A BSP rate (e.g. 58.437, as number or string) → integer micro-units.
 * String path is digit manipulation, so no float error can enter.
 */
export function rateToMicro(rate: number | string): bigint {
	const s = typeof rate === 'number' ? rate.toFixed(6) : rate;
	if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`invalid rate: ${rate}`);
	const [whole, frac = ''] = s.split('.');
	const padded = (frac + '000000').slice(0, 6);
	return BigInt(whole) * BigInt(1_000_000) + BigInt(padded);
}

/**
 * USD cents × BSP rate → PHP centavos, rounded half up.
 * Unit check: cents(USD/100) × rate(PHP/USD) = centavos(PHP/100).
 */
export function usdCentsToCentavos(usdCents: number, rateMicro: bigint): number {
	const product = BigInt(usdCents) * rateMicro;
	const million = BigInt(1_000_000);
	const half = BigInt(500_000);
	return Number((product + half) / million);
}
