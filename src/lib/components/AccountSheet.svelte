<script lang="ts">
	import Sheet from './Sheet.svelte';
	import { formatCentavos, parseAmountToMinorUnits } from '$lib/money';
	import { toaster } from '$lib/toast.svelte';
	import type { Account, AccountType } from '$lib/types';
	import { vault } from '$lib/vault.svelte';

	let open = $state(false);
	let account = $state<Account | null>(null);
	let name = $state('');
	let type = $state<AccountType>('ewallet');
	let balanceInput = $state('');
	let isDefault = $state(false);
	let saving = $state(false);
	let removing = $state(false);

	const types: Array<{ value: AccountType; label: string; icon: string }> = [
		{ value: 'ewallet', label: 'E-wallet', icon: 'smartphone' },
		{ value: 'bank', label: 'Bank', icon: 'account_balance' },
		{ value: 'cash', label: 'Cash', icon: 'payments' }
	];

	/** Open blank (add) or prefilled with an account (edit). */
	export function openFor(target: Account | null) {
		account = target;
		name = target?.name ?? '';
		type = target?.type ?? 'ewallet';
		const cents = target?.starting_balance_centavos ?? null;
		balanceInput =
			cents === null ? '' : cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
		isDefault = target?.is_default ?? vault.activeAccounts.length === 0;
		saving = false;
		removing = false;
		open = true;
	}

	let parsedBalance = $derived(
		balanceInput === '' || balanceInput === '0' ? 0 : parseAmountToMinorUnits(balanceInput)
	);
	let valid = $derived(name.trim().length > 0 && parsedBalance !== null);

	async function save() {
		if (!valid || saving) return;
		saving = true;
		try {
			if (account) {
				await vault.updateAccount(account.id, {
					name: name.trim(),
					type,
					starting_balance_centavos: parsedBalance as number,
					is_default: isDefault
				});
				toaster.show(`${name.trim()} updated`);
			} else {
				await vault.addAccount({
					name: name.trim(),
					type,
					starting_balance_centavos: parsedBalance as number,
					is_default: isDefault
				});
				toaster.show(`${name.trim()} added with ${formatCentavos(parsedBalance as number)}`);
			}
			open = false;
		} catch (e) {
			toaster.show(e instanceof Error ? e.message : 'could not save the wallet', 'error');
		} finally {
			saving = false;
		}
	}

	async function restore() {
		const target = account;
		if (!target || removing) return;
		removing = true;
		try {
			await vault.updateAccount(target.id, { is_archived: false });
			toaster.show(`${target.name} restored`);
			open = false;
		} catch (e) {
			toaster.show(e instanceof Error ? e.message : 'could not restore', 'error');
		} finally {
			removing = false;
		}
	}

	async function remove() {
		if (!account || removing) return;
		removing = true;
		try {
			const result = await vault.removeAccount(account.id);
			toaster.show(
				result === 'deleted'
					? `${account.name} removed`
					: `${account.name} has transactions, so it was archived instead`
			);
			open = false;
		} catch (e) {
			toaster.show(e instanceof Error ? e.message : 'could not remove the wallet', 'error');
		} finally {
			removing = false;
		}
	}
</script>

<Sheet bind:open label={account ? 'Edit wallet' : 'Add wallet'}>
	<div class="flex flex-col gap-stack-md p-margin-mobile pb-safe">
		<div class="flex items-center justify-between">
			<h2 class="text-headline-md text-on-surface">{account ? 'Edit wallet' : 'Add wallet'}</h2>
			<button
				type="button"
				aria-label="Close"
				class="flex h-8 w-8 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container"
				onclick={() => (open = false)}
			>
				<span class="material-symbols-outlined text-[20px]">close</span>
			</button>
		</div>

		<div class="flex flex-col gap-1.5">
			<label for="wallet-name" class="text-label-lg text-on-surface">Name</label>
			<input
				id="wallet-name"
				type="text"
				bind:value={name}
				placeholder="GCash"
				maxlength="40"
				class="w-full rounded-lg border border-outline-variant bg-surface-container-low px-4 py-3 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
			/>
		</div>

		<fieldset class="flex flex-col gap-1.5">
			<legend class="mb-1.5 text-label-lg text-on-surface">Type</legend>
			<div class="flex gap-2">
				{#each types as option (option.value)}
					<button
						type="button"
						aria-pressed={type === option.value}
						class="flex flex-1 flex-col items-center gap-1 rounded-lg border p-3 transition-colors {type ===
						option.value
							? 'border-primary bg-primary/5 text-primary'
							: 'border-outline-variant text-on-surface-variant hover:bg-surface-container-low'}"
						onclick={() => (type = option.value)}
					>
						<span class="material-symbols-outlined">{option.icon}</span>
						<span class="text-label-sm">{option.label}</span>
					</button>
				{/each}
			</div>
		</fieldset>

		<div class="flex flex-col gap-1.5">
			<label for="wallet-balance" class="text-label-lg text-on-surface">
				{account ? 'Starting balance' : 'Current real-world balance'}
			</label>
			<div class="relative">
				<span class="absolute left-4 top-1/2 -translate-y-1/2 text-body-md text-on-surface-variant">
					₱
				</span>
				<input
					id="wallet-balance"
					type="text"
					inputmode="decimal"
					bind:value={balanceInput}
					placeholder="0"
					class="w-full rounded-lg border border-outline-variant bg-surface-container-low py-3 pl-9 pr-4 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
				/>
			</div>
			<p class="text-label-sm text-on-surface-variant">
				{account
					? 'Changing this shifts every balance derived from it.'
					: 'Set once — every log from here on keeps it current.'}
			</p>
		</div>

		<label class="flex items-center gap-3 py-1">
			<input
				type="checkbox"
				bind:checked={isDefault}
				class="h-5 w-5 rounded border-outline-variant text-primary focus:ring-primary"
			/>
			<span class="text-body-md text-on-surface">Use as the default wallet</span>
		</label>

		<button
			type="button"
			disabled={!valid || saving}
			class="w-full rounded-lg bg-primary py-4 text-label-lg text-on-primary transition-all hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
			onclick={save}
		>
			{saving ? 'saving…' : account ? 'save changes' : 'add wallet'}
		</button>

		{#if account?.is_archived}
			<button
				type="button"
				disabled={removing}
				class="w-full rounded-lg py-3 text-label-lg text-secondary transition-colors hover:bg-surface-container-low disabled:opacity-40"
				onclick={restore}
			>
				{removing ? 'restoring…' : 'restore wallet'}
			</button>
		{:else if account}
			<button
				type="button"
				disabled={removing}
				class="w-full rounded-lg py-3 text-label-lg text-error transition-colors hover:bg-error-container/40 disabled:opacity-40"
				onclick={remove}
			>
				{removing ? 'removing…' : 'remove wallet'}
			</button>
		{/if}
	</div>
</Sheet>
