<script lang="ts">
	import { supabase } from '$lib/supabase';
	import { goto } from '$app/navigation';

	let email = $state('');
	let password = $state('');
	let error = $state('');
	let loading = $state(false);

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		loading = true;
		error = '';

		const { error: authError } = await supabase.auth.signInWithPassword({ email, password });

		if (authError) {
			error = authError.message;
			loading = false;
		} else {
			goto('/');
		}
	}
</script>

<svelte:head>
	<title>Sign in — Aquryu Vault</title>
</svelte:head>

<div class="min-h-screen bg-background flex items-center justify-center px-margin-mobile py-12">
	<div class="w-full max-w-sm">
		<div class="bg-surface-container-lowest rounded-xl p-8 shadow-card border border-surface-container-high">
			<!-- Logo -->
			<div class="flex flex-col items-center gap-3 mb-8">
				<div class="w-14 h-14 bg-primary-container rounded-xl flex items-center justify-center">
					<span class="material-symbols-outlined text-3xl text-on-primary-container">
						account_balance_wallet
					</span>
				</div>
				<div class="text-center">
					<h1 class="text-headline-md font-bold text-primary">Aquryu Vault</h1>
					<p class="text-body-md text-on-surface-variant mt-1">Your money, one screen.</p>
				</div>
			</div>

			<!-- Form -->
			<form onsubmit={handleSubmit} class="flex flex-col gap-stack-md">
				<div class="flex flex-col gap-1.5">
					<label for="email" class="text-label-lg text-on-surface">Email</label>
					<input
						id="email"
						type="email"
						bind:value={email}
						required
						autocomplete="email"
						placeholder="you@example.com"
						class="border border-outline-variant rounded-lg px-4 py-3 w-full text-body-md bg-surface-container-low text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
					/>
				</div>

				<div class="flex flex-col gap-1.5">
					<label for="password" class="text-label-lg text-on-surface">Password</label>
					<input
						id="password"
						type="password"
						bind:value={password}
						required
						autocomplete="current-password"
						placeholder="••••••••"
						class="border border-outline-variant rounded-lg px-4 py-3 w-full text-body-md bg-surface-container-low text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
					/>
				</div>

				{#if error}
					<p class="text-label-sm text-error">{error}</p>
				{/if}

				<button
					type="submit"
					disabled={loading}
					class="w-full bg-primary-container text-on-secondary-container rounded-lg py-3 text-label-lg transition-colors hover:bg-primary hover:text-on-primary disabled:opacity-60 disabled:cursor-not-allowed mt-2"
				>
					{loading ? 'Signing in…' : 'Sign in'}
				</button>
			</form>
		</div>
	</div>
</div>
