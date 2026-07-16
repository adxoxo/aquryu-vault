<script lang="ts">
	import type { PaceStatus } from '$lib/compute';

	let { status }: { status: PaceStatus } = $props();

	const styles: Record<PaceStatus, { label: string; classes: string }> = {
		'on-track': { label: 'On track', classes: 'text-status-on-track bg-status-on-track/10' },
		'trending-over': {
			label: 'Trending over',
			classes: 'text-status-trending-over bg-status-trending-over/10'
		},
		over: { label: 'Over budget', classes: 'text-status-over-budget bg-status-over-budget/10' }
	};
</script>

<span class="whitespace-nowrap rounded-full px-2 py-0.5 text-label-sm {styles[status].classes}">
	{styles[status].label}
</span>
