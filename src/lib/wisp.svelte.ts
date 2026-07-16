/**
 * Wisp chat state. Messages live in memory (this module singleton survives
 * in-app navigation, clears on reload — the ephemeral choice). ask() builds a
 * fresh context from live vault state and posts to /api/wisp.
 */
import { supabase } from './supabase';
import { vault } from './vault.svelte';
import { buildWispContext } from './wisp';

export interface WispMessage {
	role: 'user' | 'assistant';
	text: string;
	error?: boolean;
}

export class WispChat {
	messages = $state<WispMessage[]>([]);
	pending = $state(false);

	reset(): void {
		this.messages = [];
	}

	async ask(question: string): Promise<void> {
		const q = question.trim();
		if (!q || this.pending) return;
		this.messages = [...this.messages, { role: 'user', text: q }];
		this.pending = true;
		try {
			const { data } = await supabase.auth.getSession();
			const token = data.session?.access_token;
			if (!token) throw new Error('not signed in');
			const context = buildWispContext(
				vault.accounts,
				vault.transactions,
				vault.categories,
				vault.settings,
				new Date()
			);
			const res = await fetch('/api/wisp', {
				method: 'POST',
				headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
				body: JSON.stringify({ question: q, context })
			});
			if (!res.ok) {
				const b = await res.json().catch(() => ({}));
				throw new Error(b.message || 'could not reach Wisp');
			}
			const { answer } = await res.json();
			this.messages = [...this.messages, { role: 'assistant', text: String(answer ?? '').trim() }];
		} catch (e) {
			this.messages = [
				...this.messages,
				{ role: 'assistant', text: e instanceof Error ? e.message : 'something went wrong', error: true }
			];
		} finally {
			this.pending = false;
		}
	}
}

export const wisp = new WispChat();
