import { describe, expect, it } from 'vitest';
import type { Goal, IncomeSource, PlannedExpense } from './types';
import { plan, perWeek, type PlannerInput } from './planner';

// -- factories ---------------------------------------------------------------

let seq = 0;
const id = () => `id-${++seq}`;

const source = (over: Partial<IncomeSource> = {}): IncomeSource => ({
	id: id(),
	user_id: 'u',
	name: 'Source',
	amount_minor: 100_000,
	currency: 'PHP',
	frequency: 'monthly',
	reliability: 'confirmed',
	payout_schedule: null,
	notes: null,
	created_at: '2026-07-01T00:00:00.000Z',
	...over
});

const expense = (over: Partial<PlannedExpense> = {}): PlannedExpense => ({
	id: id(),
	user_id: 'u',
	name: 'Expense',
	amount_minor: 100_000,
	currency: 'PHP',
	type: 'recurring',
	kind: 'bill',
	frequency: 'monthly',
	due_date: null,
	months_remaining: null,
	created_at: '2026-07-01T00:00:00.000Z',
	...over
});

const goal = (over: Partial<Goal> = {}): Goal => ({
	id: id(),
	user_id: 'u',
	name: 'Goal',
	kind: 'savings',
	target_centavos: 1_000_000,
	saved_centavos: 0,
	priority: 10,
	weekly_cap_centavos: null,
	auto_target: null,
	created_at: '2026-07-01T00:00:00.000Z',
	...over
});

const input = (over: Partial<PlannerInput> = {}): PlannerInput => ({
	now: new Date(2026, 6, 29, 9, 0, 0), // Wed 2026-07-29
	usd_php_rate: 61.7,
	income_sources: [],
	planned_expenses: [],
	goals: [],
	food_floor_centavos: 150_000, // ₱1,500
	enjoyment_floor_centavos: 50_000, // ₱500
	weekly_spending_target_centavos: 0, // off unless a test is checking drift
	...over
});

// -- the pasted contract, as a fixture --------------------------------------
// The example from the engine spec: $800 confirmed, $800 uncertain, four
// recurring costs, a ₱15,000 payment due in two days, and two goals.

const specInput = input({
	income_sources: [
		source({
			name: 'Main job',
			amount_minor: 80_000,
			currency: 'USD',
			reliability: 'confirmed',
			payout_schedule: 'weekly_friday'
		}),
		source({
			name: 'Trial retainer',
			amount_minor: 80_000,
			currency: 'USD',
			reliability: 'uncertain',
			notes: 'may become 1200 USD/month if retained'
		})
	],
	planned_expenses: [
		expense({ name: 'Electricity + internet', amount_minor: 350_000 }),
		expense({
			name: 'Skool community',
			amount_minor: 6_000,
			currency: 'USD',
			kind: 'subscription'
		}),
		expense({ name: 'Claude Pro', amount_minor: 2_000, currency: 'USD', kind: 'subscription' }),
		expense({
			name: 'Brother debt',
			amount_minor: 280_000,
			kind: 'debt',
			months_remaining: 7
		}),
		expense({
			name: 'One-time payment',
			amount_minor: 1_500_000,
			type: 'one_time',
			kind: 'bill',
			frequency: null,
			due_date: '2026-07-31'
		})
	],
	goals: [
		goal({
			name: 'Emergency fund',
			kind: 'emergency_fund',
			target_centavos: null,
			auto_target: '3_months_recurring',
			priority: 1
		}),
		goal({ name: 'MacBook', target_centavos: 7_500_000, priority: 2 })
	]
});

