<script lang="ts">
	import { page } from '$app/state';

	const tabs = [
		{ href: '/', label: 'Log', icon: 'edit_note' },
		{ href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
		{ href: '/plan', label: 'Plan', icon: 'calculate' },
		{ href: '/reports', label: 'Reports', icon: 'analytics' },
		{ href: '/wisp', label: 'Wisp', icon: 'auto_awesome' }
	];
</script>

<nav
	aria-label="Main"
	class="fixed bottom-0 left-1/2 z-50 w-full max-w-app -translate-x-1/2 rounded-t-xl bg-surface-container-lowest shadow-sheet"
>
	<!-- px-2 on the tabs, not px-4: five labels have to fit a 360px phone.
	     min-w-44 keeps each target at the 44px floor PRODUCT.md sets. -->
	<div class="flex h-bottom-nav-height items-center justify-around px-2 pb-safe">
		{#each tabs as tab (tab.href)}
			{@const active = page.url.pathname === tab.href}
			<a
				href={tab.href}
				aria-current={active ? 'page' : undefined}
				class="flex min-w-[44px] flex-col items-center justify-center px-2 py-1 transition-colors {active
					? 'rounded-full bg-secondary-container text-on-secondary-container'
					: 'text-on-surface-variant hover:text-primary'}"
			>
				<span
					class="material-symbols-outlined mb-1 {tab.href === '/wisp' && !active
						? 'text-secondary'
						: ''}"
					style="font-variation-settings: 'FILL' {active ? 1 : 0}"
				>
					{tab.icon}
				</span>
				<span class="whitespace-nowrap text-label-sm">{tab.label}</span>
			</a>
		{/each}
	</div>
</nav>
