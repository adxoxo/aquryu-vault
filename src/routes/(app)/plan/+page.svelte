<script lang="ts">
	import { onMount } from 'svelte';
	import GoalSheet from '$lib/components/GoalSheet.svelte';
	import IncomeSourceSheet from '$lib/components/IncomeSourceSheet.svelte';
	import PlannedExpenseSheet from '$lib/components/PlannedExpenseSheet.svelte';
	import { formatCentavos } from '$lib/money';
	import { goalTarget, plan } from '$lib/planner';
	import { planner } from '$lib/planner.svelte';
	import type { IncomeSource, PlannedExpense } from '$lib/types';
	import { vault } from '$lib/vault.svelte';

	let incomeSheet = $state<IncomeSourceSheet>();
	let expenseSheet = $state<PlannedExpenseSheet>();
	let goalSheet = $state<GoalSheet>();

	// One timestamp for the whole render: the plan is a snapshot, not a ticker.
	const now = new Date();

	// Once, on mount: load() is idempotent, so coming back to this tab is free.
	onMount(() => {
		void planner.load();
	});

	// Deliberately not gated on vault.settings: a failed first load leaves it null
	// forever while clearing the loading flag, which used to strand this screen on
	// the skeleton with no message and no retry. Every read below has a fallback.
	let ready = $derived(!vault.loading && !planner.loading);
	let loadError = $derived(planner.loadError ?? vault.loadError);
	let empty = $derived(
		planner.incomeSources.length === 0 &&
			planner.plannedExpenses.length === 0 &&
			planner.goals.length === 0
	);

	let result = $derived(
		plan({
			now,
			usd_php_rate: vault.settings?.cached_bsp_rate ?? null,
			income_sources: planner.incomeSources,
			planned_expenses: planner.plannedExpenses,
			goals: planner.goals,
			food_floor_centavos: vault.settings?.weekly_food_floor_centavos ?? 0,
			enjoyment_floor_centavos: vault.settings?.weekly_enjoyment_floor_centavos ?? 0,
			weekly_spending_target_centavos: vault.settings?.weekly_budget_target_centavos ?? 0
		})
	);

	let shortfall = $derived(result.shortfall_centavos > 0);
	/** Converted monthly figure per income source, for the USD rows. */
	let monthlyBySource = $derived(
		new Map(result.income.map((line) => [line.id, line.monthly_centavos]))
	);
	let allocated = $derived(
		result.weekly_budget.bills_and_subscriptions_centavos +
			result.weekly_budget.debt_centavos +
			result.weekly_budget.emergency_fund_centavos +
			result.weekly_budget.goals.reduce((sum, g) => sum + g.weekly_centavos, 0) +
			result.weekly_budget.food_centavos +
			result.weekly_budget.enjoyment_centavos
	);

	const cadenceLabel = { weekly: 'a week', monthly: 'a month', yearly: 'a year' } as const;

	function amountLabel(row: IncomeSource | PlannedExpense): string {
		const symbol = row.currency === 'USD' ? '$' : '₱';
		return formatCentavos(row.amount_minor, symbol);
	}
</script>

<svelte:head>
	<title>Plan — Aquryu Vault</title>
</svelte:head>

