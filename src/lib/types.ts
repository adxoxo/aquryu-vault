export type AccountType = 'ewallet' | 'bank' | 'cash';
export type TransactionType = 'expense' | 'income' | 'transfer';

export interface Account {
	id: string;
	user_id: string;
	name: string;
	type: AccountType;
	starting_balance_centavos: number;
	is_default: boolean;
	is_archived: boolean;
	created_at: string;
}

export interface Category {
	id: string;
	user_id: string;
	name: string;
	icon: string;
	is_archived: boolean;
	created_at: string;
}

export interface Transaction {
	id: string;
	user_id: string;
	type: TransactionType;
	amount_centavos: number;
	/** Source account for expense/transfer, destination for income. */
	account_id: string;
	destination_account_id: string | null;
	category_id: string | null;
	note: string | null;
	occurred_at: string;
	created_at: string;
	original_amount_usd_cents: number | null;
	bsp_rate_used: number | null;
}

export interface Settings {
	user_id: string;
	weekly_budget_target_centavos: number;
	default_account_id: string | null;
	cached_bsp_rate: number | null;
	bsp_rate_date: string | null;
	main_currency: string;
	created_at: string;
}

/** A transaction not yet confirmed by Supabase (offline or in flight). */
export interface PendingTransaction {
	transaction: Transaction;
	queued_at: string;
}