describe('plan, against the spec example', () => {
	const result = plan(specInput);

	it('converts USD income at the rate passed in', () => {
		// $800 × 61.7 = ₱49,360 exactly, both sources.
		expect(result.income.map((i) => i.monthly_centavos)).toEqual([4_936_000, 4_936_000]);
		expect(result.income.map((i) => i.reliability)).toEqual(['confirmed', 'uncertain']);
	});

	it('builds the weekly baseline on confirmed income only', () => {
		expect(result.net_reliable_weekly_income_centavos).toBe(perWeek(4_936_000)); // ₱11,390.77
		expect(result.uncertain_weekly_income_centavos).toBe(perWeek(4_936_000));
	});

	it('predicts recurring cost plus the one_time due inside the period', () => {
		// ₱3,500 + $60 + $20 + ₱2,800 recurring = ₱11,236, plus ₱15,000 due Jul 31.
		expect(result.predicted_total_expense_centavos).toBe(1_123_600 + 1_500_000);
		expect(result.predicted_breakdown).toHaveLength(5);
	});

	it('lists only subscriptions as subscriptions', () => {
		expect(result.subscriptions.map((s) => s.name)).toEqual(['Skool community', 'Claude Pro']);
		expect(result.subscriptions[0]).toMatchObject({
			name: 'Skool community',
			monthly_centavos: 370_200,
			weekly_centavos: perWeek(370_200)
		});
	});

	it('loads the whole one_time payment on this week, since it is due in two days', () => {
		expect(result.weekly_budget.bills_and_subscriptions_centavos).toBe(
			perWeek(843_600) + 1_500_000
		);
		expect(result.weekly_budget.debt_centavos).toBe(perWeek(280_000));
	});

	it('reports a shortfall without pretending the week can be lived on nothing', () => {
		expect(result.warnings[0]).toContain('Shortfall');
		// The two floors are reported at full need, the same as bills and debt.
		expect(result.weekly_budget.food_centavos).toBe(150_000);
		expect(result.weekly_budget.enjoyment_centavos).toBe(50_000);
		// bills 1,694,677 + debt 64,615 + 150,000 + 50,000 - income 1,139,077
		expect(result.shortfall_centavos).toBe(820_215);
	});

	it('spends uncertain income on the gap before it saves any of it', () => {
		expect(result.shortfall_covered_by_uncertain_centavos).toBe(820_215);
		// What is left of the uncertain week after closing the gap.
		expect(result.weekly_budget.emergency_fund_centavos).toBe(perWeek(4_936_000) - 820_215);
		expect(result.warnings[0]).toContain('Uncertain income would cover it');
	});

	it('funds the emergency fund only out of what uncertain income has left', () => {
		const weekly = result.weekly_budget.emergency_fund_centavos;
		expect(result.weekly_budget.emergency_fund_from_uncertain_centavos).toBe(weekly);
		expect(result.warnings.join(' ')).toContain('depends on income tagged uncertain');
	});

	it('projects the emergency fund from its own allocation and leaves the MacBook open', () => {
		// ₱33,708 target at ₱3,188.62 a week (what is left of the uncertain week
		// after the shortfall) → 11 weeks.
		expect(result.goal_projections[0]).toMatchObject({
			name: 'Emergency fund',
			weeks_to_target: 11,
			projected_date: '2026-10-14'
		});
		expect(result.goal_projections[1]).toMatchObject({
			name: 'MacBook',
			weeks_to_target: null,
			projected_date: null
		});
		// This example is a shortfall, so nothing took the surplus. The plan must
		// not blame a higher-priority goal for the MacBook getting nothing.
		expect(result.warnings.join(' ')).not.toContain('take the whole surplus first');
	});

	it('flags the debt that is about to end', () => {
		expect(result.warnings.join(' ')).toContain('Brother debt has 7 months left');
	});
});

describe('perWeek', () => {
	it('annualises instead of treating a month as four weeks', () => {
		expect(perWeek(1_200_000)).toBe(276_923); // ₱12,000/month → ₱2,769.23/week
		expect(perWeek(1_200_000)).not.toBe(300_000);
	});
});

// -- a solvent week ---------------------------------------------------------

