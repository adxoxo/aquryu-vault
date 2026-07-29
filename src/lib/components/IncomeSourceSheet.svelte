<script lang="ts">
	import Sheet from './Sheet.svelte';
	import { parseAmountToMinorUnits } from '$lib/money';
	import { friendlyError, planner } from '$lib/planner.svelte';
	import { toaster } from '$lib/toast.svelte';
	import { vault } from '$lib/vault.svelte';
	import type { Cadence, CurrencyCode, IncomeSource, Reliability } from '$lib/types';

	let open = $state(false);
	let source = $state<IncomeSource | null>(null);
	let name = $state('');
	let amountInput = $state('');
	let currency = $state<CurrencyCode>('PHP');
	let frequency = $state<Cadence>('monthly');
	let reliability = $state<Reliability>('confirmed');
	let payoutSchedule = $state('');
	let notes = $state('');
	let saving = $state(false);
	let removing = $state(false);

	const currencies: CurrencyCode[] = ['PHP', 'USD'];

	const cadences: Array<{ value: Cadence; label: string }> = [
		{ value: 'weekly', label: 'Weekly' },
		{ value: 'monthly', label: 'Monthly' },
		{ value: 'yearly', label: 'Yearly' }
	];

	/** Open blank (add) or prefilled with a source (edit). */
	export function openFor(target: IncomeSource | null) {
		source = target;
		name = target?.name ?? '';
		const minor = target?.amount_minor ?? null;
		amountInput =
			minor === null ? '' : minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
		currency = target?.currency ?? 'PHP';
		frequency = target?.frequency ?? 'monthly';
		reliability = target?.reliability ?? 'confirmed';
		payoutSchedule = target?.payout_schedule ?? '';
		notes = target?.notes ?? '';
		saving = false;
		removing = false;
		open = true;
	}

	let parsedAmount = $derived(parseAmountToMinorUnits(amountInput));
	let valid = $derived(name.trim().length > 0 && parsedAmount !== null);

	async function save() {
		if (!valid || saving) return;
		saving = true;
		try {
			const row = {
				name: name.trim(),
				amount_minor: parsedAmount as number,
				currency,
				frequency,
				reliability,
				payout_schedule: payoutSchedule.trim() || null,
				notes: notes.trim() || null
			};
			if (source) {
				await planner.updateIncomeSource(source.id, row);
				toaster.show(`${row.name} updated`);
			} else {
				await planner.addIncomeSource(row);
				toaster.show(`${row.name} added`);
			}
			open = false;
		} catch (e) {
			toaster.show(friendlyError(e), 'error');
		} finally {
			saving = false;
		}
	}

	async function remove() {
		if (!source || removing) return;
		removing = true;
		try {
			await planner.removeIncomeSource(source.id);
			toaster.show(`${source.name} removed`);
			open = false;
		} catch (e) {
			toaster.show(friendlyError(e), 'error');
		} finally {
			removing = false;
		}
	}
</script>

