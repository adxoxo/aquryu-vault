<script lang="ts">
	import AccountSheet from '$lib/components/AccountSheet.svelte';
	import { accountBalance } from '$lib/compute';
	import { formatCentavos } from '$lib/money';
	import type { Account } from '$lib/types';
	import { vault } from '$lib/vault.svelte';
	import { walletStyle } from '$lib/wallets';

	let accountSheet = $state<AccountSheet>();

	let archived = $derived(vault.accounts.filter((a) => a.is_archived));

	const typeLabels = { ewallet: 'E-wallet', bank: 'Bank', cash: 'Cash' } as const;

	function openAdd() {
		accountSheet?.openFor(null);
	}

	function openEdit(account: Account) {
		accountSheet?.openFor(account);
	}
</script>

<svelte:head>
	<title>Wallets — Aquryu Vault</title>
</svelte:head>

<div class="flex flex-col gap-stack-md pt-stack-md">
	<div class="flex items-center justify-between pt-4">
		<h2 class="text-headline-md text-on-background">Wallets</h2>
		<button
			type="button"
			class="flex items-center gap-1 rounded-full bg-primary px-4 py-2 text-label-lg text-on-primary transition-all hover:opacity-90 active:scale-95"
			onclick={openAdd}
		>
			<span class="material-symbols-outlined text-[20px]">add</span>
			add wallet
		</button>
	</div>

	{#if vault.loading}
		<div class="h-24 animate-pulse rounded-md bg-surface-container-high"></div>
		<div class="h-24 animate-pulse rounded-md bg-surface-container-high"></div>
	{:else if vault.activeAccounts.length === 0}
		<div
			class="flex flex-col items-center gap-3 rounded-md border border-dashed border-outline-variant p-8 text-center"
		>
			<span class="material-symbols-outlined text-4xl text-on-surface-variant">
				account_balance_wallet
			</span>
			<p class="text-body-md text-on-surface">No wallets yet</p>
			<p class="max-w-xs text-label-sm text-on-surface-variant">
				Add each place your money lives — GCash, Maya, a bank, cash on hand — with its current
				balance. Logging keeps them all up to date from there.
			</p>
		</div>
	{:else}
		<div class="flex flex-col gap-3">
			{#each vault.activeAccounts as account (account.id)}
				{@const style = walletStyle(account.name)}
				<button
					type="button"
					class="flex items-center justify-between rounded-md border bg-surface-container-lowest p-4 text-left transition-colors hover:bg-surface-container-low {style.border} {style.shadow}"
					onclick={() => openEdit(account)}
				>
					<div class="flex min-w-0 items-center gap-3">
						<span class="block h-2.5 w-2.5 shrink-0 rounded-full {style.dot}"></span>
						<div class="min-w-0">
							<p class="flex items-center gap-1.5 truncate text-body-md font-semibold text-on-surface">
								{account.name}
								{#if account.is_default}
									<span
										class="material-symbols-outlined text-[16px] text-status-trending-over"
										style="font-variation-settings: 'FILL' 1"
										aria-label="Default wallet"
									>
										star
									</span>
								{/if}
							</p>
							<p class="text-label-sm text-on-surface-variant">{typeLabels[account.type]}</p>
						</div>
					</div>
					<p class="shrink-0 text-headline-md text-on-surface">
						{formatCentavos(accountBalance(account, vault.transactions))}
					</p>
				</button>
			{/each}
		</div>
	{/if}

	{#if archived.length > 0}
		<details class="pt-2">
			<summary class="cursor-pointer text-label-lg text-on-surface-variant">
				Archived ({archived.length})
			</summary>
			<div class="mt-3 flex flex-col gap-3">
				{#each archived as account (account.id)}
					<button
						type="button"
						class="flex items-center justify-between rounded-md border border-outline-variant bg-surface-container-low p-4 text-left opacity-70 transition-opacity hover:opacity-100"
						onclick={() => openEdit(account)}
					>
						<p class="text-body-md text-on-surface">{account.name}</p>
						<p class="text-label-lg text-on-surface-variant">
							{formatCentavos(accountBalance(account, vault.transactions))}
						</p>
					</button>
				{/each}
			</div>
		</details>
	{/if}

	<p class="pb-8 text-label-sm text-on-surface-variant">
		A wallet's balance is its starting balance plus everything logged since. Wallets with history
		archive instead of deleting, so old numbers stay right.
	</p>
</div>

<AccountSheet bind:this={accountSheet} />
