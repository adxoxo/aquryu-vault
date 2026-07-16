<!-- src/routes/(app)/reports/+page.svelte -->
<script lang="ts">
	import StatusChip from '$lib/components/StatusChip.svelte';
	import { forecast, pace, periodSummary } from '$lib/compute';
	import { elapsedFraction, periodRange, type Period } from '$lib/dates';
	import { formatCentavos } from '$lib/money';
	import {
		buildPeriodPayload,
		readSummaryCache,
		summaryCacheKey,
		writeSummaryCache,
		type SummaryResult
	} from '$lib/summary';
	import { supabase } from '$lib/supabase';
	import { vault } from '$lib/vault.svelte';

	const now = new Date();
	let period = $state<Period>('weekly');
	let result = $state<SummaryResult | null>(null);
	let genError = $state<string | null>(null);
	// keys currently generating — reactive so `generating` tracks the visible
	// period; per-period so switching tabs never swallows or mis-attributes a request.
	let inflight = $state<string[]>([]);
	const attempted = new Set<string>();

	const periods: Array<{ value: Period; label: string; noun: string }> = [
		{ value: 'weekly', label: 'Weekly', noun: 'week' },
		{ value: 'monthly', label: 'Monthly', noun: 'month' },
		{ value: 'yearly', label: 'Yearly', noun: 'year' }
	];
	let noun = $derived(periods.find((p) => p.value === period)?.noun ?? 'week');

	let range = $derived(periodRange(period, now));
	let elapsed = $derived(elapsedFraction(range, now));
	let summary = $derived(periodSummary(vault.transactions, range));
	let weekPace = $derived(
		pace(vault.transactions, vault.settings?.weekly_budget_target_centavos ?? 0, now)
	);
	let projection = $derived(forecast(vault.transactions, period, now));
	let hasData = $derived(summary.spent_centavos > 0 || summary.income_centavos > 0);
	let generating = $derived(inflight.includes(summaryCacheKey(period, now)));

	// Read this period's cache; auto-generate once per (period, session).
	$effect(() => {
		const key = summaryCacheKey(period, now);
		if (vault.loading) return;
		// Assign to a local and test THAT — never read `result` here. This effect
		// writes `result`, and readSummaryCache() returns a fresh object each call,
		// so reading `result` back would retrigger the effect forever (tab freeze).
		const cached = readSummaryCache(key);
		result = cached;
		genError = null;
		if (!cached && vault.online && hasData && !attempted.has(key)) {
			attempted.add(key);
			void generate(period);
		}
	});

	// `p` is captured at call time so a tab switch mid-request can never send or
	// cache the wrong period; visible state only updates while p is still shown.
	async function generate(p: Period) {
		const key = summaryCacheKey(p, now);
		if (inflight.includes(key)) return;
		inflight = [...inflight, key];
		if (p === period) genError = null;
		try {
			const { data } = await supabase.auth.getSession();
			const token = data.session?.access_token;
			if (!token) throw new Error('not signed in');
			const payload = buildPeriodPayload(p, vault.transactions, vault.categories, vault.settings, now);
			const res = await fetch('/api/summary', {
				method: 'POST',
				headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
				body: JSON.stringify(payload)
			});
			if (!res.ok) {
				const b = await res.json().catch(() => ({}));
				throw new Error(b.message || 'could not generate the summary');
			}
			const { summary: s, watch } = await res.json();
			const value: SummaryResult = { summary: s, watch, generated_at: new Date().toISOString() };
			writeSummaryCache(key, value);
			if (p === period) result = value;
		} catch (e) {
			if (p === period) genError = e instanceof Error ? e.message : 'could not generate the summary';
		} finally {
			inflight = inflight.filter((k) => k !== key);
		}
	}

	function generatedLabel(iso: string): string {
		return new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
	}
</script>

<svelte:head>
	<title>Reports — Aquryu Vault</title>
</svelte:head>

