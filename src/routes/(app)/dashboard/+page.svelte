<script lang="ts">
	import StatusChip from '$lib/components/StatusChip.svelte';
	import TransactionRow from '$lib/components/TransactionRow.svelte';
	import TransactionSheet from '$lib/components/TransactionSheet.svelte';
	import {
		categoryAlerts,
		pace,
		periodSummary,
		spendBuckets,
		spendByCategory
	} from '$lib/compute';
	import { inRange, localDayKey, localMonthKey, periodRange, previousRange, type Period } from '$lib/dates';
	import { formatCentavos, formatSigned } from '$lib/money';
	import { vault } from '$lib/vault.svelte';

	let period = $state<Period>('weekly');
	let transactionSheet = $state<TransactionSheet>();
	let selectedKey = $state<string | null>(null);

	const periods: Array<{ value: Period; label: string }> = [
		{ value: 'weekly', label: 'Weekly' },
		{ value: 'monthly', label: 'Monthly' },
		{ value: 'yearly', label: 'Yearly' }
	];

	const now = new Date();
	let range = $derived(periodRange(period, now));
	let summary = $derived(periodSummary(vault.transactions, range));
	let previous = $derived(periodSummary(vault.transactions, previousRange(period, now)));
	let buckets = $derived(spendBuckets(vault.transactions, period, now));
	let maxBucket = $derived(Math.max(...buckets.map((b) => b.spent_centavos), 1));
	let currentKey = $derived(period === 'weekly' ? localDayKey(now) : localMonthKey(now));
	let selectedBucket = $derived(buckets.find((b) => b.key === selectedKey) ?? null);
	let topBucket = $derived.by(() =>
		buckets.reduce((max, b) => (b.spent_centavos > max.spent_centavos ? b : max), buckets[0])
	);
	let selectionCaption = $derived(
		selectedBucket
			? `${fullBucketLabel(selectedBucket.key)} · ${formatCentavos(selectedBucket.spent_centavos)}`
			: ''
	);

	/** 2-letter weekday for the weekly chart's x-axis (compute.ts only gives single letters). */
	function weekdayShort(key: string): string {
		const [y, m, d] = key.split('-').map(Number);
		return new Date(y, m - 1, d).toLocaleDateString('en-PH', { weekday: 'short' }).slice(0, 2);
	}

	/** Full weekday (weekly) or full month + year (monthly/yearly) for the tap caption and takeaway. */
	function fullBucketLabel(key: string): string {
		if (period === 'weekly') {
			const [y, m, d] = key.split('-').map(Number);
			return new Date(y, m - 1, d).toLocaleDateString('en-PH', { weekday: 'long' });
		}
		const [y, m] = key.split('-').map(Number);
		return new Date(y, m - 1, 1).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
	}
	let categories = $derived(spendByCategory(vault.transactions, vault.categories, range));
	let alerts = $derived(period === 'weekly' ? categoryAlerts(vault.transactions, vault.categories, now) : []);
	let alertIds = $derived(new Set(alerts.map((a) => a.category.id)));
	let weekPace = $derived(
		pace(vault.transactions, vault.settings?.weekly_budget_target_centavos ?? 0, now)
	);
	let inPeriod = $derived(vault.transactions.filter((t) => inRange(t.occurred_at, range)));
	let pendingIds = $derived(new Set(vault.pending.map((p) => p.transaction.id)));

	let spentDelta = $derived.by(() => {
		if (previous.spent_centavos === 0) return null;
		return (summary.spent_centavos - previous.spent_centavos) / previous.spent_centavos;
	});
	const previousLabel = { weekly: 'last week', monthly: 'last month', yearly: 'last year' } as const;

	const LIST_CAP = 50;
</script>

<svelte:head>
	<title>Dashboard — Aquryu Vault</title>
</svelte:head>