{#snippet line(label: string, value: number, note?: string)}
	<div class="flex items-baseline justify-between gap-3 py-2">
		<div class="min-w-0">
			<p class="truncate text-body-md text-on-surface">{label}</p>
			{#if note}
				<p class="text-label-sm text-on-surface-variant">{note}</p>
			{/if}
		</div>
		<p class="shrink-0 text-body-md font-semibold text-on-surface">{formatCentavos(value)}</p>
	</div>
{/snippet}

{#snippet sectionHeader(title: string, action: string, onclick: () => void)}
	<div class="flex items-center justify-between">
		<h3 class="text-label-lg text-on-surface">{title}</h3>
		<button
			type="button"
			class="flex items-center gap-1 rounded-full border border-outline-variant px-3 py-1.5 text-label-sm text-on-surface-variant transition-colors hover:bg-surface-container-low"
			{onclick}
		>
			<span class="material-symbols-outlined text-[18px]">add</span>
			{action}
		</button>
	</div>
{/snippet}

<div class="flex flex-col gap-stack-md pt-stack-md">
	<div class="pt-4">
		<h2 class="text-headline-md text-on-background">Plan</h2>
		<p class="text-label-sm text-on-surface-variant">
			The weekly budget your standing income and costs allow. Pure arithmetic, no guessing.
		</p>
	</div>

	{#if !ready}
		<div class="h-40 animate-pulse rounded-md bg-surface-container-high"></div>
		<div class="h-24 animate-pulse rounded-md bg-surface-container-high"></div>
	{:else if loadError}
		<div class="rounded-md border border-error/40 bg-error-container/40 p-4">
			<p class="text-body-md text-on-error-container">{loadError}</p>
			<button
				type="button"
				class="mt-2 text-label-lg text-primary underline"
				onclick={() => planner.load(true)}
			>
				try again
			</button>
		</div>
	{:else if empty}
		<div
			class="flex flex-col items-center gap-3 rounded-md border border-dashed border-outline-variant p-8 text-center"
		>
			<span class="material-symbols-outlined text-4xl text-on-surface-variant">calculate</span>
			<p class="text-body-md text-on-surface">Nothing to plan with yet</p>
			<p class="max-w-xs text-label-sm text-on-surface-variant">
				Add what comes in, what goes out every month, and what you are saving toward. The weekly
				budget falls out of those three.
			</p>
			<div class="flex flex-wrap justify-center gap-2 pt-2">
				<button
					type="button"
					class="rounded-full bg-primary px-4 py-2 text-label-lg text-on-primary transition-all hover:opacity-90 active:scale-95"
					onclick={() => incomeSheet?.openFor(null)}
				>
					add income
				</button>
				<button
					type="button"
					class="rounded-full border border-outline-variant px-4 py-2 text-label-lg text-on-surface-variant transition-colors hover:bg-surface-container-low"
					onclick={() => expenseSheet?.openFor(null)}
				>
					add a cost
				</button>
				<button
					type="button"
					class="rounded-full border border-outline-variant px-4 py-2 text-label-lg text-on-surface-variant transition-colors hover:bg-surface-container-low"
					onclick={() => goalSheet?.openFor(null)}
				>
					add a goal
				</button>
			</div>
		</div>
	{:else}
		{#if result.warnings.length > 0}
			<div
				class="rounded-md border p-4 {shortfall
					? 'border-status-over-budget/40 bg-status-over-budget/5'
					: 'border-status-trending-over/40 bg-status-trending-over/5'}"
			>
				<div class="mb-2 flex items-center gap-2">
					<span
						class="material-symbols-outlined text-[20px] {shortfall
							? 'text-status-over-budget'
							: 'text-status-trending-over'}"
					>
						{shortfall ? 'error' : 'info'}
					</span>
					<p class="text-label-lg text-on-surface">Worth knowing</p>
				</div>
				<ul class="flex flex-col gap-1.5">
					{#each result.warnings as warning, i (i)}
						<li class="text-label-sm text-on-surface-variant">{warning}</li>
					{/each}
				</ul>
			</div>
		{/if}

		<!-- Weekly budget -->
		<div class="rounded-md bg-surface-container-lowest p-4 shadow-header">
			<p class="text-label-lg text-on-surface">This week</p>
			<p class="mt-1 flex items-baseline gap-1 text-primary">
				<span class="text-headline-lg">
					{formatCentavos(result.net_reliable_weekly_income_centavos)}
				</span>
				<span class="text-label-sm text-on-surface-variant">reliable income a week</span>
			</p>
			{#if result.uncertain_weekly_income_centavos > 0}
				<p class="text-label-sm text-on-surface-variant">
					plus {formatCentavos(result.uncertain_weekly_income_centavos)} uncertain, saving only
				</p>
			{/if}

			<div class="mt-stack-sm divide-y divide-outline-variant/40">
				{@render line(
					'Bills and subscriptions',
					result.weekly_budget.bills_and_subscriptions_centavos
				)}
				{#if result.weekly_budget.debt_centavos > 0}
					{@render line('Debt', result.weekly_budget.debt_centavos)}
				{/if}
				{#if result.weekly_budget.emergency_fund_centavos > 0}
					{@render line(
						'Emergency fund',
						result.weekly_budget.emergency_fund_centavos,
						result.weekly_budget.emergency_fund_from_uncertain_centavos > 0
							? `${formatCentavos(result.weekly_budget.emergency_fund_from_uncertain_centavos)} of it from uncertain income`
							: undefined
					)}
				{/if}
				{#each result.weekly_budget.goals as allocation (allocation.goal.id)}
					{@render line(
						allocation.name,
						allocation.weekly_centavos,
						allocation.from_uncertain_centavos > 0
							? `${formatCentavos(allocation.from_uncertain_centavos)} of it from uncertain income`
							: undefined
					)}
				{/each}
				{@render line('Food', result.weekly_budget.food_centavos)}
				{@render line('Enjoyment', result.weekly_budget.enjoyment_centavos)}
			</div>

			<div class="mt-2 flex items-baseline justify-between border-t border-outline-variant pt-2">
				<p class="text-label-lg text-on-surface">{shortfall ? 'Needed' : 'Allocated'}</p>
				<p class="text-label-lg text-on-surface">{formatCentavos(allocated)}</p>
			</div>
			<p class="mt-1 text-label-sm text-on-surface-variant">
				{#if shortfall}
					That is what the week needs. Reliable income covers {formatCentavos(
						result.net_reliable_weekly_income_centavos
					)}, leaving {formatCentavos(result.shortfall_centavos)} short.
					{#if result.shortfall_covered_by_uncertain_centavos > 0}
						Uncertain income would cover {formatCentavos(
							result.shortfall_covered_by_uncertain_centavos
						)} of the gap if it lands.
					{/if}
				{:else if result.uncertain_weekly_income_centavos > 0}
					{formatCentavos(result.net_reliable_weekly_income_centavos)} reliable plus
					{formatCentavos(allocated - result.net_reliable_weekly_income_centavos)} from uncertain
					income.
				{:else}
					Food and enjoyment floors come from Settings. Nothing here moves money on its own.
				{/if}
			</p>
		</div>

		<!-- Goal projections -->
		{#if result.goal_projections.length > 0}
			<div class="rounded-md bg-surface-container-lowest p-4 shadow-header">
				<p class="text-label-lg text-on-surface">At this rate</p>
				<div class="mt-stack-sm divide-y divide-outline-variant/40">
					{#each result.goal_projections as projection (projection.id)}
						<div class="flex items-baseline justify-between gap-3 py-2">
							<p class="min-w-0 truncate text-body-md text-on-surface">{projection.name}</p>
							{#if projection.weeks_to_target === null}
								<p class="shrink-0 text-label-sm text-status-trending-over">not funded yet</p>
							{:else if projection.weeks_to_target === 0}
								<p class="shrink-0 text-label-sm text-status-on-track">reached</p>
							{:else}
								<p class="shrink-0 text-right">
									<span class="text-body-md font-semibold text-on-surface">
										{projection.weeks_to_target} week{projection.weeks_to_target === 1 ? '' : 's'}
									</span>
									<span class="block text-label-sm text-on-surface-variant">
										{projection.projected_date}
									</span>
									{#if projection.from_uncertain_centavos > 0}
										<span class="block text-label-sm text-status-trending-over">
											if the uncertain income lands
										</span>
									{/if}
								</p>
							{/if}
						</div>
					{/each}
				</div>
			</div>
		{/if}

		<!-- Predicted expense for the period -->
		<div class="rounded-md bg-surface-container-lowest p-4 shadow-header">
			<div class="flex items-baseline justify-between">
				<p class="text-label-lg text-on-surface">Predicted this month</p>
				<p class="text-body-md font-semibold text-on-surface">
					{formatCentavos(result.predicted_total_expense_centavos)}
				</p>
			</div>
			<div class="mt-stack-sm divide-y divide-outline-variant/40">
				{#each result.predicted_breakdown as item (item.id)}
					{@render line(
						item.name,
						item.centavos,
						item.due_date_or_frequency in cadenceLabel
							? cadenceLabel[item.due_date_or_frequency as keyof typeof cadenceLabel]
							: `due ${item.due_date_or_frequency}`
					)}
				{/each}
			</div>
		</div>

		{#if result.subscriptions.length > 0}
			<div class="rounded-md bg-surface-container-lowest p-4 shadow-header">
				<p class="text-label-lg text-on-surface">Subscriptions</p>
				<div class="mt-stack-sm divide-y divide-outline-variant/40">
					{#each result.subscriptions as subscription (subscription.id)}
						{@render line(
							subscription.name,
							subscription.monthly_centavos,
							`${formatCentavos(subscription.weekly_centavos)} a week`
						)}
					{/each}
				</div>
			</div>
		{/if}

		<!-- Income sources -->
		<div class="flex flex-col gap-2">
			{@render sectionHeader('Income', 'add', () => incomeSheet?.openFor(null))}
			{#each planner.incomeSources as source (source.id)}
				<button
					type="button"
					class="flex items-center justify-between gap-3 rounded-md border border-outline-variant bg-surface-container-lowest p-4 text-left transition-colors hover:bg-surface-container-low"
					onclick={() => incomeSheet?.openFor(source)}
				>
					<div class="min-w-0">
						<p class="flex items-center gap-2 truncate text-body-md font-semibold text-on-surface">
							{source.name}
							{#if source.reliability === 'uncertain'}
								<span
									class="shrink-0 rounded-full bg-status-trending-over/10 px-2 py-0.5 text-label-sm text-status-trending-over"
								>
									uncertain
								</span>
							{/if}
						</p>
						<p class="truncate text-label-sm text-on-surface-variant">
							{amountLabel(source)}
							{cadenceLabel[source.frequency]}{source.currency === 'USD' &&
							monthlyBySource.has(source.id)
								? ` · ${formatCentavos(monthlyBySource.get(source.id) as number)} a month`
								: ''}{source.payout_schedule ? ` · ${source.payout_schedule}` : ''}
						</p>
					</div>
					<span class="material-symbols-outlined shrink-0 text-on-surface-variant">
						chevron_right
					</span>
				</button>
			{/each}
		</div>

		<!-- Planned costs -->
		<div class="flex flex-col gap-2">
			{@render sectionHeader('Standing costs', 'add', () => expenseSheet?.openFor(null))}
			{#each planner.plannedExpenses as expense (expense.id)}
				<button
					type="button"
					class="flex items-center justify-between gap-3 rounded-md border border-outline-variant bg-surface-container-lowest p-4 text-left transition-colors hover:bg-surface-container-low"
					onclick={() => expenseSheet?.openFor(expense)}
				>
					<div class="min-w-0">
						<p class="truncate text-body-md font-semibold text-on-surface">{expense.name}</p>
						<p class="truncate text-label-sm text-on-surface-variant">
							{amountLabel(expense)}
							{expense.type === 'recurring'
								? cadenceLabel[expense.frequency ?? 'monthly']
								: `due ${expense.due_date}`} · {expense.kind}{expense.months_remaining
								? ` · ${expense.months_remaining} months left`
								: ''}
						</p>
					</div>
					<span class="material-symbols-outlined shrink-0 text-on-surface-variant">
						chevron_right
					</span>
				</button>
			{/each}
		</div>

		<!-- Goals -->
		<div class="flex flex-col gap-2 pb-stack-md">
			{@render sectionHeader('Goals', 'add', () => goalSheet?.openFor(null))}
			{#each planner.goals as goal (goal.id)}
				{@const target = goalTarget(goal, result.recurring_monthly_centavos)}
				<button
					type="button"
					class="flex items-center justify-between gap-3 rounded-md border border-outline-variant bg-surface-container-lowest p-4 text-left transition-colors hover:bg-surface-container-low"
					onclick={() => goalSheet?.openFor(goal)}
				>
					<div class="min-w-0 flex-1">
						<p class="flex items-center gap-2 truncate text-body-md font-semibold text-on-surface">
							{goal.name}
							{#if goal.kind === 'emergency_fund'}
								<span
									class="shrink-0 rounded-full bg-secondary-fixed px-2 py-0.5 text-label-sm text-on-secondary-fixed"
								>
									emergency
								</span>
							{/if}
						</p>
						<p class="truncate text-label-sm text-on-surface-variant">
							{formatCentavos(goal.saved_centavos)} of {formatCentavos(target)}
							{goal.auto_target ? ' (three months of recurring cost)' : ''}
							{goal.weekly_cap_centavos
								? ` · max ${formatCentavos(goal.weekly_cap_centavos)} a week`
								: ' · takes the whole surplus'}
						</p>
						<div class="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high">
							<div
								class="h-full rounded-full bg-primary"
								style="width: {target > 0
									? Math.min(100, Math.round((goal.saved_centavos / target) * 100))
									: 0}%"
							></div>
						</div>
					</div>
					<span class="material-symbols-outlined shrink-0 text-on-surface-variant">
						chevron_right
					</span>
				</button>
			{/each}
		</div>
	{/if}
</div>

<IncomeSourceSheet bind:this={incomeSheet} />
<PlannedExpenseSheet bind:this={expenseSheet} />
<GoalSheet bind:this={goalSheet} />