<div class="flex flex-col gap-stack-lg pt-stack-md">
	<div class="mt-4 flex rounded-md bg-surface-container-low p-1" role="tablist" aria-label="Period">
		{#each periods as option (option.value)}
			<button
				type="button"
				role="tab"
				aria-selected={period === option.value}
				class="flex-1 rounded-lg py-2 text-center text-label-lg transition-all {period === option.value
					? 'bg-surface-container-lowest text-primary shadow-header'
					: 'text-on-surface-variant hover:text-primary'}"
				onclick={() => (period = option.value)}
			>
				{option.label}
			</button>
		{/each}
	</div>

	{#if vault.loading}
		<div class="h-40 animate-pulse rounded-md bg-surface-container-high"></div>
	{:else}
		<!-- AI digest -->
		<section class="rounded-md bg-surface-container-lowest p-6 shadow-card" aria-label="{noun} summary">
			<div class="mb-3 flex items-center justify-between">
				<h2 class="text-headline-md text-on-surface">This {noun}</h2>
				{#if result && !generating}
					<button
						type="button"
						class="flex items-center gap-1 text-label-lg text-primary disabled:opacity-40"
						disabled={!vault.online}
						onclick={() => generate(period)}
					>
						<span class="material-symbols-outlined text-[18px]">refresh</span>
						refresh
					</button>
				{/if}
			</div>
			{#if generating}
				<div class="flex items-center gap-2 text-on-surface-variant">
					<span class="material-symbols-outlined animate-spin text-[20px]">progress_activity</span>
					<span class="text-body-md">reading your {noun}…</span>
				</div>
			{:else}
				{#if genError}
					<div class="mb-4 flex items-start justify-between gap-3 rounded-lg bg-error-container p-3" role="alert">
						<p class="text-body-md text-on-error-container">
							{result ? 'couldn’t refresh just now — showing your last summary' : genError}
						</p>
						{#if vault.online}
							<button type="button" class="shrink-0 text-label-lg text-on-error-container underline" onclick={() => generate(period)}>
								try again
							</button>
						{/if}
					</div>
				{/if}
				{#if result}
					<p class="text-body-lg text-on-surface">{result.summary}</p>
					{#if result.watch}
						<div class="mt-4 flex items-start gap-2 rounded-lg bg-secondary-fixed/40 p-3">
							<span class="material-symbols-outlined text-[20px] text-secondary">visibility</span>
							<p class="text-body-md text-on-surface">{result.watch}</p>
						</div>
					{/if}
					<p class="mt-4 text-label-sm text-on-surface-variant">generated {generatedLabel(result.generated_at)}</p>
				{:else if !hasData}
					<p class="text-body-md text-on-surface-variant">
						Nothing logged this {noun} yet — your summary appears once money starts moving.
					</p>
				{:else if !genError}
					<p class="text-body-md text-on-surface-variant">
						{vault.online ? `Tap generate to read this ${noun} in plain language.` : `Connect once to generate this ${noun}’s summary.`}
					</p>
					{#if vault.online}
						<button type="button" class="mt-3 rounded-lg bg-primary px-5 py-2 text-label-lg text-on-primary shadow-header" onclick={() => generate(period)}>
							generate summary
						</button>
					{/if}
				{/if}
			{/if}
		</section>

		<!-- The real numbers -->
		<section class="rounded-md bg-surface-container-lowest p-6 shadow-card" aria-label="The numbers">
			<div class="mb-4 flex items-center justify-between">
				<p class="text-label-lg text-on-surface-variant">The numbers</p>
				{#if period === 'weekly'}<StatusChip status={weekPace.status} />{/if}
			</div>
			<div class="flex items-center justify-between">
				<div class="flex flex-col">
					<span class="mb-1 text-label-sm text-on-surface-variant">Income</span>
					<span class="text-headline-md font-semibold text-status-on-track">{formatCentavos(summary.income_centavos)}</span>
				</div>
				<div class="h-8 w-px bg-outline-variant"></div>
				<div class="flex flex-col text-center">
					<span class="mb-1 text-label-sm text-on-surface-variant">Spent</span>
					<span class="text-headline-md font-semibold text-on-background">{formatCentavos(summary.spent_centavos)}</span>
				</div>
				<div class="h-8 w-px bg-outline-variant"></div>
				<div class="flex flex-col text-right">
					<span class="mb-1 text-label-sm text-on-surface-variant">Net</span>
					<span class="text-headline-md font-semibold {summary.net_centavos < 0 ? 'text-on-background' : 'text-primary'}">
						{summary.net_centavos > 0 ? '+' : ''}{formatCentavos(summary.net_centavos)}
					</span>
				</div>
			</div>
			{#if hasData && elapsed >= 1 / 7}
				<p class="mt-4 border-t border-outline-variant pt-3 text-center text-label-sm text-on-surface-variant">
					On this pace, by the end of the {noun}: net
					<span class="font-semibold {projection.projected_net_centavos < 0 ? 'text-on-background' : 'text-primary'}">
						{projection.projected_net_centavos > 0 ? '+' : ''}{formatCentavos(projection.projected_net_centavos)}
					</span>
				</p>
			{/if}
		</section>

		<a href="/dashboard" class="text-center text-label-lg text-primary hover:underline">Open the full dashboard</a>
	{/if}
</div>
