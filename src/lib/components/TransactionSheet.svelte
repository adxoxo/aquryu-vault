<script lang="ts">
	import Sheet from './Sheet.svelte';
	import { formatOccurred } from '$lib/dates';
	import { formatCentavos } from '$lib/money';
	import { toaster } from '$lib/toast.svelte';
	import type { Transaction } from '$lib/types';
	import { vault } from '$lib/vault.svelte';

	let open = $state(false);
	let transaction = $state<Transaction | null>(null);
	let armed = $state(false);
	let deleting = $state(false);

	export function openFor(target: Transaction) {
		transaction = target;
		armed = false;
		deleting = false;
		open = true;
	}

	let account = $derived(vault.accounts.find((a) => a.id === transaction?.account_id));
	let destination = $derived(
		vault.accounts.find((a) => a.id === transaction?.destination_account_id)
	);
	let category = $derived(vault.categories.find((c) => c.id === transaction?.category_id));

	async function remove() {
		const target = transaction;
		if (!target || deleting) return;
		if (!armed) {
			armed = true;
			return;
		}
		deleting = true;
		try {
			await vault.deleteTransaction(target.id);
			toaster.show(`Removed ${formatCentavos(target.amount_centavos)} — balances updated`);
			open = false;
		} catch (e) {
			toaster.show(e instanceof Error ? e.message : 'could not remove the entry', 'error');
			armed = false;
		} finally {
			deleting = false;
		}
	}
</script>

<Sheet bind:open label="Entry details">
	{#if transaction}
		<div class="flex flex-col gap-stack-md p-margin-mobile pb-safe">
			<div class="flex items-center justify-between">
				<h2 class="text-headline-md text-on-surface">
					{transaction.type === 'expense'
						? (category?.name ?? 'Expense')
						: transaction.type === 'income'
							? 'Income'
							: 'Transfer'}
				</h2>
				<button
					type="button"
					aria-label="Close"
					class="flex h-8 w-8 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container"
					onclick={() => (open = false)}
				>
					<span class="material-symbols-outlined text-[20px]">close</span>
				</button>
			</div>

			<div class="flex flex-col items-center gap-1 py-2">
				<p class="text-hero-currency-mobile text-primary">
					{formatCentavos(transaction.amount_centavos)}
				</p>
				{#if transaction.original_amount_usd_cents && transaction.bsp_rate_used}
					<p class="text-label-sm text-on-surface-variant">
						from ${(transaction.original_amount_usd_cents / 100).toLocaleString('en-PH')} at
						₱{transaction.bsp_rate_used} (BSP, {transaction.occurred_at.slice(0, 10)})
					</p>
				{/if}
			</div>

			<div class="flex flex-col gap-2 rounded-md bg-surface-container-low p-4">
				<div class="flex justify-between gap-4">
					<span class="text-label-lg text-on-surface-variant">
						{transaction.type === 'income' ? 'Into' : 'From'}
					</span>
					<span class="text-body-md text-on-surface">{account?.name ?? '—'}</span>
				</div>
				{#if transaction.type === 'transfer'}
					<div class="flex justify-between gap-4">
						<span class="text-label-lg text-on-surface-variant">To</span>
						<span class="text-body-md text-on-surface">{destination?.name ?? '—'}</span>
					</div>
				{/if}
				{#if transaction.note}
					<div class="flex justify-between gap-4">
						<span class="text-label-lg text-on-surface-variant">Note</span>
						<span class="text-right text-body-md text-on-surface">{transaction.note}</span>
					</div>
				{/if}
				<div class="flex justify-between gap-4">
					<span class="text-label-lg text-on-surface-variant">When</span>
					<span class="text-body-md text-on-surface">
						{formatOccurred(transaction.occurred_at)}
					</span>
				</div>
			</div>

			<button
				type="button"
				disabled={deleting}
				class="w-full rounded-lg py-3 text-label-lg transition-colors disabled:opacity-40 {armed
					? 'bg-error text-on-error hover:opacity-90'
					: 'text-error hover:bg-error-container/40'}"
				onclick={remove}
			>
				{deleting ? 'removing…' : armed ? 'tap again to remove this entry' : 'remove entry'}
			</button>
		</div>
	{/if}
</Sheet>
