<script lang="ts">
	import Sheet from './Sheet.svelte';
	import { goto } from '$app/navigation';
	import { formatCentavos, parseAmountToMinorUnits } from '$lib/money';
	import { supabase } from '$lib/supabase';
	import { toaster } from '$lib/toast.svelte';
	import { vault } from '$lib/vault.svelte';

	let open = $state(false);
	let targetInput = $state('');
	let saving = $state(false);
	let signingOut = $state(false);

	export function show() {
		const target = vault.settings?.weekly_budget_target_centavos ?? 0;
		targetInput = target % 100 === 0 ? String(target / 100) : (target / 100).toFixed(2);
		saving = false;
		signingOut = false;
		open = true;
	}

	let parsed = $derived(parseAmountToMinorUnits(targetInput));

	async function saveTarget() {
		if (!parsed || saving) return;
		saving = true;
		try {
			await vault.updateSettings({ weekly_budget_target_centavos: parsed });
			toaster.show(`Weekly target set to ${formatCentavos(parsed)}`);
			open = false;
		} catch (e) {
			toaster.show(e instanceof Error ? e.message : 'could not save the target', 'error');
		} finally {
			saving = false;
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
			<label for="weekly-target" class="text-label-lg text-on-surface">Weekly budget target</label>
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
				The pace bar on the log screen measures the week against this.
			</p>
		</div>

		{#if vault.settings?.cached_bsp_rate}
			<div class="rounded-md bg-surface-container-low p-4">
				<p class="text-label-lg text-on-surface">BSP rate</p>
				<p class="text-body-md text-on-surface-variant">
					$1 = ₱{vault.settings.cached_bsp_rate} · {vault.settings.bsp_rate_date}
				</p>
			</div>
		{/if}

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
