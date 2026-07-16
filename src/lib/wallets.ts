/**
 * Wallet brand colors (DESIGN.md: providers use their brand color for
 * iconography and small accents). Matched on the wallet's name; unknown
 * wallets get the neutral treatment. Class strings are literal so Tailwind
 * can see them.
 */
export interface WalletStyle {
	dot: string;
	border: string;
	shadow: string;
}

const NEUTRAL: WalletStyle = {
	dot: 'bg-on-surface-variant',
	border: 'border-outline-variant',
	shadow: 'shadow-card'
};

const BRANDS: Array<{ match: RegExp; style: WalletStyle }> = [
	{
		match: /gcash/i,
		style: {
			dot: 'bg-wallet-gcash',
			border: 'border-wallet-gcash/20',
			shadow: 'shadow-card-wallet-gcash'
		}
	},
	{
		match: /maya/i,
		style: {
			dot: 'bg-wallet-maya',
			border: 'border-wallet-maya/20',
			shadow: 'shadow-card-wallet-maya'
		}
	},
	{
		match: /go\s*tyme/i,
		style: {
			dot: 'bg-wallet-gotyme',
			border: 'border-wallet-gotyme/20',
			shadow: 'shadow-card-wallet-gotyme'
		}
	},
	{
		match: /bpi/i,
		style: {
			dot: 'bg-wallet-bpi',
			border: 'border-wallet-bpi/20',
			shadow: 'shadow-card-wallet-bpi'
		}
	},
	{
		match: /bdo/i,
		style: {
			dot: 'bg-wallet-bdo',
			border: 'border-wallet-bdo/20',
			shadow: 'shadow-card-wallet-bdo'
		}
	}
];

export function walletStyle(name: string): WalletStyle {
	return BRANDS.find((b) => b.match.test(name))?.style ?? NEUTRAL;
}