const solvent = () =>
	input({
		income_sources: [source({ name: 'Salary', amount_minor: 10_000_000 })], // ₱100,000/month
		planned_expenses: [expense({ name: 'Rent', amount_minor: 1_000_000 })], // ₱10,000/month
		goals: [
			goal({
				name: 'Emergency fund',
				kind: 'emergency_fund',
				target_centavos: null,
				auto_target: '3_months_recurring',
				priority: 1
			}),
			goal({ name: 'MacBook', target_centavos: 7_500_000, priority: 2 })
		]
	});

describe('allocation order', () => {
	it('reserves the food and enjoyment floors before saving anything', () => {
		const result = plan(solvent());
		expect(result.weekly_budget.food_centavos).toBe(150_000);
		expect(result.weekly_budget.enjoyment_centavos).toBe(50_000);
		expect(result.weekly_budget.emergency_fund_centavos).toBeGreaterThan(0);
	});

	it('derives the emergency fund target from three months of recurring cost', () => {
		const result = plan(solvent());
		// ₱10,000 × 3 = ₱30,000 to go, ₱18,769.23 a week → 2 weeks.
		expect(result.goal_projections[0].weeks_to_target).toBe(2);
		expect(result.goal_projections[0].projected_date).toBe('2026-08-12');
	});

	it('gives the top goal the whole surplus and warns about the one below it', () => {
		const base = solvent();
		const funded = plan({
			...base,
			goals: [
				goal({
					name: 'Emergency fund',
					kind: 'emergency_fund',
					target_centavos: 3_000_000,
					saved_centavos: 3_000_000,
					priority: 1
				}),
				goal({ name: 'MacBook', target_centavos: 7_500_000, priority: 2 }),
				goal({ name: 'Phone', target_centavos: 3_000_000, priority: 3 })
			]
		});
		expect(funded.weekly_budget.emergency_fund_centavos).toBe(0);
		expect(funded.weekly_budget.goals[0].name).toBe('MacBook');
		expect(funded.weekly_budget.goals[0].weekly_centavos).toBeGreaterThan(0);
		expect(funded.weekly_budget.goals[1]).toMatchObject({ name: 'Phone', weekly_centavos: 0 });
		expect(funded.warnings.join(' ')).toContain('Phone gets nothing this week');
	});

	it('sends a surplus past every goal to enjoyment, not to a goal', () => {
		const result = plan({
			...solvent(),
			goals: [goal({ name: 'MacBook', target_centavos: 100_000, priority: 1 })]
		});
		expect(result.weekly_budget.goals[0].weekly_centavos).toBe(100_000);
		expect(result.weekly_budget.enjoyment_centavos).toBeGreaterThan(50_000);
	});
});

