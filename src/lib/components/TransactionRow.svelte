<script lang="ts">
	import { formatOccurred } from '$lib/dates';
	import { formatCentavos, formatSigned } from '$lib/money';
	import type { Account, Category, Transaction } from '$lib/types';

	let {
		transaction,
		accounts,
		categories,
		pending = false,
		onopen
	}: {
		transaction: Transaction;
		accounts: Account[];
		categories: Category[];
		pending?: boolean;
		onopen?: () => void;
	} = $props();

	let account = $derived(accounts.find((a) => a.id === transaction.account_id));
	let destination = $derived(
		accounts.find((a) => a.id === transaction.destination_account_id)
	);
	let category = $derived(categories.find((c) => c.id === transaction.category_id));

	let icon = $derived(
		transaction.type === 'income'
			? 'payments'
			: transaction.type === 'transfer'
				? 'swap_horiz'
				: (category?.icon ?? 'category')
	);
	let iconClasses = $derived(
		transaction.type === 'income'
			? 'bg-status-on-track/10 text-status-on-track'
			: transaction.type === 'transfer'
				? 'bg-secondary/10 text-secondary'
				: 'bg-primary/10 text-primary'
	);
	let title = $derived(
		transaction.note ??
			(transaction.type === 'income'
				? 'Income'
				: transaction.type === 'transfer'
					? 'Transfer'
					: (category?.name ?? 'Expense'))
	);
	let subtitle = $derived.by(() => {
		if (transaction.type === 'transfer') {
			return `${account?.name ?? '?'} → ${destination?.name ?? '?'}`;
		}
		const parts = [category?.name, account?.name].filter(Boolean);
		if (transaction.type === 'income' && transaction.original_amount_usd_cents) {
			parts.unshift(`$${(transaction.original_amount_usd_cents / 100).toLocaleString('en-PH')}`);
		}
		return parts.join(' • ') || account?.name || '';
	});
</script>

{#snippet row()}
	<div class="flex min-w-0 items-center gap-4">
		<div
			class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full {iconClasses}"
		>
			<span class="material-symbols-outlined" style="font-variation-settings: 'FILL' 1">
				{icon}
			</span>
		</div>
		<div class="min-w-0">
			<p class="truncate text-body-md font-semibold text-on-background">{title}</p>
			<p class="truncate text-label-sm text-on-surface-variant">{subtitle}</p>
		</div>
	</div>
	<div class="shrink-0 text-right">
		<p
			class="text-body-md font-semibold {transaction.type === 'income'
				? 'text-status-on-track'
				: 'text-on-background'}"
		>
			{#if transaction.type === 'transfer'}
				{formatCentavos(transaction.amount_centavos)}
			{:else}
				{formatSigned(transaction.amount_centavos, transaction.type === 'income' ? 1 : -1)}
			{/if}
		</p>
		<p class="flex items-center justify-end gap-1 text-label-sm text-on-surface-variant">
			{#if pending}
				<span class="material-symbols-outlined text-[14px]" aria-label="Waiting to sync">
					cloud_upload
				</span>
			{/if}
			{formatOccurred(transaction.occurred_at)}
		</p>
	</div>
{/snippet}

{#if onopen}
	<button
		type="button"
		class="flex w-full items-center justify-between p-4 text-left transition-colors hover:bg-surface-container-low"
		onclick={onopen}
	>
		{@render row()}
	</button>
{:else}
	<div class="flex items-center justify-between p-4">
		{@render row()}
	</div>
{/if}
