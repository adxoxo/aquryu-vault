/**
 * The planning engine. Pure math over the planner rows: no AI, no network, and
 * no clock of its own (every call takes `now`), so every rule below is unit
 * tested and the numbers are exact rather than plausible.
 *
 * Everything is integer centavos. USD amounts convert through the same integer
 * path as USD income (money.ts), at the rate passed in.
 *
 * Monthly to weekly is annualised: 12 months over 52 weeks, not "a month is
 * four weeks". Four-week months would under-fund the year by about 8%.
 *
 * The allocation order is fixed:
 *   1. bills and subscriptions, plus a slice of any one_time payment due
 *      inside this period
 *   2. debt
 *   3. the food and enjoyment floors, reserved before anything is saved, so a
 *      goal can never starve the week
 *   4. emergency fund, until its target or its own weekly cap
 *   5. named goals, in priority order
 *   6. whatever is left over goes to enjoyment
 *
 * A goal with no weekly cap takes the whole surplus until it is reached, so the
 * goal below it waits. A goal with a cap takes at most that much and passes the
 * rest down, which is how several goals move in the same week. Both behaviours
 * live in one nullable column rather than a mode switch.
 *
 * Uncertain income is never part of that waterfall. It is added on top, to the
 * emergency fund and then to goals, so a month where it does not arrive costs
 * nothing that was already committed. If confirmed income cannot cover the
 * bills plus the two floors, the result carries a shortfall warning instead of
 * a budget that only works on paper.
 */
import type { Goal, IncomeSource, PlannedExpense, Reliability } from './types';
import type { Cadence, CurrencyCode } from './types';
import { addDays, localDayKey, parseDayKey, periodRange, startOfDay } from './dates';
import { formatCentavos, rateToMicro, usdCentsToCentavos } from './money';

const MONTHS_PER_YEAR = 12;
const WEEKS_PER_YEAR = 52;
const DAY_MS = 86_400_000;
/**
 * How far ahead the weekly reserve starts saving for a dated payment. Five
 * weeks, so a payment early next month is already being set aside for, while
 * something three months out does not distort this week.
 */
const RESERVE_HORIZON_DAYS = 35;

export interface PlannerInput {
	now: Date;
	/** Pesos per dollar. Null means USD rows cannot be converted yet. */
	usd_php_rate: number | null;
	income_sources: IncomeSource[];
	planned_expenses: PlannedExpense[];
	goals: Goal[];
	food_floor_centavos: number;
	enjoyment_floor_centavos: number;
	/** settings.weekly_budget_target_centavos, only to check it for drift. */
	weekly_spending_target_centavos: number;
}

export interface SubscriptionLine {
	/** The planned_expenses row, so lists can key on something unique. */
	id: string;
	name: string;
	monthly_centavos: number;
	weekly_centavos: number;
}

export interface ExpenseLine {
	id: string;
	name: string;
	centavos: number;
	due_date_or_frequency: string;
}

export interface IncomeLine {
	/** The income_sources row, so the screen can show the converted figure. */
	id: string;
	name: string;
	monthly_centavos: number;
	reliability: Reliability;
}

export interface GoalAllocation {
	goal: Goal;
	name: string;
	weekly_centavos: number;
	/** How much of weekly_centavos depends on income tagged uncertain. */
	from_uncertain_centavos: number;
}

export interface GoalProjection {
	id: string;
	name: string;
	/** How much of the weekly pace behind this date is uncertain income. */
	from_uncertain_centavos: number;
	/** Null when nothing is allocated to it, so it never arrives. */
	weeks_to_target: number | null;
	projected_date: string | null;
}

export interface WeeklyBudget {
	bills_and_subscriptions_centavos: number;
	debt_centavos: number;
	emergency_fund_centavos: number;
	emergency_fund_from_uncertain_centavos: number;
	goals: GoalAllocation[];
	food_centavos: number;
	enjoyment_centavos: number;
}

export interface PlanResult {
	subscriptions: SubscriptionLine[];
	/** Recurring cost per month, which is what the emergency fund target uses. */
	recurring_monthly_centavos: number;
	predicted_total_expense_centavos: number;
	predicted_breakdown: ExpenseLine[];
	income: IncomeLine[];
	net_reliable_weekly_income_centavos: number;
	uncertain_weekly_income_centavos: number;
	/** What the week needs beyond reliable income. 0 when it balances. */
	shortfall_centavos: number;
	/** How much of that gap uncertain income would cover if it lands. */
	shortfall_covered_by_uncertain_centavos: number;
	weekly_budget: WeeklyBudget;
	goal_projections: GoalProjection[];
	warnings: string[];
}