describe('weekly caps', () => {
	it('funds several goals in the same week when each one is capped', () => {
		const result = plan({
			...solvent(),
			goals: [
				goal({ name: 'MacBook', target_centavos: 7_500_000, priority: 1, weekly_cap_centavos: 100_000 }),
				goal({ name: 'Laptop', target_centavos: 5_000_000, priority: 2, weekly_cap_centavos: 50_000 })
			]
		});
		expect(result.weekly_budget.goals.map((g) => [g.name, g.weekly_centavos])).toEqual([
			['MacBook', 100_000],
			['Laptop', 50_000]
		]);
		// Both have a date, neither is waiting on the other.
		expect(result.goal_projections.map((p) => p.weeks_to_target)).toEqual([75, 100]);
	});

	it('leaves an uncapped top goal taking the whole surplus, as before', () => {
		const result = plan({
			...solvent(),
			goals: [
				goal({ name: 'MacBook', target_centavos: 7_500_000, priority: 1 }),
				goal({ name: 'Laptop', target_centavos: 5_000_000, priority: 2, weekly_cap_centavos: 50_000 })
			]
		});
		expect(result.weekly_budget.goals[0].weekly_centavos).toBeGreaterThan(1_000_000);
		expect(result.weekly_budget.goals[1].weekly_centavos).toBe(0);
	});

	it('caps the emergency fund too and passes the rest down', () => {
		const result = plan({
			...solvent(),
			goals: [
				goal({
					name: 'Emergency fund',
					kind: 'emergency_fund',
					target_centavos: null,
					auto_target: '3_months_recurring',
					priority: 1,
					weekly_cap_centavos: 80_000
				}),
				goal({ name: 'MacBook', target_centavos: 7_500_000, priority: 2, weekly_cap_centavos: 120_000 })
			]
		});
		expect(result.weekly_budget.emergency_fund_centavos).toBe(80_000);
		expect(result.weekly_budget.goals[0].weekly_centavos).toBe(120_000);
	});

	it('never gives a goal more than its cap, even from uncertain income', () => {
		const base = solvent();
		const result = plan({
			...base,
			income_sources: [
				...base.income_sources,
				source({ name: 'Trial retainer', amount_minor: 5_000_000, reliability: 'uncertain' })
			],
			goals: [
				goal({ name: 'MacBook', target_centavos: 7_500_000, priority: 1, weekly_cap_centavos: 100_000 })
			]
		});
		expect(result.weekly_budget.goals[0].weekly_centavos).toBe(100_000);
		expect(result.weekly_budget.goals[0].from_uncertain_centavos).toBe(0);
	});

	it('says when a cap left money over instead of saving it', () => {
		const result = plan({
			...solvent(),
			goals: [
				goal({ name: 'MacBook', target_centavos: 7_500_000, priority: 1, weekly_cap_centavos: 100_000 })
			]
		});
		expect(result.warnings.join(' ')).toContain('left over after every weekly cap');
		expect(result.weekly_budget.enjoyment_centavos).toBeGreaterThan(50_000);
	});

	it('does not complain about leftovers once every goal is reached', () => {
		const result = plan({
			...solvent(),
			goals: [
				goal({
					name: 'MacBook',
					target_centavos: 100_000,
					saved_centavos: 100_000,
					weekly_cap_centavos: 50_000
				})
			]
		});
		expect(result.warnings.join(' ')).not.toContain('left over after every weekly cap');
	});
});

describe('uncertain income', () => {
	const withUncertain = () => {
		const base = solvent();
		return plan({
			...base,
			income_sources: [
				...base.income_sources,
				source({ name: 'Trial retainer', amount_minor: 5_000_000, reliability: 'uncertain' })
			]
		});
	};

	it('never moves the fixed lines or the floors', () => {
		const baseline = plan(solvent());
		const result = withUncertain();
		expect(result.weekly_budget.bills_and_subscriptions_centavos).toBe(
			baseline.weekly_budget.bills_and_subscriptions_centavos
		);
		expect(result.weekly_budget.food_centavos).toBe(baseline.weekly_budget.food_centavos);
		expect(result.weekly_budget.enjoyment_centavos).toBe(baseline.weekly_budget.enjoyment_centavos);
		expect(result.net_reliable_weekly_income_centavos).toBe(
			baseline.net_reliable_weekly_income_centavos
		);
	});

	it('accelerates the emergency fund and says how much of it is uncertain', () => {
		const baseline = plan(solvent());
		const result = withUncertain();
		expect(result.weekly_budget.emergency_fund_centavos).toBeGreaterThan(
			baseline.weekly_budget.emergency_fund_centavos
		);
		expect(result.weekly_budget.emergency_fund_from_uncertain_centavos).toBe(
			result.weekly_budget.emergency_fund_centavos -
				baseline.weekly_budget.emergency_fund_centavos
		);
	});

	it('leaves uncertain money past every target unallocated', () => {
		const result = plan({
			...solvent(),
			income_sources: [
				source({ name: 'Salary', amount_minor: 10_000_000 }),
				source({ name: 'Windfall', amount_minor: 50_000_000, reliability: 'uncertain' })
			],
			goals: [goal({ name: 'MacBook', target_centavos: 100_000, priority: 1 })]
		});
		expect(result.warnings.join(' ')).toContain('left unallocated on purpose');
	});
});

