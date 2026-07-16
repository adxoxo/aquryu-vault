<script lang="ts">
	import LogSheet from '$lib/components/LogSheet.svelte';
	import StatusChip from '$lib/components/StatusChip.svelte';
	import TransactionRow from '$lib/components/TransactionRow.svelte';
	import TransactionSheet from '$lib/components/TransactionSheet.svelte';
	import VoiceCapture from '$lib/components/VoiceCapture.svelte';
	import { accountBalance, pace, totalBalance } from '$lib/compute';
	import { startOfDay } from '$lib/dates';
	import { formatCentavos } from '$lib/money';
	import { toaster } from '$lib/toast.svelte';
	import type { Category, TransactionType } from '$lib/types';
	import { vault } from '$lib/vault.svelte';
	import { walletStyle } from '$lib/wallets';

	let logSheet = $state<LogSheet>();
	let transactionSheet = $state<TransactionSheet>();
	let voiceCapture = $state<VoiceCapture>();

	let total = $derived(totalBalance(vault.accounts, vault.transactions));
	let weekPace = $derived(
		pace(vault.transactions, vault.settings?.weekly_budget_target_centavos ?? 0, new Date())
	);
	let paceBarColor = $derived(
		weekPace.status === 'on-track'
			? 'bg-status-on-track'
			: weekPace.status === 'trending-over'
				? 'bg-status-trending-over'
				: 'bg-status-over-budget'
	);
	let todayTransactions = $derived.by(() => {
		const dayStart = startOfDay(new Date()).getTime();
		return vault.transactions.filter((t) => new Date(t.occurred_at).getTime() >= dayStart);
	});
	let pendingIds = $derived(new Set(vault.pending.map((p) => p.transaction.id)));

	function openSheet(type: TransactionType, category: Category | null = null) {
		if (vault.activeAccounts.length === 0) {
			toaster.show('Add a wallet first — tap manage wallets');
			return;
		}
		logSheet?.openFor(type, category);
	}
</script>

<svelte:head>
	<title>Aquryu Vault</title>
</svelte:head>

