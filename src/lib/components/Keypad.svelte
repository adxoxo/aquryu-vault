<script lang="ts">
	let { onkey }: { onkey: (key: string) => void } = $props();

	const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'];
</script>

<div class="grid grid-cols-3 gap-y-2 bg-surface px-margin-mobile py-stack-md">
	{#each keys as key (key)}
		{#if key === 'back'}
			<button
				type="button"
				aria-label="Delete last digit"
				class="flex items-center justify-center rounded-lg py-3 text-on-surface-variant transition-colors hover:bg-surface-container-high active:bg-surface-container-highest"
				onclick={() => onkey('back')}
			>
				<span class="material-symbols-outlined text-[28px]">backspace</span>
			</button>
		{:else}
			<button
				type="button"
				class="rounded-lg py-3 text-headline-lg text-on-surface transition-colors hover:bg-surface-container-high active:bg-surface-container-highest"
				onclick={() => onkey(key)}
			>
				{key}
			</button>
		{/if}
	{/each}
</div>
