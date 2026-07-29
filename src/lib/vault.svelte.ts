/**
 * The client data layer. One reactive class instance holds accounts,
 * categories, transactions, and settings; every write is optimistic (applied
 * to local state and queued in localStorage first, then flushed to Supabase).
 * Transaction ids are client-generated UUIDs, so flushing is an upsert and a
 * retried sync can never duplicate an entry.
 */
import { supabase } from './supabase';
import type {
	Account,
	AccountType,
	Category,
	PendingTransaction,
	Settings,
	Transaction,
	TransactionType
} from './types';

const LEGACY_PENDING_KEY = 'vault.pending.v1';

const DEFAULT_CATEGORIES: Array<{ name: string; icon: string }> = [
	{ name: 'Food', icon: 'restaurant' },
	{ name: 'Transport', icon: 'commute' },
	{ name: 'Coffee', icon: 'coffee' },
	{ name: 'Bills', icon: 'receipt_long' },
	{ name: 'Debt', icon: 'money_off' },
	{ name: 'Subscriptions', icon: 'event_repeat' },
	{ name: 'Personal', icon: 'person' }
];

export interface LogInput {
	type: TransactionType;
	amount_centavos: number;
	account_id: string;
	destination_account_id?: string | null;
	category_id?: string | null;
	note?: string | null;
	original_amount_usd_cents?: number | null;
	bsp_rate_used?: number | null;
}

export class Vault {
	userId = $state<string | null>(null);
	accounts = $state<Account[]>([]);
	categories = $state<Category[]>([]);
	transactions = $state<Transaction[]>([]);
	settings = $state<Settings | null>(null);
	pending = $state<PendingTransaction[]>([]);
	online = $state(true);
	/** The last rate came from cache, not a fresh fetch. */
	rateStale = $state(false);
	loading = $state(true);
	loadError = $state<string | null>(null);

	activeAccounts = $derived(this.accounts.filter((a) => !a.is_archived));
	activeCategories = $derived(this.categories.filter((c) => !c.is_archived));
	defaultAccount = $derived(
		this.activeAccounts.find((a) => a.is_default) ?? this.activeAccounts[0] ?? null
	);

	private pendingKey(): string {
		return this.userId ? `vault.pending.v1.${this.userId}` : LEGACY_PENDING_KEY;
	}

	async init(userId: string): Promise<void> {
		this.userId = userId;
		this.online = navigator.onLine;
		// One-time migration: fold the pre-multi-user unscoped queue into this
		// user's namespace, then drop it. (The app was single-user when that key
		// was written, so the current user owns it.)
		const legacy = localStorage.getItem(LEGACY_PENDING_KEY);
		if (legacy) {
			if (!localStorage.getItem(this.pendingKey())) localStorage.setItem(this.pendingKey(), legacy);
			localStorage.removeItem(LEGACY_PENDING_KEY);
		}
		this.pending = readPending(this.pendingKey());
		this.loading = true;
		this.loadError = null;
		try {
			const [accounts, categories, transactions, settings] = await Promise.all([
				fetchAll<Account>('accounts', 'created_at'),
				fetchAll<Category>('categories', 'created_at'),
				fetchAll<Transaction>('transactions', 'occurred_at', false),
				this.ensureSettings()
			]);
			this.accounts = accounts;
			this.categories = categories.length > 0 ? categories : await this.seedCategories();
			this.settings = settings;
			this.transactions = mergePending(transactions, this.pending);
			await this.flush();
		} catch (e) {
			// Offline first load: whatever is queued is still visible; the app
			// stays usable for logging.
			this.loadError = e instanceof Error ? e.message : 'could not load data';
			this.transactions = mergePending(this.transactions, this.pending);
		} finally {
			this.loading = false;
		}
	}

	setOnline(online: boolean): void {
		this.online = online;
		if (online) void this.flush();
	}

