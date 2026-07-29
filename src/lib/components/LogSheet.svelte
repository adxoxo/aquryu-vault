<script lang="ts">
	import Keypad from './Keypad.svelte';
	import Sheet from './Sheet.svelte';
	import { parseAmountToMinorUnits, rateToMicro, usdCentsToCentavos, formatCentavos } from '$lib/money';
	import { toaster } from '$lib/toast.svelte';
	import type { Category, TransactionType } from '$lib/types';
	import type { VoiceDraft } from '$lib/voice';
	import { vault } from '$lib/vault.svelte';
	import { walletStyle } from '$lib/wallets';

	let open = $state(false);
	let type = $state<TransactionType>('expense');
	let category = $state<Category | null>(null);

	let input = $state('');
	let note = $state('');
	let noteOpen = $state(false);
	let fromId = $state<string | null>(null);
	let toId = $state<string | null>(null);
	let currency = $state<'PHP' | 'USD'>('PHP');
	let picking = $state<'from' | 'to' | null>(null);
	let saving = $state(false);
	let saveError = $state<string | null>(null);
	let voiceMode = $state(false);
	let compact = $state(false);
	let transcript = $state('');

	/** Opens with a fresh draft so yesterday's input never leaks into today's log. */
	export function openFor(newType: TransactionType, newCategory: Category | null = null) {
		saveError = null;
		type = newType;
		category = newCategory;
		input = '';
		note = '';
		noteOpen = false;
		currency = 'PHP';
		picking = null;
		saving = false;
		fromId = vault.defaultAccount?.id ?? null;
		toId = null;
		voiceMode = false;
		compact = false;
		transcript = '';
		open = true;
	}

	/** Opens pre-filled from a parsed voice entry. Complete drafts show a
	 * one-line confirm; anything missing opens the full editable sheet. */
	export function openForVoice(draft: VoiceDraft, heard: string) {
		saveError = null;
		type = draft.type;
		category = draft.category;
		input = draft.input;
		note = draft.note ?? '';
		noteOpen = !!draft.note;
		currency = draft.currency;
		picking = null;
		saving = false;
		fromId = draft.fromId ?? vault.defaultAccount?.id ?? null;
		toId = draft.toId;
		transcript = heard;
		voiceMode = true;
		compact = draft.complete;
		open = true;
	}

	let from = $derived(vault.activeAccounts.find((a) => a.id === fromId) ?? null);
	let to = $derived(vault.activeAccounts.find((a) => a.id === toId) ?? null);

	let minorUnits = $derived(parseAmountToMinorUnits(input));
	let rate = $derived(vault.settings?.cached_bsp_rate ?? null);
	let rateLabel = $derived(vault.settings?.manual_rate ? 'Manual rate' : 'BSP rate');
	let usdMode = $derived(type === 'income' && currency === 'USD');
	let convertedCentavos = $derived(
		usdMode && minorUnits && rate ? usdCentsToCentavos(minorUnits, rateToMicro(rate)) : null
	);

	let display = $derived.by(() => {
		if (input === '') return '0';
		const [whole, frac] = input.split('.');
		const grouped = Number(whole).toLocaleString('en-PH');
		return frac !== undefined ? `${grouped}.${frac}` : grouped;
	});

	let valid = $derived.by(() => {
		if (!minorUnits || !fromId) return false;
		if (type === 'transfer' && (!toId || toId === fromId)) return false;
		if (usdMode && !convertedCentavos) return false;
		return true;
	});

	let heading = $derived(
		type === 'expense' ? (category?.name ?? 'Expense') : type === 'income' ? 'Income' : 'Transfer'
	);
	let headingIcon = $derived(
		type === 'expense' ? (category?.icon ?? 'category') : type === 'income' ? 'payments' : 'swap_horiz'
	);

	function key(k: string) {
		if (k === 'back') {
			input = input.slice(0, -1);
			return;
		}
		if (k === '.') {
			if (input.includes('.')) return;
			input = input === '' ? '0.' : input + '.';
			return;
		}
		const [, frac] = input.split('.');
		if (frac !== undefined && frac.length >= 2) return;
		if (frac === undefined && input.replace('.', '').length >= 9) return;
		if (input === '0') input = k;
		else input = input + k;
	}

	async function confirm() {
		if (!valid || !minorUnits || !fromId || saving) return;
		saving = true;
		saveError = null;
		try {
			await vault.log({
				type,
				amount_centavos: usdMode ? (convertedCentavos as number) : minorUnits,
				account_id: fromId,
				destination_account_id: type === 'transfer' ? toId : null,
				category_id: type === 'expense' ? (category?.id ?? null) : null,
				note: note.trim() || null,
				original_amount_usd_cents: usdMode ? minorUnits : null,
				bsp_rate_used: usdMode ? rate : null
			});
			const amount = usdMode
				? `$${display} → ${formatCentavos(convertedCentavos as number)}`
				: formatCentavos(minorUnits);
			const where =
				type === 'transfer' ? `${from?.name} → ${to?.name}` : (from?.name ?? '');
			toaster.show(`Logged ${amount} · ${heading} · ${where}${vault.online ? '' : ' (offline)'}`);
			open = false;
		} catch (e) {
			// Inline, not a toast: the sheet is a top-layer <dialog>, so the
			// error must live inside it to be seen
			saveError = e instanceof Error ? e.message : 'could not save the entry';
		} finally {
			saving = false;
		}
	}
