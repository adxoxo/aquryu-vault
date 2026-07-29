<script lang="ts">
	import Sheet from './Sheet.svelte';
	import { parseAmountToMinorUnits } from '$lib/money';
	import { friendlyError, planner } from '$lib/planner.svelte';
	import { toaster } from '$lib/toast.svelte';
	import { vault } from '$lib/vault.svelte';
	import type { Goal, GoalKind } from '$lib/types';

	let open = $state(false);
	let goal = $state<Goal | null>(null);
	let name = $state('');
	let kind = $state<GoalKind>('savings');
	let autoTarget = $state(false);
	let targetInput = $state('');
	let savedInput = $state('');
	let priorityInput = $state('');
	let capInput = $state('');
	let saving = $state(false);
	let removing = $state(false);

	/** Open blank (add) or prefilled with a goal (edit). */
	export function openFor(target: Goal | null) {
		goal = target;
		name = target?.name ?? '';
		kind = target?.kind ?? 'savings';
		autoTarget = target ? target.auto_target !== null : false;
		targetInput = pesos(target?.target_centavos ?? null);
		savedInput = pesos(target?.saved_centavos ?? 0);
		priorityInput = String(target?.priority ?? nextPriority());
		capInput = pesos(target?.weekly_cap_centavos ?? null);
		saving = false;
		removing = false;
		open = true;
	}

	function pesos(centavos: number | null): string {
		if (centavos === null) return '';
		return centavos % 100 === 0 ? String(centavos / 100) : (centavos / 100).toFixed(2);
	}

	function nextPriority(): number {
		return planner.goals.reduce((max, g) => Math.max(max, g.priority), 0) + 1;
	}

	// An emergency fund can derive its target from the recurring cost; every
	// other goal needs a number, which is what the schema enforces too.
	let derivesTarget = $derived(kind === 'emergency_fund' && autoTarget);
	let parsedTarget = $derived(parseAmountToMinorUnits(targetInput));
	let parsedSaved = $derived(
		savedInput.trim() === '' || savedInput.trim() === '0'
			? 0
			: parseAmountToMinorUnits(savedInput)
	);
	let parsedPriority = $derived(
		/^\d{1,3}$/.test(priorityInput.trim()) ? Number(priorityInput) : null
	);
	// Empty cap means "take the whole surplus"; a bad number is not the same as
	// empty, so it blocks saving instead of silently clearing the cap.
	let parsedCap = $derived(
		capInput.trim() === '' ? null : (parseAmountToMinorUnits(capInput) ?? NaN)
	);
	let valid = $derived(
		name.trim().length > 0 &&
			parsedSaved !== null &&
			parsedPriority !== null &&
			!Number.isNaN(parsedCap) &&
			(derivesTarget || parsedTarget !== null)
	);

	async function save() {
		if (!valid || saving) return;
		saving = true;
		try {
			const row = {
				name: name.trim(),
				kind,
				target_centavos: derivesTarget ? null : (parsedTarget as number),
				saved_centavos: parsedSaved as number,
				priority: parsedPriority as number,
				weekly_cap_centavos: parsedCap,
				auto_target: derivesTarget ? ('3_months_recurring' as const) : null
			};
			if (goal) {
				await planner.updateGoal(goal.id, row);
				toaster.show(`${row.name} updated`);
			} else {
				await planner.addGoal(row);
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
		if (!goal || removing) return;
		removing = true;
		try {
			await planner.removeGoal(goal.id);
			toaster.show(`${goal.name} removed`);
			open = false;
		} catch (e) {
			toaster.show(friendlyError(e), 'error');
		} finally {
			removing = false;
		}
	}
</script>

<Sheet bind:open label={goal ? 'Edit goal' : 'Add goal'}>
	<div class="flex flex-col gap-stack-md p-margin-mobile pb-safe">
		<div class="flex items-center justify-between">
			<h2 class="text-headline-md text-on-surface">{goal ? 'Edit goal' : 'Add goal'}</h2>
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
			<label for="goal-name" class="text-label-lg text-on-surface">Name</label>
			<input
				id="goal-name"
				type="text"
				bind:value={name}
				placeholder="MacBook"
				maxlength="60"
				class="w-full rounded-lg border border-outline-variant bg-surface-container-low px-4 py-3 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
			/>
		</div>

		<fieldset class="flex flex-col gap-1.5">
			<legend class="mb-1.5 text-label-lg text-on-surface">What it is</legend>
			<div class="flex gap-2">
				<button
					type="button"
					aria-pressed={kind === 'emergency_fund'}
					class="flex-1 rounded-lg border p-3 text-label-sm transition-colors {kind ===
					'emergency_fund'
						? 'border-primary bg-primary/5 text-primary'
						: 'border-outline-variant text-on-surface-variant hover:bg-surface-container-low'}"
					onclick={() => {
						kind = 'emergency_fund';
						// The spec makes three months of recurring cost the DEFAULT target,
						// so a new emergency fund arrives with it on. Still unticked-able.
						if (!goal) autoTarget = true;
					}}
				>
					Emergency fund
				</button>
				<button
					type="button"
					aria-pressed={kind === 'savings'}
					class="flex-1 rounded-lg border p-3 text-label-sm transition-colors {kind === 'savings'
						? 'border-primary bg-primary/5 text-primary'
						: 'border-outline-variant text-on-surface-variant hover:bg-surface-container-low'}"
					onclick={() => (kind = 'savings')}
				>
					Savings goal
				</button>
			</div>
			<p class="text-label-sm text-on-surface-variant">
				The emergency fund is funded before any savings goal. Only one goal can hold that line.
			</p>
		</fieldset>

		{#if kind === 'emergency_fund'}
			<label class="flex items-center gap-3 py-1">
				<input
					type="checkbox"
					bind:checked={autoTarget}
					class="h-5 w-5 rounded border-outline-variant text-primary focus:ring-primary"
				/>
				<span class="text-body-md text-on-surface">Target three months of recurring cost</span>
			</label>
		{/if}

		{#if !derivesTarget}
			<div class="flex flex-col gap-1.5">
				<label for="goal-target" class="text-label-lg text-on-surface">Target</label>
				<div class="relative">
					<span
						class="absolute left-4 top-1/2 -translate-y-1/2 text-body-md text-on-surface-variant"
					>
						₱
					</span>
					<input
						id="goal-target"
						type="text"
						inputmode="decimal"
						bind:value={targetInput}
						placeholder="75000"
						class="w-full rounded-lg border border-outline-variant bg-surface-container-low py-3 pl-9 pr-4 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
					/>
				</div>
			</div>
		{/if}

		<div class="flex flex-col gap-1.5">
			<label for="goal-saved" class="text-label-lg text-on-surface">Set aside so far</label>
			<div class="relative">
				<span class="absolute left-4 top-1/2 -translate-y-1/2 text-body-md text-on-surface-variant">
					₱
				</span>
				<input
					id="goal-saved"
					type="text"
					inputmode="decimal"
					bind:value={savedInput}
					placeholder="0"
					class="w-full rounded-lg border border-outline-variant bg-surface-container-low py-3 pl-9 pr-4 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
				/>
			</div>
			<p class="text-label-sm text-on-surface-variant">
				Kept by hand. Wallet balances cannot tell goal money apart from food money, so the plan
				projects from this number.
			</p>
		</div>

		<div class="flex flex-col gap-1.5">
			<label for="goal-priority" class="text-label-lg text-on-surface">Priority</label>
			<input
				id="goal-priority"
				type="text"
				inputmode="numeric"
				bind:value={priorityInput}
				placeholder="1"
				class="w-full rounded-lg border border-outline-variant bg-surface-container-low px-4 py-3 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
			/>
			<p class="text-label-sm text-on-surface-variant">
				Lower number is funded first.
			</p>
		</div>

		<div class="flex flex-col gap-1.5">
			<label for="goal-cap" class="text-label-lg text-on-surface">
				Cap per week <span class="text-on-surface-variant">(optional)</span>
			</label>
			<div class="relative">
				<span class="absolute left-4 top-1/2 -translate-y-1/2 text-body-md text-on-surface-variant">
					₱
				</span>
				<input
					id="goal-cap"
					type="text"
					inputmode="decimal"
					bind:value={capInput}
					placeholder="no cap"
					class="w-full rounded-lg border border-outline-variant bg-surface-container-low py-3 pl-9 pr-4 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
				/>
			</div>
			<p class="text-label-sm text-on-surface-variant">
				Leave it empty and this goal takes the whole weekly surplus until it is reached, so the goals
				below it wait. Set an amount and only that much comes here, and the rest flows down to the
				next goal. Note it is the cap on the goal above that frees money for this one.
			</p>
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
			{saving ? 'saving…' : goal ? 'save changes' : 'add goal'}
		</button>

		{#if goal}
			<button
				type="button"
				disabled={removing || !vault.online}
				class="w-full rounded-lg py-3 text-label-lg text-error transition-colors hover:bg-error-container/40 disabled:opacity-40"
				onclick={remove}
			>
				{removing ? 'removing…' : 'remove goal'}
			</button>
		{/if}
	</div>
</Sheet>