<Sheet bind:open label={source ? 'Edit income source' : 'Add income source'}>
	<div class="flex flex-col gap-stack-md p-margin-mobile pb-safe">
		<div class="flex items-center justify-between">
			<h2 class="text-headline-md text-on-surface">
				{source ? 'Edit income' : 'Add income'}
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

		<div class="flex flex-col gap-1.5">
			<label for="income-name" class="text-label-lg text-on-surface">Name</label>
			<input
				id="income-name"
				type="text"
				bind:value={name}
				placeholder="Main job"
				maxlength="60"
				class="w-full rounded-lg border border-outline-variant bg-surface-container-low px-4 py-3 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
			/>
		</div>

		<div class="flex flex-col gap-1.5">
			<label for="income-amount" class="text-label-lg text-on-surface">Amount</label>
			<div class="flex gap-2">
				<div class="relative flex-1">
					<span
						class="absolute left-4 top-1/2 -translate-y-1/2 text-body-md text-on-surface-variant"
					>
						{currency === 'USD' ? '$' : '₱'}
					</span>
					<input
						id="income-amount"
						type="text"
						inputmode="decimal"
						bind:value={amountInput}
						placeholder="0"
						class="w-full rounded-lg border border-outline-variant bg-surface-container-low py-3 pl-9 pr-4 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
					/>
				</div>
				<div class="flex rounded-full bg-surface-container-low p-1" role="group" aria-label="Currency">
					{#each currencies as option (option)}
						<button
							type="button"
							class="rounded-full px-3 py-1 text-label-lg transition-colors {currency === option
								? 'bg-surface-container-lowest text-primary shadow-header'
								: 'text-on-surface-variant'}"
							onclick={() => (currency = option)}
						>
							{option}
						</button>
					{/each}
				</div>
			</div>
			{#if currency === 'USD'}
				<p class="text-label-sm text-on-surface-variant">
					Converted at the stored USD to PHP rate every time the plan is computed.
				</p>
			{/if}
		</div>

		<fieldset class="flex flex-col gap-1.5">
			<legend class="mb-1.5 text-label-lg text-on-surface">How often</legend>
			<div class="flex gap-2">
				{#each cadences as option (option.value)}
					<button
						type="button"
						aria-pressed={frequency === option.value}
						class="flex-1 rounded-lg border p-3 text-label-sm transition-colors {frequency ===
						option.value
							? 'border-primary bg-primary/5 text-primary'
							: 'border-outline-variant text-on-surface-variant hover:bg-surface-container-low'}"
						onclick={() => (frequency = option.value)}
					>
						{option.label}
					</button>
				{/each}
			</div>
		</fieldset>

		<fieldset class="flex flex-col gap-1.5">
			<legend class="mb-1.5 text-label-lg text-on-surface">How reliable</legend>
			<div class="flex gap-2">
				<button
					type="button"
					aria-pressed={reliability === 'confirmed'}
					class="flex-1 rounded-lg border p-3 text-label-sm transition-colors {reliability ===
					'confirmed'
						? 'border-primary bg-primary/5 text-primary'
						: 'border-outline-variant text-on-surface-variant hover:bg-surface-container-low'}"
					onclick={() => (reliability = 'confirmed')}
				>
					Confirmed
				</button>
				<button
					type="button"
					aria-pressed={reliability === 'uncertain'}
					class="flex-1 rounded-lg border p-3 text-label-sm transition-colors {reliability ===
					'uncertain'
						? 'border-primary bg-primary/5 text-primary'
						: 'border-outline-variant text-on-surface-variant hover:bg-surface-container-low'}"
					onclick={() => (reliability = 'uncertain')}
				>
					Uncertain
				</button>
			</div>
			<p class="text-label-sm text-on-surface-variant">
				{reliability === 'confirmed'
					? 'Recurring and contractually stable. The weekly budget is built on this.'
					: 'A trial, a one-off, or anything that might not land. It funds the emergency fund and goals only, never a fixed cost.'}
			</p>
		</fieldset>

		<div class="flex flex-col gap-1.5">
			<label for="income-schedule" class="text-label-lg text-on-surface">
				Payout schedule <span class="text-on-surface-variant">(optional)</span>
			</label>
			<input
				id="income-schedule"
				type="text"
				bind:value={payoutSchedule}
				placeholder="every Friday"
				maxlength="60"
				class="w-full rounded-lg border border-outline-variant bg-surface-container-low px-4 py-3 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
			/>
		</div>

		<div class="flex flex-col gap-1.5">
			<label for="income-notes" class="text-label-lg text-on-surface">
				Note <span class="text-on-surface-variant">(optional)</span>
			</label>
			<input
				id="income-notes"
				type="text"
				bind:value={notes}
				placeholder="may become $1,200 if retained"
				maxlength="120"
				class="w-full rounded-lg border border-outline-variant bg-surface-container-low px-4 py-3 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
			/>
		</div>

		{#if !vault.online}
			<p class="text-label-sm text-on-surface-variant">
				The plan needs a connection to save. Logging still works offline.
			</p>
		{/if}

		<button
			type="button"
			disabled={!valid || saving || !vault.online}
			class="w-full rounded-lg bg-primary py-4 text-label-lg text-on-primary transition-all hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
			onclick={save}
		>
			{saving ? 'saving…' : source ? 'save changes' : 'add income'}
		</button>

		{#if source}
			<button
				type="button"
				disabled={removing || !vault.online}
				class="w-full rounded-lg py-3 text-label-lg text-error transition-colors hover:bg-error-container/40 disabled:opacity-40"
				onclick={remove}
			>
				{removing ? 'removing…' : 'remove income source'}
			</button>
		{/if}
	</div>
</Sheet>