describe('edges', () => {
	it('keeps next month out of the month total but still reserves for it', () => {
		const result = plan(
			input({
				planned_expenses: [
					expense({
						name: 'Due in three days, next month',
						amount_minor: 1_500_000,
						type: 'one_time',
						frequency: null,
						due_date: '2026-08-01'
					})
				]
			})
		);
		// Not this month's cost...
		expect(result.predicted_total_expense_centavos).toBe(0);
		// ...but three days away, so the whole thing sits on this week.
		expect(result.weekly_budget.bills_and_subscriptions_centavos).toBe(1_500_000);
	});

	it('does not reserve for a payment beyond the horizon', () => {
		const result = plan(
			input({
				planned_expenses: [
					expense({
						name: 'Christmas',
						amount_minor: 1_500_000,
						type: 'one_time',
						frequency: null,
						due_date: '2026-12-31'
					})
				]
			})
		);
		expect(result.weekly_budget.bills_and_subscriptions_centavos).toBe(0);
	});

	it('never forgets an overdue payment, even from a previous month', () => {
		const result = plan(
			input({
				planned_expenses: [
					expense({
						name: 'Missed last month',
						amount_minor: 700_000,
						type: 'one_time',
						frequency: null,
						due_date: '2026-06-30'
					})
				]
			})
		);
		expect(result.weekly_budget.bills_and_subscriptions_centavos).toBe(700_000);
		expect(result.warnings.join(' ')).toContain('was due 2026-06-30 and is still unpaid');
	});

	it('puts an overdue payment entirely on this week and says so', () => {
		const result = plan(
			input({
				planned_expenses: [
					expense({
						name: 'Missed bill',
						amount_minor: 1_500_000,
						type: 'one_time',
						frequency: null,
						due_date: '2026-07-20'
					})
				]
			})
		);
		expect(result.weekly_budget.bills_and_subscriptions_centavos).toBe(1_500_000);
		expect(result.warnings.join(' ')).toContain('was due 2026-07-20');
	});

	it('leaves USD rows out and names them when there is no rate', () => {
		const result = plan(
			input({
				usd_php_rate: null,
				income_sources: [source({ name: 'Main job', amount_minor: 80_000, currency: 'USD' })],
				planned_expenses: [expense({ name: 'Claude Pro', amount_minor: 2_000, currency: 'USD' })]
			})
		);
		expect(result.income).toHaveLength(0);
		expect(result.predicted_total_expense_centavos).toBe(0);
		expect(result.warnings.join(' ')).toContain('Main job, Claude Pro');
	});

	it('says so when a second goal claims the emergency fund line', () => {
		const result = plan({
			...solvent(),
			goals: [
				goal({ name: 'Cash buffer', kind: 'emergency_fund', target_centavos: 3_000_000, priority: 1 }),
				goal({ name: 'Second fund', kind: 'emergency_fund', target_centavos: 3_000_000, priority: 2 })
			]
		});
		expect(result.warnings.join(' ')).toContain(
			'Only one goal can hold the emergency fund line, so Second fund is treated'
		);
	});

	it('reports a reached goal as zero weeks away', () => {
		const result = plan({
			...solvent(),
			goals: [goal({ name: 'MacBook', target_centavos: 100_000, saved_centavos: 100_000 })]
		});
		expect(result.goal_projections[0]).toMatchObject({
			name: 'MacBook',
			weeks_to_target: 0,
			projected_date: '2026-07-29'
		});
	});

	it('converts weekly and yearly cadences to a monthly figure', () => {
		const result = plan(
			input({
				planned_expenses: [
					expense({ name: 'Weekly help', amount_minor: 100_000, frequency: 'weekly' }),
					expense({ name: 'Domain', amount_minor: 120_000, frequency: 'yearly' })
				]
			})
		);
		// ₱1,000/week → ₱4,333.33/month; ₱1,200/year → ₱100/month.
		expect(result.predicted_total_expense_centavos).toBe(433_333 + 10_000);
	});
});

// -- regressions found by the work-audit ------------------------------------

