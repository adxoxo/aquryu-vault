<!-- src/lib/components/VoiceCapture.svelte -->
<script lang="ts">
	import { onDestroy } from 'svelte';
	import { recorder } from '$lib/voice.svelte';
	import type { VoiceDraft } from '$lib/voice';

	let { onparsed }: { onparsed: (draft: VoiceDraft, transcript: string) => void } = $props();
	let shown = $state(false);
	let dialogEl = $state<HTMLDivElement>();

	recorder.onResult((draft, transcript) => {
		shown = false;
		onparsed(draft, transcript);
	});

	export function open() {
		shown = true;
		void recorder.start();
	}

	function close() {
		recorder.cancel();
		shown = false;
	}

	let mmss = $derived(
		`${Math.floor(recorder.seconds / 60)}:${String(recorder.seconds % 60).padStart(2, '0')}`
	);

	$effect(() => {
		if (shown) dialogEl?.focus();
	});

	onDestroy(() => recorder.cancel());
</script>

{#if shown}
	<div
		class="fixed inset-0 z-[60] flex items-end justify-center bg-inverse-surface/40"
		role="dialog"
		aria-label="Voice log"
		tabindex="-1"
		bind:this={dialogEl}
		onclick={(e) => {
			if (e.target === e.currentTarget) close();
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') close();
		}}
	>
		<div class="mx-auto w-full max-w-app rounded-t-xl bg-surface-container-lowest p-margin-mobile pb-safe shadow-sheet">
			<div class="flex flex-col items-center gap-stack-md py-stack-md">
				{#if recorder.status === 'working'}
					<span class="material-symbols-outlined animate-spin text-4xl text-primary">progress_activity</span>
					<p class="text-body-md text-on-surface-variant">making sense of that…</p>
				{:else if recorder.status === 'error'}
					<span class="material-symbols-outlined text-4xl text-error">error</span>
					<p class="text-center text-body-md text-on-surface-variant">{recorder.error}</p>
					<button type="button" class="text-label-lg text-primary" onclick={close}>close</button>
				{:else}
					<!-- The mic itself is the stop button: tapping it ends recording and
					     submits, which is what people instinctively reach for. -->
					<button
						type="button"
						class="relative flex h-20 w-20 items-center justify-center rounded-full transition-transform active:scale-95"
						aria-label="Stop listening and log this"
						onclick={() => recorder.stop()}
					>
						<span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/30 motion-reduce:hidden"></span>
						<span class="relative inline-flex h-16 w-16 items-center justify-center rounded-full bg-primary text-on-primary shadow-header">
							<span class="material-symbols-outlined text-3xl" style="font-variation-settings: 'FILL' 1">mic</span>
						</span>
					</button>
					<p class="text-body-md text-on-surface">
						<span class="text-on-surface-variant">listening…</span> tap the mic to stop · {mmss}
					</p>
					<p class="max-w-xs text-center text-label-sm text-on-surface-variant">
						say it naturally — “250 for coffee sa gcash”, “transfer 1000 to bpi”, “got 500 dollars”
					</p>
					<button type="button" class="rounded-lg px-5 py-2 text-label-lg text-on-surface-variant transition-colors hover:text-primary" onclick={close}>
						cancel
					</button>
				{/if}
			</div>
		</div>
	</div>
{/if}
