<script lang="ts">
	import '../app.css';
	import type { Snippet } from 'svelte';
	import { browser } from '$app/environment';
	import Toasts from '$lib/components/Toasts.svelte';

	let { children }: { children: Snippet } = $props();

	// vite-plugin-pwa emits sw.js but can't inject registration into
	// SvelteKit's HTML — this is the one registration point
	if (browser && import.meta.env.PROD && 'serviceWorker' in navigator) {
		navigator.serviceWorker.register('/sw.js').catch(() => {
			// registration failure just means no offline shell this visit
		});
	}
</script>

<div class="min-h-screen bg-background">
	{@render children()}
</div>
<Toasts />