/** PHP centavos for any planned amount, or null when a USD row has no rate. */
function toCentavos(
	amountMinor: number,
	currency: CurrencyCode,
	rateMicro: bigint | null
): number | null {
	if (currency === 'PHP') return amountMinor;
	if (rateMicro === null) return null;
	return usdCentsToCentavos(amountMinor, rateMicro);
}

function perMonth(centavos: number, frequency: Cadence): number {
	if (frequency === 'monthly') return centavos;
	if (frequency === 'weekly') return Math.round((centavos * WEEKS_PER_YEAR) / MONTHS_PER_YEAR);
	return Math.round(centavos / MONTHS_PER_YEAR);
}

/** Monthly centavos → weekly centavos, annualised. */
export function perWeek(monthlyCentavos: number): number {
	return Math.round((monthlyCentavos * MONTHS_PER_YEAR) / WEEKS_PER_YEAR);
}

/** A goal's target: explicit if set, otherwise derived from recurring cost. */
export function goalTarget(goal: Goal, recurringMonthlyCentavos: number): number {
	if (goal.target_centavos !== null) return goal.target_centavos;
	if (goal.auto_target === '3_months_recurring') return recurringMonthlyCentavos * 3;
	return 0;
}

export function plan(input: PlannerInput): PlanResult {
	const warnings: string[] = [];
	const rate = input.usd_php_rate !== null && input.usd_php_rate > 0 ? input.usd_php_rate : null;
	const rateMicro = rate === null ? null : rateToMicro(rate);
	const period = periodRange('monthly', input.now);
	const today = startOfDay(input.now);
	/** Rows skipped because a USD amount had no rate to convert with. */
	const unconverted: string[] = [];

	// -- income --------------------------------------------------------------
	const income: IncomeLine[] = [];
	let confirmedMonthly = 0;
	let uncertainMonthly = 0;
	for (const source of input.income_sources) {
		const centavos = toCentavos(source.amount_minor, source.currency, rateMicro);
		if (centavos === null) {
			unconverted.push(source.name);
			continue;
		}
		const monthly = perMonth(centavos, source.frequency);
		if (source.reliability === 'confirmed') confirmedMonthly += monthly;
		else uncertainMonthly += monthly;
		income.push({
			id: source.id,
			name: source.name,
			monthly_centavos: monthly,
			reliability: source.reliability
		});
	}

	// -- expenses ------------------------------------------------------------
	const subscriptions: SubscriptionLine[] = [];
	const breakdown: ExpenseLine[] = [];
	const endingDebts: string[] = [];
	let billsMonthly = 0; // bills + subscriptions
	let debtMonthly = 0;
	let oneTimeThisPeriod = 0;
	/** One_time payments spread over the weeks left until they are due. */
	let oneTimeWeeklySlice = 0;

	for (const expense of input.planned_expenses) {
		const centavos = toCentavos(expense.amount_minor, expense.currency, rateMicro);
		if (centavos === null) {
			unconverted.push(expense.name);
			continue;
		}

		if (expense.type === 'recurring') {
			const frequency = expense.frequency ?? 'monthly';
			const monthly = perMonth(centavos, frequency);
			if (expense.kind === 'debt') {
				debtMonthly += monthly;
				if (expense.months_remaining !== null && expense.months_remaining > 0) {
					endingDebts.push(
						`${expense.name} has ${expense.months_remaining} month${expense.months_remaining === 1 ? '' : 's'} left, freeing ${formatCentavos(monthly)} a month`
					);
				}
			} else {
				billsMonthly += monthly;
			}
			if (expense.kind === 'subscription') {
				subscriptions.push({
					id: expense.id,
					name: expense.name,
					monthly_centavos: monthly,
					weekly_centavos: perWeek(monthly)
				});
			}
			breakdown.push({
				id: expense.id,
				name: expense.name,
				centavos: monthly,
				due_date_or_frequency: frequency
			});
			continue;
		}

		// one_time. The DB constrains due_date to be present here, but an Invalid
		// Date would sail past every comparison below and turn the whole plan into
		// NaN, so it is checked rather than cast.
		if (!expense.due_date) continue;
		const due = parseDayKey(expense.due_date);
		if (Number.isNaN(due.getTime())) continue;

		// Two jobs, two windows. The predicted total is the calendar month, which
		// is what the spec asks for. The weekly reserve has to look forward past
		// the month boundary, and must never forget a payment already overdue.
		if (due >= period.start && due < period.end) {
			oneTimeThisPeriod += centavos;
			breakdown.push({
				id: expense.id,
				name: expense.name,
				centavos,
				due_date_or_frequency: expense.due_date
			});
		}
		// Round to whole days BEFORE dividing into weeks: a DST shift makes the
		// millisecond gap 169 or 167 hours, and ceil() on 1.006 weeks would
		// silently halve the amount set aside.
		const daysLeft = Math.round((due.getTime() - today.getTime()) / DAY_MS);
		if (daysLeft > RESERVE_HORIZON_DAYS) continue;
		const weeksLeft = Math.max(1, Math.ceil(daysLeft / 7));
		const slice = Math.ceil(centavos / weeksLeft);
		oneTimeWeeklySlice += slice;
		warnings.push(
			daysLeft < 0
				? `${expense.name} of ${formatCentavos(centavos)} was due ${expense.due_date} and is still unpaid. The full amount sits on this week's bills line.`
				: `${expense.name} of ${formatCentavos(centavos)} is due ${expense.due_date}, so ${formatCentavos(slice)} of the weekly bills line is set aside for it.`
		);
	}

	const recurringMonthly = billsMonthly + debtMonthly;

	// -- weekly waterfall ----------------------------------------------------
	const billsWeekly = perWeek(billsMonthly) + oneTimeWeeklySlice;
	const debtWeekly = perWeek(debtMonthly);
	const confirmedWeekly = perWeek(confirmedMonthly);
	const uncertainWeekly = perWeek(uncertainMonthly);

	// Bills, debt, food and fun are all reported at full need: that is what the
	// week costs whether or not income covers it. Truncating the two floors to
	// whatever survived would describe a week nobody can live, which is exactly
	// what the spec's shortfall rule exists to prevent.
	const food = input.food_floor_centavos;
	let enjoyment = input.enjoyment_floor_centavos;
	const minimumViable = billsWeekly + debtWeekly + food + enjoyment;
	let available = confirmedWeekly - minimumViable;
	const gap = Math.max(-available, 0);
	const shortfall = gap > 0;

	const sortedGoals = [...input.goals].sort(
		(a, b) => a.priority - b.priority || a.created_at.localeCompare(b.created_at)
	);
	// Only one goal can own the emergency fund line: the highest priority one.
	const emergencyGoal = sortedGoals.find((g) => g.kind === 'emergency_fund') ?? null;
	const namedGoals = sortedGoals.filter((g) => g !== emergencyGoal);
	const extraEmergencyGoals = namedGoals.filter((g) => g.kind === 'emergency_fund');

	const goalNeed = (goal: Goal) =>
		Math.max(goalTarget(goal, recurringMonthly) - goal.saved_centavos, 0);

	/**
	 * The most a goal may still take this week: its cap when one is set,
	 * otherwise everything it needs. A capped goal leaves the rest for the goal
	 * below it, which is how several goals move in the same week; an uncapped one
	 * takes the whole surplus and the goals below it wait.
	 */
	const weeklyRoom = (goal: Goal, alreadyGiven = 0) =>
		Math.max(
			Math.min(goalNeed(goal), goal.weekly_cap_centavos ?? Number.MAX_SAFE_INTEGER) - alreadyGiven,
			0
		);

	let emergencyFund = 0;
	if (emergencyGoal) {
		emergencyFund = Math.min(weeklyRoom(emergencyGoal), Math.max(available, 0));
		available -= emergencyFund;
	}

	// Priority order, each goal taking what its cap allows before the next one
	// is offered anything.
	const goalAllocations: GoalAllocation[] = namedGoals.map((goal) => {
		const give = Math.min(weeklyRoom(goal), Math.max(available, 0));
		available -= give;
		return { goal, name: goal.name, weekly_centavos: give, from_uncertain_centavos: 0 };
	});

	// Uncertain income on top, emergency fund first, then goals in order. Never
	// into food, fun, bills, or debt. Caps apply here too, so uncertain money
	// cannot push a goal past the pace its owner set.
	let upside = Math.max(uncertainWeekly, 0);
	// Uncertain money's first job is closing a shortfall. Saving while the week
	// cannot be fed is not a plan, and this is the only money left to do it with.
	// It still never funds a fixed cost out of the baseline: the shortfall is
	// reported, and this only says what would cover it if the money lands.
	const gapFromUncertain = Math.min(gap, upside);
	upside -= gapFromUncertain;
	let emergencyFromUncertain = 0;
	if (emergencyGoal && upside > 0) {
		const add = Math.min(weeklyRoom(emergencyGoal, emergencyFund), upside);
		emergencyFund += add;
		emergencyFromUncertain = add;
		upside -= add;
	}
	for (const allocation of goalAllocations) {
		if (upside <= 0) break;
		const add = Math.min(weeklyRoom(allocation.goal, allocation.weekly_centavos), upside);
		allocation.weekly_centavos += add;
		allocation.from_uncertain_centavos = add;
		upside -= add;
	}

	// Whatever the caps and the targets did not claim becomes this week's to
	// enjoy. Leftover uncertain income is deliberately not spent here: it stays
	// unallocated rather than becoming lifestyle.
	const surplusPastCaps = Math.max(available, 0);
	if (available > 0) {
		enjoyment += available;
		available = 0;
	}

	// -- projections ---------------------------------------------------------
	const projectionFor = (name: string, goal: Goal, weekly: number): GoalProjection => {
		const base = { id: goal.id, name, from_uncertain_centavos: 0 };
		// An auto target of three months of nothing is not a target that was met.
		// Without this, a goal added before any standing cost reports "reached".
		if (goalTarget(goal, recurringMonthly) <= 0) {
			return { ...base, weeks_to_target: null, projected_date: null };
		}
		const remaining = goalNeed(goal);
		if (remaining === 0) return { ...base, weeks_to_target: 0, projected_date: localDayKey(today) };
		if (weekly <= 0) return { ...base, weeks_to_target: null, projected_date: null };
		const weeks = Math.ceil(remaining / weekly);
		return {
			...base,
			weeks_to_target: weeks,
			projected_date: localDayKey(addDays(today, weeks * 7))
		};
	};

	const goalProjections: GoalProjection[] = [];
	if (emergencyGoal) {
		goalProjections.push({
			...projectionFor(emergencyGoal.name, emergencyGoal, emergencyFund),
			from_uncertain_centavos: emergencyFromUncertain
		});
	}
	for (const allocation of goalAllocations) {
		goalProjections.push({
			...projectionFor(allocation.name, allocation.goal, allocation.weekly_centavos),
			from_uncertain_centavos: allocation.from_uncertain_centavos
		});
	}

	// -- the rest of the warnings -------------------------------------------
	if (shortfall) {
		const covered =
			gapFromUncertain >= gap
				? ' Uncertain income would cover it if it lands.'
				: gapFromUncertain > 0
					? ` Uncertain income would cover ${formatCentavos(gapFromUncertain)} of it, leaving ${formatCentavos(gap - gapFromUncertain)}.`
					: '';
		warnings.unshift(
			`Shortfall: confirmed income is ${formatCentavos(confirmedWeekly)} a week but the bills, debt, and the food and fun floors need ${formatCentavos(minimumViable)}. Short by ${formatCentavos(gap)} a week.${covered}`
		);
	}
	if (unconverted.length > 0) {
		warnings.push(
			`No USD to PHP rate, so ${unconverted.join(', ')} ${unconverted.length === 1 ? 'is' : 'are'} left out of every number here. Set a rate in Settings.`
		);
	}
	if (input.income_sources.length === 0) {
		warnings.push('No income sources yet, so there is nothing to budget.');
	} else if (confirmedMonthly === 0 && unconverted.length === 0) {
		warnings.push(
			'Every income source is tagged uncertain, so the weekly budget has no baseline to stand on.'
		);
	}
	if (!emergencyGoal) {
		warnings.push(
			`No emergency fund goal yet. Three months of recurring cost would be ${formatCentavos(recurringMonthly * 3)}.`
		);
	}
	const targetless = sortedGoals.filter((g) => goalTarget(g, recurringMonthly) <= 0);
	if (targetless.length > 0) {
		warnings.push(
			`${targetless.map((g) => g.name).join(', ')} has no target to aim at yet: it is set to three months of recurring cost and no standing costs are recorded. Add your bills, or set an amount instead.`
		);
	}
	const uncertainInPlan =
		emergencyFromUncertain + goalAllocations.reduce((sum, a) => sum + a.from_uncertain_centavos, 0);
	if (uncertainInPlan > 0) {
		warnings.push(
			`${formatCentavos(uncertainInPlan)} of the weekly saving depends on income tagged uncertain. If it does not arrive, only saving slows down.`
		);
	}
	if (upside > 0) {
		const cappedOut =
			sortedGoals.length > 0 &&
			((emergencyGoal !== null && goalNeed(emergencyGoal) > emergencyFund) ||
				goalAllocations.some((a) => goalNeed(a.goal) > a.weekly_centavos));
		warnings.push(
			sortedGoals.length === 0
				? `${formatCentavos(upside)} a week of uncertain income has nothing to save toward yet and is left unallocated. Add a goal.`
				: cappedOut
					? `${formatCentavos(upside)} a week of uncertain income is left unallocated because every goal is already at its weekly cap. Raise a cap to put it to work.`
					: `${formatCentavos(upside)} a week of uncertain income is past every goal target and left unallocated on purpose.`
		);
	}
	// A capped week can leave money over while goals are still unreached. That is
	// the cap doing its job, but it should not look like an accident.
	const stillSaving =
		(emergencyGoal !== null && goalNeed(emergencyGoal) > emergencyFund) ||
		goalAllocations.some((a) => goalNeed(a.goal) > a.weekly_centavos);
	if (surplusPastCaps > 0 && stillSaving) {
		warnings.push(
			`${formatCentavos(surplusPastCaps)} a week is left over after every weekly cap and went to enjoyment. Raise a cap to save it instead.`
		);
	}
	if (extraEmergencyGoals.length > 0) {
		warnings.push(
			`Only one goal can hold the emergency fund line, so ${extraEmergencyGoals.map((g) => g.name).join(', ')} ${extraEmergencyGoals.length === 1 ? 'is' : 'are'} treated as an ordinary savings goal.`
		);
	}
	// During a shortfall nothing took the surplus because there was none, so
	// blaming higher-priority goals would point at the wrong fix.
	const starved = shortfall
		? []
		: goalAllocations.filter((a) => a.weekly_centavos === 0 && goalNeed(a.goal) > 0);
	if (starved.length > 0) {
		warnings.push(
			`${starved.map((a) => a.name).join(', ')} ${starved.length === 1 ? 'gets' : 'get'} nothing this week. Higher-priority goals take the whole surplus first.`
		);
	}
	// The pace bar on the log screen measures logged spend against a hand-typed
	// target. Compared against the plan's steady-state outflow, not this week's,
	// so a one-time payment does not make it look wrong.
	const steadyOutflow = perWeek(billsMonthly) + debtWeekly + food + enjoyment;
	const target = input.weekly_spending_target_centavos;
	if (target > 0 && steadyOutflow > 0 && Math.abs(target - steadyOutflow) * 10 > steadyOutflow) {
		warnings.push(
			`The pace bar measures the week against ${formatCentavos(target)}, but this plan needs ${formatCentavos(steadyOutflow)} a week. Update the weekly spending target in Settings.`
		);
	}
	warnings.push(...endingDebts);

	return {
		subscriptions,
		recurring_monthly_centavos: recurringMonthly,
		predicted_total_expense_centavos: recurringMonthly + oneTimeThisPeriod,
		predicted_breakdown: breakdown,
		income,
		net_reliable_weekly_income_centavos: confirmedWeekly,
		uncertain_weekly_income_centavos: uncertainWeekly,
		shortfall_centavos: gap,
		shortfall_covered_by_uncertain_centavos: gapFromUncertain,
		weekly_budget: {
			bills_and_subscriptions_centavos: billsWeekly,
			debt_centavos: debtWeekly,
			emergency_fund_centavos: emergencyFund,
			emergency_fund_from_uncertain_centavos: emergencyFromUncertain,
			goals: goalAllocations,
			food_centavos: food,
			enjoyment_centavos: enjoyment
		},
		goal_projections: goalProjections,
		warnings
	};
}
