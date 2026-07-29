<script lang="ts">
	import type { Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import BottomNav from '$lib/components/BottomNav.svelte';
	import SettingsSheet from '$lib/components/SettingsSheet.svelte';
	import { planner } from '$lib/planner.svelte';
	import { supabase } from '$lib/supabase';
	import { vault } from '$lib/vault.svelte';
	import { wisp } from '$lib/wisp.svelte';
	import type { LayoutData } from './$types';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();

	let settingsSheet = $state<SettingsSheet>();

	$effect(() => {
		void vault.init(data.session.user.id).then(() => vault.refreshRate());
		const { data: sub } = supabase.auth.onAuthStateChange((event) => {
			if (event === 'SIGNED_OUT') {
				// Isolate users sharing a browser: drop regeneratable summary caches
				// and reset in-memory stores. (Per-user offline queues are namespaced
				// and intentionally preserved.)
				for (const k of Object.keys(localStorage)) {
					if (k.startsWith('vault.summary.')) localStorage.removeItem(k);
				}
				vault.reset();
				wisp.reset();
				planner.reset();
				goto('/login');
			}
		});
		return () => sub.subscription.unsubscribe();
	});
</script>

<svelte:window ononline={() => vault.setOnline(true)} onoffline={() => vault.setOnline(false)} />

<header
	class="fixed left-1/2 top-0 z-50 w-full max-w-app -translate-x-1/2 bg-background shadow-header"
>
	<div class="flex h-16 items-center justify-between px-margin-mobile">
		<div class="flex items-center gap-2">
			<h1 class="text-headline-md font-bold tracking-tight text-primary">Aquryu Vault</h1>
			{#if !vault.online}
				<span
					class="rounded-full bg-surface-container-high px-2 py-0.5 text-label-sm text-on-surface-variant"
				>
					offline
				</span>
			{:else if vault.pending.length > 0}
				<span
					class="rounded-full bg-secondary-fixed px-2 py-0.5 text-label-sm text-on-secondary-fixed"
				>
					syncing {vault.pending.length}
				</span>
			{/if}
		</div>
		<button
			type="button"
			aria-label="Settings"
			class="flex h-10 w-10 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container-low"
			onclick={() => settingsSheet?.show()}
		>
			<span class="material-symbols-outlined text-2xl" style="font-variation-settings: 'FILL' 0">
				tune
			</span>
		</button>
	</div>
</header>

<main class="mx-auto w-full max-w-app px-margin-mobile pb-bottom-nav-height pt-16">
	{@render children()}
</main>

<BottomNav />
<SettingsSheet bind:this={settingsSheet} />