	/** Optimistic log: visible immediately, synced when possible. */
	async log(input: LogInput): Promise<Transaction> {
		if (!this.userId) throw new Error('not signed in');
		const now = nowIso();
		const txn: Transaction = {
			id: crypto.randomUUID(),
			user_id: this.userId,
			type: input.type,
			amount_centavos: input.amount_centavos,
			account_id: input.account_id,
			destination_account_id: input.destination_account_id ?? null,
			category_id: input.category_id ?? null,
			note: input.note ?? null,
			occurred_at: now,
			created_at: now,
			original_amount_usd_cents: input.original_amount_usd_cents ?? null,
			bsp_rate_used: input.bsp_rate_used ?? null
		};
		this.transactions = [txn, ...this.transactions];
		this.pending = [...this.pending, { transaction: txn, queued_at: now }];
		writePending(this.pendingKey(), this.pending);
		void this.flush();
		return txn;
	}

	async deleteTransaction(id: string): Promise<void> {
		const wasPending = this.pending.some((p) => p.transaction.id === id);
		if (!wasPending && !this.online) {
			throw new Error('connect to the internet to remove an already-synced entry');
		}
		this.transactions = this.transactions.filter((t) => t.id !== id);
		this.pending = this.pending.filter((p) => p.transaction.id !== id);
		writePending(this.pendingKey(), this.pending);
		if (!wasPending) {
			const { error } = await supabase.from('transactions').delete().eq('id', id);
			if (error) throw new Error(error.message);
		}
	}

	/** Push queued transactions to Supabase; stops at the first failure. */
	async flush(): Promise<void> {
		while (this.pending.length > 0) {
			const next = this.pending[0];
			const { error } = await supabase
				.from('transactions')
				.upsert(next.transaction, { onConflict: 'id' });
			if (error) {
				// Constraint violations will never succeed on retry — drop the
				// entry and roll back the optimistic state instead of wedging
				// the queue. Network errors keep the entry for the next flush.
				if (isPermanent(error.code)) {
					this.transactions = this.transactions.filter(
						(t) => t.id !== next.transaction.id
					);
					this.pending = this.pending.slice(1);
					writePending(this.pendingKey(), this.pending);
					this.loadError = `an entry could not be saved (${error.message})`;
					continue;
				}
				return;
			}
			this.pending = this.pending.slice(1);
			writePending(this.pendingKey(), this.pending);
		}
	}

	// -- accounts ------------------------------------------------------------

	async addAccount(input: {
		name: string;
		type: AccountType;
		starting_balance_centavos: number;
		is_default: boolean;
	}): Promise<void> {
		const { data, error } = await supabase
			.from('accounts')
			.insert(input)
			.select()
			.single();
		if (error) throw new Error(error.message);
		if (input.is_default) await this.clearOtherDefaults(data.id);
		this.accounts = [...this.accounts.map((a) => (input.is_default ? { ...a, is_default: false } : a)), data];
	}

	async updateAccount(
		id: string,
		patch: Partial<Pick<Account, 'name' | 'type' | 'starting_balance_centavos' | 'is_default' | 'is_archived'>>
	): Promise<void> {
		const { data, error } = await supabase
			.from('accounts')
			.update(patch)
			.eq('id', id)
			.select()
			.single();
		if (error) throw new Error(error.message);
		if (patch.is_default) await this.clearOtherDefaults(id);
		this.accounts = this.accounts.map((a) =>
			a.id === id ? data : patch.is_default ? { ...a, is_default: false } : a
		);
	}

	/**
	 * Delete when no transactions reference the account; otherwise archive so
	 * balance history stays intact. Returns what actually happened.
	 */
	async removeAccount(id: string): Promise<'deleted' | 'archived'> {
		const { error } = await supabase.from('accounts').delete().eq('id', id);
		if (!error) {
			this.accounts = this.accounts.filter((a) => a.id !== id);
			return 'deleted';
		}
		if (error.code === '23503') {
			await this.updateAccount(id, { is_archived: true, is_default: false });
			return 'archived';
		}
		throw new Error(error.message);
	}

