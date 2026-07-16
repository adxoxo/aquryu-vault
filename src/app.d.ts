// See https://svelte.dev/docs/kit/types#app.d.ts

declare global {
	namespace App {
		// The app runs as an SPA; the session lives client-side and reaches
		// pages through the (app) layout's load, not through globals.
	}
}

export {};