<div class="flex flex-col gap-stack-lg pt-stack-md">
	<!-- Hero -->
	<section class="flex flex-col gap-stack-sm pt-4" aria-label="Balance">
		{#if vault.loading}
			<div class="h-12 w-56 animate-pulse rounded-md bg-surface-container-high"></div>
			<div class="mt-2 h-20 animate-pulse rounded-md bg-surface-container-high"></div>
		{:else}
			<div class="flex items-baseline gap-2">
				<h2 class="text-hero-currency-mobile font-bold text-primary sm:text-hero-currency">
					{formatCentavos(total)}
				</h2>
				<span class="text-body-lg text-on-surface-variant">total</span>
			</div>

			<div
				class="mt-2 flex flex-col gap-2 rounded-md border border-surface-container-high bg-surface-container-lowest p-4 shadow-card"
			>
				<div class="flex items-end justify-between gap-2">
					<p class="text-body-md text-on-surface">
						Spent {formatCentavos(weekPace.spent_centavos)} of
						{formatCentavos(weekPace.target_centavos)} this week
					</p>
					<StatusChip status={weekPace.status} />
				</div>
				<div class="h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high">
					<div
						class="h-full rounded-full transition-all {paceBarColor}"
						style="width: {Math.round(weekPace.progress * 100)}%"
					></div>
				</div>
				{#if weekPace.status !== 'on-track'}
					<p class="text-label-sm text-on-surface-variant">
						On this pace the week ends near {formatCentavos(weekPace.projected_centavos)}
					</p>
				{/if}
			</div>
		{/if}
	</section>

	<!-- Wallet chips -->
	<section class="-mx-margin-mobile px-margin-mobile" aria-label="Wallets">
		<div class="no-scrollbar flex snap-x gap-3 overflow-x-auto pb-2">
			{#each vault.activeAccounts as account (account.id)}
				{@const style = walletStyle(account.name)}
				<div
					class="flex w-32 shrink-0 snap-start flex-col gap-1 rounded-lg border bg-surface-container-lowest p-3 {style.border} {style.shadow}"
				>
					<div class="mb-1 h-2 w-2 rounded-full {style.dot}"></div>
					<span class="truncate text-label-sm text-on-surface-variant">{account.name}</span>
					<span class="text-label-lg text-on-surface">
						{formatCentavos(accountBalance(account, vault.transactions))}
					</span>
				</div>
			{/each}
			<a
				href="/accounts"
				class="flex w-32 shrink-0 snap-start flex-col items-start justify-center gap-1 rounded-lg border border-dashed border-outline-variant p-3 text-on-surface-variant transition-colors hover:bg-surface-container-low"
			>
				<span class="material-symbols-outlined">tune</span>
				<span class="text-label-sm">
					{vault.activeAccounts.length === 0 ? 'add a wallet' : 'manage wallets'}
				</span>
			</a>
		</div>
	</section>

	<!-- Quick log grid -->
	<section class="flex flex-col gap-stack-md" aria-label="Quick log">
		<h3 class="text-headline-md text-on-background">Quick log</h3>
		<div class="grid grid-cols-4 gap-3">
			{#each vault.activeCategories as category (category.id)}
				<button
					type="button"
					class="group flex flex-col items-center justify-center gap-2 rounded-md border border-surface-container-high bg-surface-container-lowest p-4 shadow-card transition-all hover:bg-surface-container-low active:scale-95"
					onclick={() => openSheet('expense', category)}
				>
					<div
						class="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-on-primary"
					>
						<span class="material-symbols-outlined">{category.icon}</span>
					</div>
					<span class="truncate text-label-sm text-on-surface">{category.name}</span>
				</button>
			{/each}
			<button
				type="button"
				class="group flex flex-col items-center justify-center gap-2 rounded-md border border-surface-container-high bg-surface-container-lowest p-4 shadow-card transition-all hover:bg-surface-container-low active:scale-95"
				onclick={() => openSheet('income')}
			>
				<div
					class="flex h-10 w-10 items-center justify-center rounded-full bg-status-on-track/10 text-status-on-track transition-colors group-hover:bg-status-on-track group-hover:text-on-primary"
				>
					<span class="material-symbols-outlined">payments</span>
				</div>
				<span class="text-label-sm text-on-surface">Income</span>
			</button>
			<button
				type="button"
				class="group flex flex-col items-center justify-center gap-2 rounded-md border border-surface-container-high bg-surface-container-lowest p-4 shadow-card transition-all hover:bg-surface-container-low active:scale-95"
				onclick={() => openSheet('transfer')}
			>
				<div
					class="flex h-10 w-10 items-center justify-center rounded-full bg-secondary/10 text-secondary transition-colors group-hover:bg-secondary group-hover:text-on-secondary"
				>
					<span class="material-symbols-outlined">swap_horiz</span>
				</div>
				<span class="text-label-sm text-on-surface">Transfer</span>
			</button>
		</div>
	</section>

	<!-- Today -->
	<section class="flex flex-col gap-stack-sm pb-24" aria-label="Today">
		<h3 class="text-label-lg text-on-surface-variant">Today</h3>
		{#if todayTransactions.length === 0}
			<p class="text-body-md text-on-surface-variant">
				Nothing logged yet — tap a category above when money moves.
			</p>
		{:else}
			<div
				class="overflow-hidden rounded-md border border-surface-container-high bg-surface-container-lowest shadow-card"
			>
				{#each todayTransactions as transaction, i (transaction.id)}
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
		{/if}
	</section>
</div>

<!-- Voice log -->
<button
	type="button"
	aria-label="Voice log"
	class="fixed bottom-[calc(72px+1.5rem)] right-margin-mobile z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-on-primary shadow-fab transition-transform hover:scale-105 active:scale-95 md:right-[calc(50vw-360px+1.25rem)]"
	onclick={() => {
		if (vault.activeAccounts.length === 0) {
			toaster.show('Add a wallet first — tap manage wallets');
		} else if (!vault.online) {
			toaster.show('Voice needs a connection — tap a category to log offline');
		} else {
			voiceCapture?.open();
		}
	}}
>
	<span class="material-symbols-outlined text-2xl" style="font-variation-settings: 'FILL' 1">
		mic
	</span>
</button>

<LogSheet bind:this={logSheet} />
<TransactionSheet bind:this={transactionSheet} />
<VoiceCapture bind:this={voiceCapture} onparsed={(draft, transcript) => logSheet?.openForVoice(draft, transcript)} />