<div class="flex flex-col gap-stack-lg pt-stack-md">
	<!-- Period tabs -->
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
		<div class="h-40 animate-pulse rounded-md bg-surface-container-high"></div>
	{:else}
		<!-- Summary -->
		<section
			class="rounded-md bg-surface-container-lowest p-6 shadow-card"
			aria-label="Period summary"
		>
			<div class="mb-6 text-center">
				<p class="mb-1 text-label-lg text-on-surface-variant">Net position</p>
				<h2
					class="text-hero-currency-mobile {summary.net_centavos < 0
						? 'text-on-background'
						: 'text-primary'}"
				>
					{summary.net_centavos > 0 ? '+' : ''}{formatCentavos(summary.net_centavos)}
				</h2>
				{#if period === 'weekly'}
					<div class="mt-2 flex items-center justify-center gap-2">
						<StatusChip status={weekPace.status} />
						{#if weekPace.status !== 'on-track'}
							<span class="text-label-sm text-on-surface-variant">
								projecting {formatCentavos(weekPace.projected_centavos)} by Sunday
							</span>
						{/if}
					</div>
				{/if}
			</div>
			<div class="flex items-center justify-between border-t border-outline-variant pt-4">
				<div class="flex flex-col">
					<span class="mb-1 text-label-sm text-on-surface-variant">Income</span>
					<span class="text-headline-md font-semibold text-status-on-track">
						{formatCentavos(summary.income_centavos)}
					</span>
				</div>
				<div class="h-8 w-px bg-outline-variant"></div>
				<div class="flex flex-col text-right">
					<span class="mb-1 text-label-sm text-on-surface-variant">Spent</span>
					<span class="text-headline-md font-semibold text-on-background">
						{formatCentavos(summary.spent_centavos)}
					</span>
				</div>
			</div>
			<p class="mt-3 text-center text-label-sm text-on-surface-variant">
				{#if spentDelta === null}
					Nothing to compare with {previousLabel[period]} yet
				{:else}
					Spending {spentDelta >= 0 ? 'up' : 'down'} {Math.abs(Math.round(spentDelta * 100))}%
					vs {previousLabel[period]} ({formatCentavos(previous.spent_centavos)})
				{/if}
			</p>
		</section>

		<!-- Chart + categories -->
		<div class="grid grid-cols-1 gap-stack-md md:grid-cols-2">
			<section
				class="flex h-full flex-col rounded-md bg-surface-container-lowest p-5 shadow-card"
				aria-label="Spending activity"
			>
				<h3 class="mb-4 text-label-lg text-on-surface-variant">Activity</h3>
				{#if summary.spent_centavos === 0}
					<p class="my-auto text-center text-label-sm text-on-surface-variant">
						No spending this {period.replace('ly', '')} yet
					</p>
				{:else}
					<div class="mt-auto flex flex-col gap-1">
						<p class="text-center text-label-sm text-on-surface-variant">
							{selectionCaption || ' '}
						</p>
						<div class="flex h-32 flex-1 items-end justify-between gap-1.5">
							{#each buckets as bucket (bucket.key)}
								{@const height = Math.round((bucket.spent_centavos / maxBucket) * 100)}
								{@const active = bucket.key === currentKey}
								<button
									type="button"
									class="flex min-w-0 flex-1 flex-col items-center gap-2 border-0 bg-transparent p-0"
									aria-label="{fullBucketLabel(bucket.key)}: {formatCentavos(bucket.spent_centavos)}"
									aria-pressed={selectedKey === bucket.key}
									onclick={() => (selectedKey = selectedKey === bucket.key ? null : bucket.key)}
								>
									<div
										class="relative flex h-24 w-full items-end justify-center overflow-hidden rounded-full bg-surface-container-high"
									>
										<div
											class="w-full rounded-full {active ? 'bg-primary' : 'bg-secondary-fixed-dim'}"
											style="height: {bucket.spent_centavos > 0 ? Math.max(height, 6) : 0}%"
										></div>
									</div>
									<span
										class="text-label-sm {active
											? 'font-bold text-primary'
											: 'text-on-surface-variant'}"
									>
										{period === 'weekly' ? weekdayShort(bucket.key) : bucket.label}
									</span>
								</button>
							{/each}
						</div>
					</div>
					{#if topBucket.spent_centavos > 0}
						<p class="mt-3 text-label-sm text-on-surface-variant">
							You spent the most on {fullBucketLabel(topBucket.key)} — {formatCentavos(
								topBucket.spent_centavos
							)}.
						</p>
					{/if}
				{/if}
			</section>

			<section
				class="flex h-full flex-col rounded-md bg-surface-container-lowest p-5 shadow-card"
				aria-label="Top categories"
			>
				<h3 class="mb-4 text-label-lg text-on-surface-variant">Top categories</h3>
				{#if categories.length === 0}
					<p class="my-auto text-center text-label-sm text-on-surface-variant">
						Log an expense and the breakdown appears here
					</p>
				{:else}
					<div class="space-y-4">
						{#each categories.slice(0, 5) as row (row.category?.id ?? 'uncategorized')}
							{@const hot = row.category ? alertIds.has(row.category.id) : false}
							<div class="flex flex-col gap-1">
								<div class="flex items-center justify-between gap-2">
									<div class="flex min-w-0 items-center gap-2">
										<span
											class="material-symbols-outlined text-sm {hot
												? 'text-status-trending-over'
												: 'text-secondary'}"
											style="font-variation-settings: 'FILL' 1"
										>
											{row.category?.icon ?? 'category'}
										</span>
										<span class="truncate text-body-md">{row.category?.name ?? 'Uncategorized'}</span>
										{#if hot}
											<span
												class="whitespace-nowrap rounded-full bg-status-trending-over/10 px-2 py-0.5 text-label-sm text-status-trending-over"
											>
												hotter than usual
											</span>
										{/if}
									</div>
									<span class="shrink-0 text-label-lg font-semibold text-on-background">
										{formatCentavos(row.spent_centavos)}
									</span>
								</div>
								<div class="h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high">
									<div
										class="h-full rounded-full {hot
											? 'bg-status-trending-over'
											: 'bg-secondary'}"
										style="width: {Math.max(Math.round(row.share * 100), 2)}%"
									></div>
								</div>
							</div>
						{/each}
					</div>
				{/if}
			</section>
		</div>

		<!-- Transactions -->
		<section class="pb-8" aria-label="Transactions">
			<h3 class="mb-4 text-label-lg text-on-surface-variant">Transactions</h3>
			{#if inPeriod.length === 0}
				<p class="text-body-md text-on-surface-variant">
					Nothing logged this {period.replace('ly', '')} yet.
				</p>
			{:else}
				<div
					class="overflow-hidden rounded-md border border-surface-container-high bg-surface-container-lowest shadow-card"
				>
					{#each inPeriod.slice(0, LIST_CAP) as transaction, i (transaction.id)}
						{#if i > 0}
							<div class="border-t border-surface-container-high"></div>
						{/if}
						<TransactionRow
							{transaction}
							accounts={vault.accounts}
							categories={vault.categories}
							pending={pendingIds.has(transaction.id)}
							onopen={() => transactionSheet?.openFor(transaction)}
						/>
					{/each}
				</div>
				{#if inPeriod.length > LIST_CAP}
					<p class="mt-2 text-center text-label-sm text-on-surface-variant">
						Showing the latest {LIST_CAP} of {inPeriod.length}
					</p>
				{/if}
			{/if}
		</section>
	{/if}
</div>

<TransactionSheet bind:this={transactionSheet} />
