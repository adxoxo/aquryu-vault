<script lang="ts">
	import { toaster } from '$lib/toast.svelte';
</script>

{#if toaster.toasts.length > 0}
	<!-- popover puts toasts in the top layer, above any open <dialog> sheet -->
	<div
		popover="manual"
		class="pointer-events-none fixed inset-auto bottom-[calc(72px+5rem)] left-1/2 m-0 flex w-full max-w-app -translate-x-1/2 flex-col items-center gap-2 border-0 bg-transparent p-0 px-margin-mobile"
		role="status"
		aria-live="polite"
		{@attach (el: HTMLElement) => {
			try {
				el.showPopover?.();
			} catch {
				// already shown or unsupported — element stays visible either way
			}
		}}
	>
		{#each toaster.toasts as toast (toast.id)}
			<button
				type="button"
				class="pointer-events-auto max-w-full truncate rounded-full px-4 py-2 text-label-lg shadow-card {toast.tone ===
				'error'
					? 'bg-error-container text-on-error-container'
					: 'bg-inverse-surface text-inverse-on-surface'}"
				onclick={() => toaster.dismiss(toast.id)}
			>
				{toast.message}
			</button>
		{/each}
	</div>
{/if}
