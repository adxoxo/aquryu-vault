<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		open = $bindable(false),
		label,
		children
	}: { open?: boolean; label: string; children: Snippet } = $props();
</script>

<dialog
	aria-label={label}
	class="fixed inset-x-0 bottom-0 top-auto m-0 mx-auto w-full max-w-app rounded-t-xl border-none bg-surface-container-lowest p-0 shadow-sheet backdrop:bg-inverse-surface/40"
	onclose={() => (open = false)}
	onclick={(e) => {
		if (e.target === e.currentTarget) (e.currentTarget as HTMLDialogElement).close();
	}}
	{@attach (el: HTMLDialogElement) => {
		if (open && !el.open) el.showModal();
		else if (!open && el.open) el.close();
	}}
>
	<div class="flex items-center justify-center pb-2 pt-4">
		<div class="h-1.5 w-12 rounded-full bg-outline-variant opacity-50"></div>
	</div>
	{@render children()}
</dialog>

<style>
	dialog[open] {
		animation: slide-up 0.3s cubic-bezier(0.16, 1, 0.3, 1);
	}
	dialog[open]::backdrop {
		animation: fade-in 0.2s ease-out;
	}
	@keyframes slide-up {
		from {
			transform: translateY(100%);
		}
		to {
			transform: translateY(0);
		}
	}
	@keyframes fade-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		dialog[open],
		dialog[open]::backdrop {
			animation: none;
		}
	}
</style>
