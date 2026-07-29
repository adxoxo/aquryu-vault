<script lang="ts">
	import Sheet from './Sheet.svelte';
	import { goto } from '$app/navigation';
	import { localDayKey } from '$lib/dates';
	import { formatCentavos, parseAmountToMinorUnits, parseRateInput } from '$lib/money';
	import { supabase } from '$lib/supabase';
	import { toaster } from '$lib/toast.svelte';
	import { vault } from '$lib/vault.svelte';

	let open = $state(false);
	let targetInput = $state('');
	let rateInput = $state('');
	let foodInput = $state('');
	let enjoymentInput = $state('');
	let saving = $state(false);
	let savingRate = $state(false);
	let savingFloors = $state(false);
	let signingOut = $state(false);

	function pesos(centavos: number): string {
		return centavos % 100 === 0 ? String(centavos / 100) : (centavos / 100).toFixed(2);
	}

	export function show() {
		targetInput = pesos(vault.settings?.weekly_budget_target_centavos ?? 0);
		rateInput = vault.settings?.cached_bsp_rate ? String(vault.settings.cached_bsp_rate) : '';
		foodInput = pesos(vault.settings?.weekly_food_floor_centavos ?? 0);
		enjoymentInput = pesos(vault.settings?.weekly_enjoyment_floor_centavos ?? 0);
		saving = false;
		savingRate = false;
		savingFloors = false;
		signingOut = false;
		open = true;
	}

	let parsed = $derived(parseAmountToMinorUnits(targetInput));
	let manualRate = $derived(vault.settings?.manual_rate ?? false);
	let parsedRate = $derived(parseRateInput(rateInput));
	let parsedFood = $derived(parseAmountToMinorUnits(foodInput));
	let parsedEnjoyment = $derived(parseAmountToMinorUnits(enjoymentInput));

	async function saveTarget() {
		if (!parsed || saving) return;
		saving = true;
		try {
			await vault.updateSettings({ weekly_budget_target_centavos: parsed });
			toaster.show(`Weekly spending target set to ${formatCentavos(parsed)}`);
			open = false;
		} catch (e) {
			toaster.show(e instanceof Error ? e.message : 'could not save the target', 'error');
		} finally {
			saving = false;
		}
	}

	/**
	 * Switch the rate source. Turning the override off has to clear the cached
	 * date as well: saveRate() stamps today's date, which is exactly the route's
	 * same-day cache condition, so without this the typed rate would be handed
	 * straight back and relabelled as the live BSP rate. The rate itself is left
	 * in place so a Fexant failure still leaves something to convert with.
	 */
	async function setRateMode(manual: boolean) {
		if (manual === manualRate || savingRate) return;
		savingRate = true;
		try {
			await vault.updateSettings(
				manual ? { manual_rate: true } : { manual_rate: false, bsp_rate_date: null }
			);
			if (!manual) await vault.refreshRate();
		} catch (e) {
			toaster.show(e instanceof Error ? e.message : 'could not switch the rate source', 'error');
		} finally {
			savingRate = false;
		}
	}

	/** Store the typed rate. Only new USD income uses it; already-logged
	 * transactions keep the rate they were logged at. */
	async function saveRate() {
		if (!parsedRate || savingRate) return;
		savingRate = true;
		try {
			await vault.updateSettings({
				cached_bsp_rate: parsedRate,
				bsp_rate_date: localDayKey(new Date()),
				manual_rate: true
			});
			toaster.show(`Rate set to $1 = ₱${parsedRate}`);
		} catch (e) {
			toaster.show(e instanceof Error ? e.message : 'could not save the rate', 'error');
		} finally {
			savingRate = false;
		}
	}

	/** The weekly amounts the planner refuses to allocate below. */
	async function saveFloors() {
		if (!parsedFood || !parsedEnjoyment || savingFloors) return;
		savingFloors = true;
		try {
			await vault.updateSettings({
				weekly_food_floor_centavos: parsedFood,
				weekly_enjoyment_floor_centavos: parsedEnjoyment
			});
			toaster.show('Floors saved');
		} catch (e) {
			toaster.show(e instanceof Error ? e.message : 'could not save the floors', 'error');
		} finally {
			savingFloors = false;
		}
	}

	async function signOut() {
		signingOut = true;
		await supabase.auth.signOut();
		goto('/login');
	}
</script>

