<script lang="ts">
	import Sheet from './Sheet.svelte';
	import { localDayKey } from '$lib/dates';
	import { parseAmountToMinorUnits } from '$lib/money';
	import { friendlyError, planner } from '$lib/planner.svelte';
	import { toaster } from '$lib/toast.svelte';
	import { vault } from '$lib/vault.svelte';
	import type {
		Cadence,
		CurrencyCode,
		PlannedExpense,
		PlannedExpenseKind,
		PlannedExpenseType
	} from '$lib/types';

	let open = $state(false);
	let expense = $state<PlannedExpense | null>(null);
	let name = $state('');
	let amountInput = $state('');
	let currency = $state<CurrencyCode>('PHP');
	let type = $state<PlannedExpenseType>('recurring');
	let kind = $state<PlannedExpenseKind>('bill');
	let frequency = $state<Cadence>('monthly');
	let dueDate = $state('');
	let monthsInput = $state('');
	let saving = $state(false);
	let removing = $state(false);

	const kinds: Array<{ value: PlannedExpenseKind; label: string; icon: string }> = [
		{ value: 'bill', label: 'Bill', icon: 'receipt_long' },
		{ value: 'subscription', label: 'Subscription', icon: 'event_repeat' },
		{ value: 'debt', label: 'Debt', icon: 'money_off' }
	];

	const currencies: CurrencyCode[] = ['PHP', 'USD'];

	const cadences: Array<{ value: Cadence; label: string }> = [
		{ value: 'weekly', label: 'Weekly' },
		{ value: 'monthly', label: 'Monthly' },
		{ value: 'yearly', label: 'Yearly' }
	];

	/** Open blank (add) or prefilled with an expense (edit). */
	export function openFor(target: PlannedExpense | null) {
		expense = target;
		name = target?.name ?? '';
		const minor = target?.amount_minor ?? null;
		amountInput =
			minor === null ? '' : minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
		currency = target?.currency ?? 'PHP';
		type = target?.type ?? 'recurring';
		kind = target?.kind ?? 'bill';
		frequency = target?.frequency ?? 'monthly';
		dueDate = target?.due_date ?? localDayKey(new Date());
		monthsInput = target?.months_remaining === null ? '' : String(target?.months_remaining ?? '');
		saving = false;
		removing = false;
		open = true;
	}

	let parsedAmount = $derived(parseAmountToMinorUnits(amountInput));
	let parsedMonths = $derived(
		monthsInput.trim() === '' ? null : /^\d{1,3}$/.test(monthsInput.trim()) ? Number(monthsInput) : NaN
	);
	let valid = $derived(
		name.trim().length > 0 &&
			parsedAmount !== null &&
			!Number.isNaN(parsedMonths) &&
			(type === 'recurring' || /^\d{4}-\d{2}-\d{2}$/.test(dueDate))
	);

	async function save() {
		if (!valid || saving) return;
		saving = true;
		try {
			// The schema keeps these mutually exclusive: a recurring row carries a
			// frequency, a one_time row carries a due date.
			const row = {
				name: name.trim(),
				amount_minor: parsedAmount as number,
				currency,
				type,
				kind,
				frequency: type === 'recurring' ? frequency : null,
				due_date: type === 'one_time' ? dueDate : null,
				months_remaining: kind === 'debt' ? parsedMonths : null
			};
			if (expense) {
				await planner.updatePlannedExpense(expense.id, row);
				toaster.show(`${row.name} updated`);
			} else {
				await planner.addPlannedExpense(row);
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
		if (!expense || removing) return;
		removing = true;
		try {
			await planner.removePlannedExpense(expense.id);
			toaster.show(`${expense.name} removed`);
			open = false;
		} catch (e) {
			toaster.show(friendlyError(e), 'error');
		} finally {
			removing = false;
		}
	}
</script>

<Sheet bind:open label={expense ? 'Edit planned cost' : 'Add planned cost'}>
	<div class="flex flex-col gap-stack-md p-margin-mobile pb-safe">
		<div class="flex items-center justify-between">
			<h2 class="text-headline-md text-on-surface">{expense ? 'Edit cost' : 'Add cost'}</h2>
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
			<label for="cost-name" class="text-label-lg text-on-surface">Name</label>
			<input
				id="cost-name"
				type="text"
				bind:value={name}
				placeholder="Electricity + internet"
				maxlength="60"
				class="w-full rounded-lg border border-outline-variant bg-surface-container-low px-4 py-3 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
			/>
		</div>

		<div class="flex flex-col gap-1.5">
			<label for="cost-amount" class="text-label-lg text-on-surface">Amount</label>
			<div class="flex gap-2">
				<div class="relative flex-1">
					<span
						class="absolute left-4 top-1/2 -translate-y-1/2 text-body-md text-on-surface-variant"
					>
						{currency === 'USD' ? '$' : '₱'}
					</span>
					<input
						id="cost-amount"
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
		</div>

		<fieldset class="flex flex-col gap-1.5">
			<legend class="mb-1.5 text-label-lg text-on-surface">What kind</legend>
			<div class="flex gap-2">
				{#each kinds as option (option.value)}
					<button
						type="button"
						aria-pressed={kind === option.value}
						class="flex flex-1 flex-col items-center gap-1 rounded-lg border p-3 transition-colors {kind ===
						option.value
							? 'border-primary bg-primary/5 text-primary'
							: 'border-outline-variant text-on-surface-variant hover:bg-surface-container-low'}"
						onclick={() => (kind = option.value)}
					>
						<span class="material-symbols-outlined">{option.icon}</span>
						<span class="text-label-sm">{option.label}</span>
					</button>
				{/each}
			</div>
			<p class="text-label-sm text-on-surface-variant">
				Bills and subscriptions share one weekly line. Debt gets its own.
			</p>
		</fieldset>

		<fieldset class="flex flex-col gap-1.5">
			<legend class="mb-1.5 text-label-lg text-on-surface">Repeats or one payment</legend>
			<div class="flex gap-2">
				<button
					type="button"
					aria-pressed={type === 'recurring'}
					class="flex-1 rounded-lg border p-3 text-label-sm transition-colors {type === 'recurring'
						? 'border-primary bg-primary/5 text-primary'
						: 'border-outline-variant text-on-surface-variant hover:bg-surface-container-low'}"
					onclick={() => (type = 'recurring')}
				>
					Repeats
				</button>
				<button
					type="button"
					aria-pressed={type === 'one_time'}
					class="flex-1 rounded-lg border p-3 text-label-sm transition-colors {type === 'one_time'
						? 'border-primary bg-primary/5 text-primary'
						: 'border-outline-variant text-on-surface-variant hover:bg-surface-container-low'}"
					onclick={() => (type = 'one_time')}
				>
					One payment
				</button>
			</div>
		</fieldset>

		{#if type === 'recurring'}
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
		{:else}
			<div class="flex flex-col gap-1.5">
				<label for="cost-due" class="text-label-lg text-on-surface">Due date</label>
				<input
					id="cost-due"
					type="date"
					bind:value={dueDate}
					class="w-full rounded-lg border border-outline-variant bg-surface-container-low px-4 py-3 text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
				/>
				<p class="text-label-sm text-on-surface-variant">
					Counted in the month it falls in, and spread over the weeks left until then.
				</p>
			</div>
		{/if}

		{#if kind === 'debt'}
			<div class="flex flex-col gap-1.5">
				<label for="cost-months" class="text-label-lg text-on-surface">
					Months left <span class="text-on-surface-variant">(optional)</span>
				</label>
				<input
					id="cost-months"
					type="text"
					inputmode="numeric"
					bind:value={monthsInput}
					placeholder="7"
					class="w-full rounded-lg border border-outline-variant bg-surface-container-low px-4 py-3 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
				/>
				<p class="text-label-sm text-on-surface-variant">
					The plan notes what frees up when this ends.
				</p>
			</div>
		{/if}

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
			{saving ? 'saving…' : expense ? 'save changes' : 'add cost'}
		</button>

		{#if expense}
			<button
				type="button"
				disabled={removing || !vault.online}
				class="w-full rounded-lg py-3 text-label-lg text-error transition-colors hover:bg-error-container/40 disabled:opacity-40"
				onclick={remove}
			>
				{removing ? 'removing…' : 'remove cost'}
			</button>
		{/if}
	</div>
</Sheet>
