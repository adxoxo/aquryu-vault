export type AccountType = 'ewallet' | 'bank' | 'cash';
export type TransactionType = 'expense' | 'income' | 'transfer';
export type CurrencyCode = 'PHP' | 'USD';
/** How often a planned amount repeats. */
export type Cadence = 'weekly' | 'monthly' | 'yearly';
export type Reliability = 'confirmed' | 'uncertain';
export type PlannedExpenseType = 'recurring' | 'one_time';
/** Which weekly budget line a planned expense lands on. */
export type PlannedExpenseKind = 'bill' | 'subscription' | 'debt';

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
	/** Temporary: the rate is typed by hand, so the daily fetch is skipped. */
	manual_rate: boolean;
	main_currency: string;
	/** The planner never allocates food below this per week. */
	weekly_food_floor_centavos: number;
	/** The planner never allocates enjoyment below this per week. */
	weekly_enjoyment_floor_centavos: number;
	created_at: string;
}

/**
 * Planner rows. These describe what the user plans, not what they logged, and
 * never touch a balance. amount_minor is an integer in the currency's minor
 * unit: centavos for PHP, cents for USD.
 */
export interface IncomeSource {
	id: string;
	user_id: string;
	name: string;
	amount_minor: number;
	currency: CurrencyCode;
	frequency: Cadence;
	/** 'uncertain' money only ever funds the emergency fund and goals. */
	reliability: Reliability;
	payout_schedule: string | null;
	notes: string | null;
	created_at: string;
}

export interface PlannedExpense {
	id: string;
	user_id: string;
	name: string;
	amount_minor: number;
	currency: CurrencyCode;
	type: PlannedExpenseType;
	kind: PlannedExpenseKind;
	/** Set on recurring rows. */
	frequency: Cadence | null;
	/** Set on one_time rows. */
	due_date: string | null;
	months_remaining: number | null;
	created_at: string;
}

export type GoalKind = 'emergency_fund' | 'savings';

export interface Goal {
	id: string;
	user_id: string;
	name: string;
	/** 'emergency_fund' owns the emergency fund line of the weekly budget. */
	kind: GoalKind;
	/** Null when auto_target derives it. PHP only. */
	target_centavos: number | null;
	saved_centavos: number;
	/** Lower number is funded first. */
	priority: number;
	/**
	 * The most this goal may take in one week. Null takes the whole surplus
	 * until the goal is reached, which makes the goal below it wait; a number
	 * lets the goals below it move in the same week.
	 */
	weekly_cap_centavos: number | null;
	auto_target: '3_months_recurring' | null;
	created_at: string;
}

/** A transaction not yet confirmed by Supabase (offline or in flight). */
export interface PendingTransaction {
	transaction: Transaction;
	queued_at: string;
}
