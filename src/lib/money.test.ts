import { describe, expect, it } from 'vitest';
import {
	formatCentavos,
	formatSigned,
	parseAmountToMinorUnits,
	parseRateInput,
	rateToMicro,
	usdCentsToCentavos
} from './money';

describe('formatCentavos', () => {
	it('drops decimals for whole pesos', () => {
		expect(formatCentavos(4820000)).toBe('₱48,200');
	});
	it('shows two decimals when centavos are present', () => {
		expect(formatCentavos(123456)).toBe('₱1,234.56');
		expect(formatCentavos(105)).toBe('₱1.05');
	});
	it('handles zero and negatives', () => {
		expect(formatCentavos(0)).toBe('₱0');
		expect(formatCentavos(-45000)).toBe('-₱450');
	});
});

describe('formatSigned', () => {
	it('prefixes direction', () => {
		expect(formatSigned(45000, -1)).toBe('-₱450');
		expect(formatSigned(1500000, 1)).toBe('+₱15,000');
	});
});

describe('parseAmountToMinorUnits', () => {
	it('parses whole and decimal amounts', () => {
		expect(parseAmountToMinorUnits('450')).toBe(45000);
		expect(parseAmountToMinorUnits('1234.5')).toBe(123450);
		expect(parseAmountToMinorUnits('1234.56')).toBe(123456);
	});
	it('rejects invalid input', () => {
		expect(parseAmountToMinorUnits('')).toBeNull();
		expect(parseAmountToMinorUnits('0')).toBeNull();
		expect(parseAmountToMinorUnits('1.234')).toBeNull();
		expect(parseAmountToMinorUnits('1,000')).toBeNull();
		expect(parseAmountToMinorUnits('-5')).toBeNull();
	});
});

describe('parseRateInput', () => {
	it('accepts a typed rate up to six decimals', () => {
		expect(parseRateInput('61.7')).toBe(61.7);
		expect(parseRateInput('58')).toBe(58);
		expect(parseRateInput(' 58.437555 ')).toBe(58.437555);
	});
	it('rejects what the conversion math cannot use', () => {
		expect(parseRateInput('')).toBeNull();
		// numeric(12,6) tops out at 999999.999999; anything larger would only fail
		// later, as a raw Postgres overflow.
		expect(parseRateInput('999999.999999')).toBe(999999.999999);
		expect(parseRateInput('1000000')).toBeNull();
		expect(parseRateInput('0')).toBeNull();
		expect(parseRateInput('-61.7')).toBeNull();
		expect(parseRateInput('61.7 php')).toBeNull();
		expect(parseRateInput('58.4375551')).toBeNull();
	});
});

describe('rateToMicro', () => {
	it('is exact from strings', () => {
		expect(rateToMicro('58.437')).toBe(58437000n);
		expect(rateToMicro('58')).toBe(58000000n);
		expect(rateToMicro('58.4375551')).toBe(58437555n);
	});
	it('accepts numbers', () => {
		expect(rateToMicro(58.437)).toBe(58437000n);
	});
	it('rejects garbage', () => {
		expect(() => rateToMicro('abc')).toThrow();
		expect(() => rateToMicro('-1')).toThrow();
	});
});

describe('usdCentsToCentavos', () => {
	it('converts $1 at 58.437', () => {
		// $1.00 = 100 cents → ₱58.437 → 5,844 centavos (rounded half up)
		expect(usdCentsToCentavos(100, rateToMicro('58.437'))).toBe(5844);
	});
	it('converts a realistic invoice exactly', () => {
		// $1,500.00 at 58.437 → ₱87,655.50 exactly
		expect(usdCentsToCentavos(150000, rateToMicro('58.437'))).toBe(8765550);
	});
	it('rounds half up', () => {
		// 1 cent at 58.435 → 58.435 centavos → 58
		expect(usdCentsToCentavos(1, rateToMicro('58.435'))).toBe(58);
		// 1 cent at 58.5 → 58.5 centavos → 59 (half rounds up)
		expect(usdCentsToCentavos(1, rateToMicro('58.5'))).toBe(59);
		// 1 cent at 58.995 → 58.995 centavos → 59
		expect(usdCentsToCentavos(1, rateToMicro('58.995'))).toBe(59);
	});
	it('survives amounts beyond float-exact range', () => {
		// $90,071,992.54 — the intermediate product exceeds 2^53, so this
		// fails if a float ever sneaks into the conversion
		expect(usdCentsToCentavos(9007199254, rateToMicro('58.437'))).toBe(526353702806);
	});
});