describe('audit regressions', () => {
	it('does not call an auto-target goal "reached" when there is nothing to derive from', () => {
		const result = plan(
			input({
				income_sources: [source({ amount_minor: 5_000_000 })],
				goals: [
					goal({
						name: 'Emergency fund',
						kind: 'emergency_fund',
						target_centavos: null,
						auto_target: '3_months_recurring'
					})
				]
			})
		);
		expect(result.goal_projections[0]).toMatchObject({
			weeks_to_target: null,
			projected_date: null
		});
		expect(result.warnings.join(' ')).toContain('has no target to aim at yet');
	});

	it('does not claim there is no income when a USD row simply has no rate', () => {
		const result = plan(
			input({
				usd_php_rate: null,
				income_sources: [source({ name: 'Main job', amount_minor: 80_000, currency: 'USD' })]
			})
		);
		expect(result.warnings.join(' ')).not.toContain('No income sources yet');
		expect(result.warnings.join(' ')).toContain('No USD to PHP rate');
	});

	it('survives an unparseable due date instead of turning the plan into NaN', () => {
		const result = plan(
			input({
				income_sources: [source({ amount_minor: 5_000_000 })],
				planned_expenses: [
					expense({
						name: 'Broken row',
						amount_minor: 100_000,
						type: 'one_time',
						frequency: null,
						due_date: 'not-a-date'
					})
				]
			})
		);
		const budget = result.weekly_budget;
		for (const value of [
			budget.bills_and_subscriptions_centavos,
			budget.food_centavos,
			budget.enjoyment_centavos,
			result.predicted_total_expense_centavos
		]) {
			expect(Number.isFinite(value)).toBe(true);
		}
	});

	it('counts whole days before weeks, so a DST hour cannot halve a reserve', () => {
		// 14 days out is exactly 2 weeks, so the slice is half the payment.
		const result = plan(
			input({
				now: new Date(2026, 6, 15, 9, 0, 0),
				planned_expenses: [
					expense({
						name: 'Two weeks out',
						amount_minor: 1_000_000,
						type: 'one_time',
						frequency: null,
						due_date: '2026-07-29'
					})
				]
			})
		);
		expect(result.weekly_budget.bills_and_subscriptions_centavos).toBe(500_000);
	});

	it('blames the cap, not the goal targets, when uncertain money is left over', () => {
		const base = solvent();
		const result = plan({
			...base,
			income_sources: [
				source({ name: 'Salary', amount_minor: 10_000_000 }),
				source({ name: 'Trial', amount_minor: 10_000_000, reliability: 'uncertain' })
			],
			goals: [
				goal({ name: 'MacBook', target_centavos: 7_500_000, priority: 1, weekly_cap_centavos: 100_000 })
			]
		});
		expect(result.warnings.join(' ')).toContain('every goal is already at its weekly cap');
		expect(result.warnings.join(' ')).not.toContain('past every goal target');
	});

	it('marks a projected date that rests on uncertain income', () => {
		const result = plan(specInput);
		// What the emergency fund gets is uncertain income minus the shortfall it
		// had to close first.
		expect(result.goal_projections[0].from_uncertain_centavos).toBe(perWeek(4_936_000) - 820_215);
	});
});

describe('pace target drift', () => {
	it('says when the hand-typed pace target disagrees with the plan', () => {
		const result = plan({ ...solvent(), weekly_spending_target_centavos: 500_000 });
		expect(result.warnings.join(' ')).toContain('Update the weekly spending target in Settings');
	});

	it('stays quiet when the two agree', () => {
		const base = solvent();
		const quiet = plan(base);
		const steady =
			quiet.weekly_budget.bills_and_subscriptions_centavos +
			quiet.weekly_budget.debt_centavos +
			quiet.weekly_budget.food_centavos +
			quiet.weekly_budget.enjoyment_centavos;
		const result = plan({ ...base, weekly_spending_target_centavos: steady });
		expect(result.warnings.join(' ')).not.toContain('weekly spending target');
	});
});
