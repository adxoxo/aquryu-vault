<!-- src/routes/(app)/wisp/+page.svelte -->
<script lang="ts">
	import { wisp } from '$lib/wisp.svelte';
	import { vault } from '$lib/vault.svelte';

	let input = $state('');
	let thread = $state<HTMLDivElement>();

	const examples = [
		'how much did I spend on food this month?',
		'what’s my total balance?',
		'am I over budget this week?'
	];

	async function send(text: string) {
		const q = text.trim();
		if (!q || wisp.pending) return;
		input = '';
		await wisp.ask(q);
		queueMicrotask(() => {
			const reduce =
				typeof window !== 'undefined' &&
				window.matchMedia('(prefers-reduced-motion: reduce)').matches;
			thread?.scrollTo({ top: thread.scrollHeight, behavior: reduce ? 'auto' : 'smooth' });
		});
	}
</script>

<svelte:head>
	<title>Wisp — Aquryu Vault</title>
</svelte:head>

<div class="flex h-[calc(100dvh-4rem-72px)] flex-col">
	<div bind:this={thread} class="flex-1 space-y-3 overflow-y-auto px-margin-mobile pt-stack-md pb-4">
		{#if wisp.messages.length === 0}
			<div class="flex flex-col items-center gap-3 pt-12 text-center">
				<span class="material-symbols-outlined text-5xl text-secondary" style="font-variation-settings: 'FILL' 1">auto_awesome</span>
				<h2 class="text-headline-md text-on-surface">Ask Wisp</h2>
				<p class="max-w-xs text-body-md text-on-surface-variant">
					A calm read on your money, grounded in what you’ve logged. Try:
				</p>
				<div class="mt-2 flex flex-col gap-2">
					{#each examples as ex (ex)}
						<button
							type="button"
							class="rounded-full border border-outline-variant bg-surface-container-lowest px-4 py-2 text-body-md text-on-surface transition-colors hover:bg-surface-container-low"
							onclick={() => send(ex)}
						>
							{ex}
						</button>
					{/each}
				</div>
			</div>
		{:else}
			{#each wisp.messages as message, i (i)}
				<div class="flex {message.role === 'user' ? 'justify-end' : 'justify-start'}">
					<div
						class="max-w-[80%] rounded-xl px-4 py-2 text-body-md {message.role === 'user'
							? 'bg-primary text-on-primary'
							: message.error
								? 'bg-error-container text-on-error-container'
								: 'bg-surface-container text-on-surface'}"
					>
						{message.text}
					</div>
				</div>
			{/each}
			{#if wisp.pending}
				<div class="flex justify-start">
					<div class="flex items-center gap-2 rounded-xl bg-surface-container px-4 py-2 text-body-md text-on-surface-variant">
						<span class="material-symbols-outlined animate-spin text-[18px]">progress_activity</span>
						thinking…
					</div>
				</div>
			{/if}
		{/if}
	</div>

	<form
		class="flex items-center gap-2 border-t border-surface-container-high bg-surface p-margin-mobile pb-safe"
		onsubmit={(e) => {
			e.preventDefault();
			void send(input);
		}}
	>
		<input
			type="text"
			bind:value={input}
			placeholder={vault.online ? 'ask about your money…' : 'Wisp needs a connection'}
			disabled={!vault.online}
			class="flex-1 rounded-full border border-outline-variant bg-surface-container-low px-4 py-3 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
		/>
		<button
			type="submit"
			disabled={!input.trim() || wisp.pending || !vault.online}
			aria-label="Send"
			class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary shadow-header transition-all active:scale-95 disabled:opacity-40"
		>
			<span class="material-symbols-outlined">arrow_upward</span>
		</button>
	</form>
</div>
