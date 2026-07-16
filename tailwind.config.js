/** @type {import('tailwindcss').Config} */
export default {
	darkMode: 'class',
	content: ['./src/**/*.{html,js,svelte,ts}'],
	theme: {
		extend: {
			colors: {
				background: '#f7f9fb',
				surface: '#f7f9fb',
				'surface-bright': '#f7f9fb',
				'surface-dim': '#d8dadc',
				'surface-container-lowest': '#ffffff',
				'surface-container-low': '#f2f4f6',
				'surface-container': '#eceef0',
				'surface-container-high': '#e6e8ea',
				'surface-container-highest': '#e0e3e5',
				'surface-variant': '#e0e3e5',
				'on-surface': '#191c1e',
				'on-surface-variant': '#444651',
				'inverse-surface': '#2d3133',
				'inverse-on-surface': '#eff1f3',
				outline: '#757682',
				'outline-variant': '#c5c5d3',
				'surface-tint': '#4059aa',
				primary: '#00236f',
				'on-primary': '#ffffff',
				'primary-container': '#1e3a8a',
				'on-primary-container': '#90a8ff',
				'inverse-primary': '#b6c4ff',
				'primary-fixed': '#dce1ff',
				'primary-fixed-dim': '#b6c4ff',
				'on-primary-fixed': '#00164e',
				'on-primary-fixed-variant': '#264191',
				secondary: '#0058be',
				'on-secondary': '#ffffff',
				'secondary-container': '#2170e4',
				'on-secondary-container': '#fefcff',
				'secondary-fixed': '#d8e2ff',
				'secondary-fixed-dim': '#adc6ff',
				'on-secondary-fixed': '#001a42',
				'on-secondary-fixed-variant': '#004395',
				tertiary: '#4b1c00',
				'on-tertiary': '#ffffff',
				'tertiary-container': '#6e2c00',
				'on-tertiary-container': '#f39461',
				'tertiary-fixed': '#ffdbcb',
				'tertiary-fixed-dim': '#ffb691',
				'on-tertiary-fixed': '#341100',
				'on-tertiary-fixed-variant': '#773205',
				error: '#ba1a1a',
				'on-error': '#ffffff',
				'error-container': '#ffdad6',
				'on-error-container': '#93000a',
				'on-background': '#191c1e',
				'status-on-track': '#10b981',
				'status-trending-over': '#f59e0b',
				'status-over-budget': '#ef4444',
				'wallet-gcash': '#007dfe',
				'wallet-maya': '#22c55e',
				'wallet-gotyme': '#5029a7',
				'wallet-bpi': '#c8102e',
				'wallet-bdo': '#0032a0'
			},
			borderRadius: {
				sm: '0.25rem',
				DEFAULT: '0.5rem',
				md: '0.75rem',
				lg: '1rem',
				xl: '1.5rem',
				full: '9999px'
			},
			spacing: {
				'margin-mobile': '1.25rem',
				'gutter-mobile': '1rem',
				'stack-sm': '0.5rem',
				'stack-md': '1rem',
				'stack-lg': '2rem',
				'bottom-nav-height': '72px'
			},
			fontFamily: {
				sans: ['Manrope', 'system-ui', 'sans-serif']
			},
			fontSize: {
				'hero-currency': ['48px', { lineHeight: '56px', fontWeight: '700', letterSpacing: '-0.02em' }],
				'hero-currency-mobile': ['40px', { lineHeight: '48px', fontWeight: '700', letterSpacing: '-0.02em' }],
				'headline-lg': ['32px', { lineHeight: '40px', fontWeight: '600' }],
				'headline-md': ['24px', { lineHeight: '32px', fontWeight: '600' }],
				'body-lg': ['18px', { lineHeight: '28px', fontWeight: '400' }],
				'body-md': ['16px', { lineHeight: '24px', fontWeight: '400' }],
				'label-lg': ['14px', { lineHeight: '20px', fontWeight: '600', letterSpacing: '0.01em' }],
				'label-sm': ['12px', { lineHeight: '16px', fontWeight: '500' }]
			},
			boxShadow: {
				card: '0 4px 12px rgba(30, 58, 138, 0.06)',
				'card-wallet-gcash': '0 4px 12px rgba(0, 125, 254, 0.08)',
				'card-wallet-maya': '0 4px 12px rgba(34, 197, 94, 0.08)',
				'card-wallet-gotyme': '0 4px 12px rgba(80, 41, 167, 0.08)',
				'card-wallet-bpi': '0 4px 12px rgba(200, 16, 46, 0.08)',
				'card-wallet-bdo': '0 4px 12px rgba(0, 50, 160, 0.08)',
				sheet: '0 -4px 12px rgba(30, 58, 138, 0.08)',
				fab: '0 8px 24px rgba(0, 35, 111, 0.3)',
				header: '0 1px 2px rgba(30, 58, 138, 0.05)'
			},
			maxWidth: {
				app: '720px'
			}
		}
	},
	plugins: []
};