</script>

<Sheet bind:open label="Log {heading}">
	<div class="flex items-center justify-between px-margin-mobile pb-stack-md">
		<div class="flex items-center gap-2 text-on-surface-variant">
			<div class="flex h-8 w-8 items-center justify-center rounded-full bg-surface-container">
				<span class="material-symbols-outlined text-[18px]">{headingIcon}</span>
			</div>
			<span class="text-label-lg">{heading.toLowerCase()}</span>
		</div>
		<button
			type="button"
			aria-label="Close"
			class="flex h-8 w-8 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container"
			onclick={() => (open = false)}
		>
			<span class="material-symbols-outlined text-[20px]">close</span>
		</button>
	</div>

	{#if voiceMode}
		<p class="px-margin-mobile pb-1 text-label-sm text-on-surface-variant">
			<span class="material-symbols-outlined align-middle text-[16px]">hearing</span>
			heard: “{transcript}”
		</p>
	{/if}

	{#if voiceMode && compact}
		<div class="flex flex-col gap-stack-md px-margin-mobile pb-stack-md pt-stack-sm">
			<div class="rounded-lg border border-surface-container-high bg-surface-container-low p-4 text-center">
				<p class="text-hero-currency-mobile text-primary">
					{usdMode && convertedCentavos ? formatCentavos(convertedCentavos) : formatCentavos(minorUnits ?? 0)}
				</p>
				<p class="mt-1 text-body-md text-on-surface-variant">
					{heading.toLowerCase()} · {type === 'transfer' ? `${from?.name} → ${to?.name}` : (from?.name ?? '')}
					{#if note}· {note}{/if}
				</p>
			</div>
			<div class="flex gap-3">
				<button
					type="button"
					class="flex-1 rounded-lg border border-outline-variant bg-surface-container-lowest py-3 text-label-lg text-on-surface transition-colors hover:bg-surface-container-low"
					onclick={() => (compact = false)}
				>
					edit
				</button>
				<button
					type="button"
					disabled={!valid || saving}
					class="flex flex-[2] items-center justify-center gap-2 rounded-lg bg-primary py-3 text-label-lg text-on-primary shadow-header transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-40"
					onclick={confirm}
				>
					<span class="material-symbols-outlined text-[20px]">check</span>
					{saving ? 'saving…' : 'confirm'}
				</button>
			</div>
			{#if saveError}
				<p class="text-center text-label-sm text-error" role="alert">{saveError}</p>
			{/if}
		</div>
	{:else}

	<!-- Amount display -->
	<div class="flex flex-col items-center justify-center px-margin-mobile py-stack-md">
		{#if type === 'income'}
			<div class="mb-stack-sm flex rounded-full bg-surface-container-low p-1" role="group" aria-label="Currency">
				<button
					type="button"
					class="rounded-full px-4 py-1 text-label-lg transition-colors {currency === 'PHP'
						? 'bg-surface-container-lowest text-primary shadow-header'
						: 'text-on-surface-variant'}"
					onclick={() => (currency = 'PHP')}
				>
					₱ PHP
				</button>
				<button
					type="button"
					disabled={!rate}
					class="rounded-full px-4 py-1 text-label-lg transition-colors disabled:cursor-not-allowed disabled:opacity-40 {currency === 'USD'
						? 'bg-surface-container-lowest text-primary shadow-header'
						: 'text-on-surface-variant'}"
					onclick={() => (currency = 'USD')}
				>
					$ USD
				</button>
			</div>
		{/if}

		<div class="flex items-baseline {input === '' ? 'text-on-surface-variant' : 'text-primary'}">
			<span class="mr-1 text-headline-lg opacity-70">{usdMode ? '$' : '₱'}</span>
			<span class="text-hero-currency tracking-tighter" aria-live="polite">{display}</span>
		</div>

		{#if usdMode}
			<p class="mt-1 text-label-sm text-on-surface-variant">
				{#if convertedCentavos}
					= {formatCentavos(convertedCentavos)} at {rate} ({vault.settings?.bsp_rate_date})
				{:else}
					{rateLabel} {rate} · {vault.settings?.bsp_rate_date}
				{/if}
			</p>
		{:else if type === 'income' && !rate}
			<p class="mt-1 text-label-sm text-on-surface-variant">
				USD entry needs a rate. Connect once to fetch it, or set one in Settings.
			</p>
		{/if}

		<!-- Wallet selector -->
		<div class="mt-stack-md flex flex-wrap items-center justify-center gap-2">
			<button
				type="button"
				class="flex items-center gap-1.5 rounded-full border border-outline-variant/30 bg-surface-container-low px-4 py-2 transition-colors hover:bg-surface-container"
				onclick={() => (picking = picking === 'from' ? null : 'from')}
			>
				<span class="text-label-sm text-on-surface-variant">{type === 'income' ? 'into' : 'from'}</span>
				<span class="flex items-center gap-1 text-label-lg text-primary">
					{from?.name.toLowerCase() ?? 'pick a wallet'}
					{#if from}
						<span class="ml-1 block h-2 w-2 rounded-full {walletStyle(from.name).dot}"></span>
					{/if}
				</span>
				<span class="material-symbols-outlined ml-1 text-[16px] text-outline">expand_more</span>
			</button>
			{#if type === 'transfer'}
				<button
					type="button"
					class="flex items-center gap-1.5 rounded-full border border-outline-variant/30 bg-surface-container-low px-4 py-2 transition-colors hover:bg-surface-container"
					onclick={() => (picking = picking === 'to' ? null : 'to')}
				>
					<span class="text-label-sm text-on-surface-variant">to</span>
					<span class="flex items-center gap-1 text-label-lg text-primary">
						{to?.name.toLowerCase() ?? 'pick a wallet'}
						{#if to}
							<span class="ml-1 block h-2 w-2 rounded-full {walletStyle(to.name).dot}"></span>
						{/if}
					</span>
					<span class="material-symbols-outlined ml-1 text-[16px] text-outline">expand_more</span>
				</button>
			{/if}
		</div>
	</div>

	{#if picking}
		<!-- Wallet picker replaces the keypad while open -->
		<div class="min-h-[276px] px-margin-mobile py-stack-md">
			<p class="mb-3 text-label-lg text-on-surface-variant">
				{picking === 'from' ? (type === 'income' ? 'Into which wallet?' : 'From which wallet?') : 'To which wallet?'}
			</p>
			<div class="grid grid-cols-2 gap-3">
				{#each vault.activeAccounts as account (account.id)}
					{@const style = walletStyle(account.name)}
					{@const disabled = picking === 'to' ? account.id === fromId : account.id === toId}
					<button
						type="button"
						{disabled}
						class="flex items-center gap-2 rounded-lg border bg-surface-container-lowest p-3 text-left transition-colors hover:bg-surface-container-low disabled:cursor-not-allowed disabled:opacity-40 {style.border}"
						onclick={() => {
							if (picking === 'from') fromId = account.id;
							else toId = account.id;
							picking = null;
						}}
					>
						<span class="block h-2 w-2 shrink-0 rounded-full {style.dot}"></span>
						<span class="truncate text-label-lg text-on-surface">{account.name}</span>
					</button>
				{/each}
			</div>
		</div>
	{:else}
		<!-- Note -->
		<div class="flex justify-center px-margin-mobile pb-stack-sm">
			{#if noteOpen}
				<input
					type="text"
					bind:value={note}
					placeholder="what was it for?"
					maxlength="120"
					class="w-full max-w-sm rounded-lg border border-outline-variant bg-surface-container-low px-4 py-2 text-center text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
					{@attach (el: HTMLInputElement) => el.focus()}
				/>
			{:else}
				<button
					type="button"
					class="flex items-center gap-2 text-body-md text-on-surface-variant transition-colors hover:text-primary"
					onclick={() => (noteOpen = true)}
				>
					<span class="material-symbols-outlined text-[18px]">edit_note</span>
					add a note...
				</button>
			{/if}
		</div>

		<Keypad onkey={key} />
	{/if}

	<div class="bg-surface p-margin-mobile pb-safe">
		{#if saveError}
			<p class="mb-2 text-center text-label-sm text-error" role="alert">
				{saveError} — the entry was not saved
			</p>
		{/if}
		<button
			type="button"
			disabled={!valid || saving}
			class="flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-4 text-label-lg text-on-primary shadow-header transition-all hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
			onclick={confirm}
		>
			<span class="material-symbols-outlined text-[20px]">check</span>
			{saving ? 'saving…' : 'confirm log'}
		</button>
	</div>
	{/if}
</Sheet>
