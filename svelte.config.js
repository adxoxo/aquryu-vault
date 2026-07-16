import adapter from '@sveltejs/adapter-cloudflare';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),
	kit: {
		// Cloudflare Pages. Output goes to .svelte-kit/cloudflare; runtime env
		// (GROQ_API_KEY etc.) is read via $env/dynamic/private from platform.env.
		adapter: adapter()
	}
};

export default config;
