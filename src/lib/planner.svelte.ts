/**
 * Planner data: income sources, planned expenses, goals.
 *
 * Loaded on demand when the plan screen opens, not at app start, so the
 * quick-log home screen stays as fast as it is. Writes go straight to Supabase
 * with no offline queue: these rows change a few times a month, unlike logging,
 * which happens on the move.
 */
import { supabase } from './supabase';
import type { Goal, IncomeSource, PlannedExpense } from './types';

type New<T> = Omit<T, 'id' | 'user_id' | 'created_at'>;
export type NewIncomeSource = New<IncomeSource>;
export type NewPlannedExpense = New<PlannedExpense>;
export type NewGoal = New<Goal>;

/**
 * Turn a Supabase or PostgREST failure into something a person can act on.
 * Raw `TypeError: Failed to fetch` and PostgREST schema-cache strings are not
 * answers, and the planner writes direct, so both are reachable in normal use.
 */
export function friendlyError(e: unknown): string {
	const message = e instanceof Error ? e.message : String(e);
	if (/failed to fetch|fetch failed|networkerror|load failed/i.test(message)) {
		return 'no connection, so the plan could not be saved. Logging still works offline.';
	}
	if (/schema cache|column .* does not exist|PGRST2\d\d/i.test(message)) {
		return 'the database is missing a recent migration. Apply the newest file in supabase/migrations.';
	}
	return message;
}

async function fetchAll<T>(table: string, orderBy: string): Promise<T[]> {
	const { data, error } = await supabase.from(table).select().order(orderBy);
	if (error) throw new Error(error.message);
	return (data ?? []) as T[];
}

async function insert<T>(table: string, row: object): Promise<T> {
	const { data, error } = await supabase.from(table).insert(row).select().single();
	if (error) throw new Error(error.message);
	return data as T;
}

async function patch<T>(table: string, id: string, changes: object): Promise<T> {
	const { data, error } = await supabase.from(table).update(changes).eq('id', id).select().single();
	if (error) throw new Error(error.message);
	return data as T;
}

async function destroy(table: string, id: string): Promise<void> {
	const { error } = await supabase.from(table).delete().eq('id', id);
	if (error) throw new Error(error.message);
}

/** Replace one row in a list, keeping order. */
function replace<T extends { id: string }>(rows: T[], next: T): T[] {
	return rows.map((row) => (row.id === next.id ? next : row));
}

export class PlannerStore {
	incomeSources = $state<IncomeSource[]>([]);
	plannedExpenses = $state<PlannedExpense[]>([]);
	goals = $state<Goal[]>([]);
	loading = $state(true);
	loadError = $state<string | null>(null);
	private loaded = false;

	/** Idempotent: the plan screen calls this every time it mounts. */
	async load(force = false): Promise<void> {
		if (this.loaded && !force) {
			this.loading = false;
			return;
		}
		this.loading = true;
		this.loadError = null;
		try {
			const [sources, expenses, goals] = await Promise.all([
				fetchAll<IncomeSource>('income_sources', 'created_at'),
				fetchAll<PlannedExpense>('planned_expenses', 'created_at'),
				fetchAll<Goal>('goals', 'priority')
			]);
			this.incomeSources = sources;
			this.plannedExpenses = expenses;
			this.goals = goals;
			this.loaded = true;
		} catch (e) {
			this.loadError = e instanceof Error ? e.message : 'could not load the plan';
		} finally {
			this.loading = false;
		}
	}

	// -- income sources ------------------------------------------------------

	async addIncomeSource(row: NewIncomeSource): Promise<void> {
		const created = await insert<IncomeSource>('income_sources', row);
		this.incomeSources = [...this.incomeSources, created];
	}

	async updateIncomeSource(id: string, changes: Partial<NewIncomeSource>): Promise<void> {
		const next = await patch<IncomeSource>('income_sources', id, changes);
		this.incomeSources = replace(this.incomeSources, next);
	}

	async removeIncomeSource(id: string): Promise<void> {
		await destroy('income_sources', id);
		this.incomeSources = this.incomeSources.filter((s) => s.id !== id);
	}

	// -- planned expenses ----------------------------------------------------

	async addPlannedExpense(row: NewPlannedExpense): Promise<void> {
		const created = await insert<PlannedExpense>('planned_expenses', row);
		this.plannedExpenses = [...this.plannedExpenses, created];
	}

	async updatePlannedExpense(id: string, changes: Partial<NewPlannedExpense>): Promise<void> {
		const next = await patch<PlannedExpense>('planned_expenses', id, changes);
		this.plannedExpenses = replace(this.plannedExpenses, next);
	}

	async removePlannedExpense(id: string): Promise<void> {
		await destroy('planned_expenses', id);
		this.plannedExpenses = this.plannedExpenses.filter((e) => e.id !== id);
	}

	// -- goals ---------------------------------------------------------------

	async addGoal(row: NewGoal): Promise<void> {
		const created = await insert<Goal>('goals', row);
		this.goals = [...this.goals, created].sort((a, b) => a.priority - b.priority);
	}

	async updateGoal(id: string, changes: Partial<NewGoal>): Promise<void> {
		const next = await patch<Goal>('goals', id, changes);
		this.goals = replace(this.goals, next).sort((a, b) => a.priority - b.priority);
	}

	async removeGoal(id: string): Promise<void> {
		await destroy('goals', id);
		this.goals = this.goals.filter((g) => g.id !== id);
	}

	/** Drop everything on sign-out so the next user reloads their own rows. */
	reset(): void {
		this.incomeSources = [];
		this.plannedExpenses = [];
		this.goals = [];
		this.loading = true;
		this.loadError = null;
		this.loaded = false;
	}
}

export const planner = new PlannerStore();