<Sheet bind:open label="Settings">
	<div class="flex flex-col gap-stack-lg p-margin-mobile pb-safe">
		<div class="flex items-center justify-between">
			<h2 class="text-headline-md text-on-surface">Settings</h2>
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
			<label for="weekly-target" class="text-label-lg text-on-surface">Weekly spending target</label>
			<div class="flex gap-2">
				<div class="relative flex-1">
					<span
						class="absolute left-4 top-1/2 -translate-y-1/2 text-body-md text-on-surface-variant"
					>
						₱
					</span>
					<input
						id="weekly-target"
						type="text"
						inputmode="decimal"
						bind:value={targetInput}
						class="w-full rounded-lg border border-outline-variant bg-surface-container-low py-3 pl-9 pr-4 text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
					/>
				</div>
				<button
					type="button"
					disabled={!parsed || saving}
					class="rounded-lg bg-primary px-5 text-label-lg text-on-primary transition-all hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
					onclick={saveTarget}
				>
					{saving ? 'saving…' : 'save'}
				</button>
			</div>
			<p class="text-label-sm text-on-surface-variant">
				The pace bar on the log screen measures the week against this. It is not the plan's
				budget: the Plan tab derives its own from your standing costs, and says so if the two
				drift apart.
			</p>
		</div>

		<div class="flex flex-col gap-1.5">
			<p class="text-label-lg text-on-surface">USD to PHP rate</p>
			<div
				class="flex self-start rounded-full bg-surface-container-low p-1"
				role="group"
				aria-label="Rate source"
			>
				<button
					type="button"
					disabled={savingRate}
					class="rounded-full px-4 py-1 text-label-lg transition-colors disabled:opacity-40 {manualRate
						? 'text-on-surface-variant'
						: 'bg-surface-container-lowest text-primary shadow-header'}"
					onclick={() => setRateMode(false)}
				>
					daily BSP
				</button>
				<button
					type="button"
					disabled={savingRate}
					class="rounded-full px-4 py-1 text-label-lg transition-colors disabled:opacity-40 {manualRate
						? 'bg-surface-container-lowest text-primary shadow-header'
						: 'text-on-surface-variant'}"
					onclick={() => setRateMode(true)}
				>
					I type it
				</button>
			</div>

			{#if manualRate}
				<div class="flex gap-2">
					<div class="relative flex-1">
						<span
							class="absolute left-4 top-1/2 -translate-y-1/2 text-body-md text-on-surface-variant"
						>
							$1 = ₱
						</span>
						<input
							id="usd-php-rate"
							type="text"
							inputmode="decimal"
							aria-label="Pesos per US dollar"
							bind:value={rateInput}
							class="w-full rounded-lg border border-outline-variant bg-surface-container-low py-3 pl-20 pr-4 text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
						/>
					</div>
					<button
						type="button"
						disabled={!parsedRate || savingRate}
						class="rounded-lg bg-primary px-5 text-label-lg text-on-primary transition-all hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
						onclick={saveRate}
					>
						{savingRate ? 'saving…' : 'save'}
					</button>
				</div>
				<p class="text-label-sm text-on-surface-variant">
					{#if vault.settings?.cached_bsp_rate}
						Using $1 = ₱{vault.settings.cached_bsp_rate}, set {vault.settings.bsp_rate_date}. New
						USD income converts at this rate. Entries already logged keep theirs.
					{:else}
						Set a rate before logging USD income.
					{/if}
				</p>
			{:else if vault.settings?.cached_bsp_rate}
				<p class="text-label-sm text-on-surface-variant">
					{vault.rateStale ? 'Last known rate' : 'BSP'}: $1 = ₱{vault.settings.cached_bsp_rate}{vault
						.settings.bsp_rate_date
						? ` · ${vault.settings.bsp_rate_date}`
						: ''}
					{#if vault.rateStale}
						<br />Could not reach the rate source, so this is the last one stored.
					{/if}
				</p>
			{:else}
				<p class="text-label-sm text-on-surface-variant">
					No rate yet. It is fetched on the next connection.
				</p>
			{/if}
		</div>

		<div class="flex flex-col gap-1.5">
			<p class="text-label-lg text-on-surface">Weekly floors</p>
			<div class="flex gap-2">
				<div class="relative flex-1">
					<span
						class="absolute left-4 top-1/2 -translate-y-1/2 text-body-md text-on-surface-variant"
					>
						₱
					</span>
					<input
						id="food-floor"
						type="text"
						inputmode="decimal"
						aria-label="Weekly food floor"
						bind:value={foodInput}
						class="w-full rounded-lg border border-outline-variant bg-surface-container-low py-3 pl-9 pr-4 text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
					/>
				</div>
				<div class="relative flex-1">
					<span
						class="absolute left-4 top-1/2 -translate-y-1/2 text-body-md text-on-surface-variant"
					>
						₱
					</span>
					<input
						id="enjoyment-floor"
						type="text"
						inputmode="decimal"
						aria-label="Weekly enjoyment floor"
						bind:value={enjoymentInput}
						class="w-full rounded-lg border border-outline-variant bg-surface-container-low py-3 pl-9 pr-4 text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
					/>
				</div>
				<button
					type="button"
					disabled={!parsedFood || !parsedEnjoyment || savingFloors}
					class="rounded-lg bg-primary px-5 text-label-lg text-on-primary transition-all hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
					onclick={saveFloors}
				>
					{savingFloors ? 'saving…' : 'save'}
				</button>
			</div>
			<p class="text-label-sm text-on-surface-variant">
				Food, then enjoyment. The plan reserves these two before it saves anything, and reports a
				shortfall rather than dropping below them.
			</p>
		</div>

		<button
			type="button"
			disabled={signingOut}
			class="flex w-full items-center justify-center gap-2 rounded-lg border border-outline-variant py-3 text-label-lg text-on-surface-variant transition-colors hover:bg-surface-container-low disabled:opacity-40"
			onclick={signOut}
		>
			<span class="material-symbols-outlined text-[20px]">logout</span>
			{signingOut ? 'signing out…' : 'sign out'}
		</button>
	</div>
</Sheet>