	private async clearOtherDefaults(keepId: string): Promise<void> {
		await supabase.from('accounts').update({ is_default: false }).neq('id', keepId);
	}

	// -- settings ------------------------------------------------------------

	private async ensureSettings(): Promise<Settings> {
		const { data, error } = await supabase.from('settings').select().maybeSingle();
		if (error) throw new Error(error.message);
		if (data) return data;
		const { data: created, error: insertError } = await supabase
			.from('settings')
			.insert({})
			.select()
			.single();
		if (insertError) throw new Error(insertError.message);
		return created;
	}

	async updateSettings(patch: Partial<Settings>): Promise<void> {
		if (!this.userId) return;
		const { data, error } = await supabase
			.from('settings')
			.update(patch)
			.eq('user_id', this.userId)
			.select()
			.single();
		if (error) throw new Error(error.message);
		this.settings = data;
	}

	/**
	 * Daily BSP rate: serverless route checks the cache date and fetches
	 * Fexant only when stale. Failure is non-fatal — the last cached rate
	 * keeps working, which is also the weekend/holiday behavior.
	 */
	async refreshRate(): Promise<void> {
		try {
			const { data: sessionData } = await supabase.auth.getSession();
			const token = sessionData.session?.access_token;
			if (!token) return;
			const res = await fetch('/api/rate', {
				headers: { Authorization: `Bearer ${token}` }
			});
			if (!res.ok) return;
			const { rate, date, stale } = await res.json();
			this.rateStale = stale === true;
			if (this.settings && rate) {
				this.settings = { ...this.settings, cached_bsp_rate: rate, bsp_rate_date: date };
			}
		} catch {
			// offline or Fexant down: keep the cached rate
		}
	}

	/** Clear in-memory state on sign-out so the next user on this browser starts
	 * clean. The per-user offline queue in localStorage is intentionally kept. */
	reset(): void {
		this.userId = null;
		this.accounts = [];
		this.categories = [];
		this.transactions = [];
		this.settings = null;
		this.pending = [];
		this.online = true;
		this.rateStale = false;
		this.loading = true;
		this.loadError = null;
	}

	private async seedCategories(): Promise<Category[]> {
		const { error } = await supabase
			.from('categories')
			.upsert(
				DEFAULT_CATEGORIES.map((c) => ({ ...c, user_id: this.userId })),
				{ onConflict: 'user_id,name', ignoreDuplicates: true }
			);
		if (error) throw new Error(error.message);
		return fetchAll<Category>('categories', 'created_at');
	}
}

// -- helpers ----------------------------------------------------------------

/** Current time as an ISO string. A plain (non-reactive) Date is fine here —
 * it is consumed immediately and never stored in reactive state. */
function nowIso(): string {
	return new Date().toISOString();
}

async function fetchAll<T>(table: string, orderBy: string, ascending = true): Promise<T[]> {
	const { data, error } = await supabase.from(table).select().order(orderBy, { ascending });
	if (error) throw new Error(error.message);
	return (data ?? []) as T[];
}

/** Postgres constraint/permission failures that a retry can never fix. */
function isPermanent(code: string | null | undefined): boolean {
	return !!code && (code.startsWith('23') || code.startsWith('42') || code === 'PGRST301');
}

function mergePending(confirmed: Transaction[], pending: PendingTransaction[]): Transaction[] {
	const seen = new Set(confirmed.map((t) => t.id));
	const extra = pending.map((p) => p.transaction).filter((t) => !seen.has(t.id));
	return [...extra, ...confirmed].sort(
		(a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime()
	);
}

function readPending(key: string): PendingTransaction[] {
	try {
		return JSON.parse(localStorage.getItem(key) ?? '[]');
	} catch {
		return [];
	}
}

function writePending(key: string, pending: PendingTransaction[]): void {
	localStorage.setItem(key, JSON.stringify(pending));
}

export const vault = new Vault();
