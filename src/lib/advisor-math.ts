// The maths behind "Can I afford it?" and the priority list: what a typical
// month looks like, what's free to spend now, and when something can be
// bought. Pure functions over plain numbers, so they can be tested;
// src/lib/advisor.ts gathers the inputs. These are estimates shown to the
// user and never stored, so ordinary floating-point maths is fine here.

import { daysBetween, dueDateIn, shiftMonth } from "./dates";

export const DAYS_PER_MONTH = 30.44;
/** Below this many days of entries, recent spending says too little. */
export const MIN_OBSERVED_DAYS = 14;
/** Full months of history needed before the averages are trusted over bills. */
export const MIN_HISTORY_MONTHS = 3;
/** Saving up for longer than this isn't a realistic plan. */
export const MAX_SAVE_MONTHS = 24;

/** One full month of entries, in the base currency. */
export type HistoryMonth = {
  month: string;
  income: number;
  /** All spending, less entries from yearly bills (those are spread over the year instead). */
  spending: number;
  /** Spending in essential categories that didn't come from a repeating bill. */
  essentialVariable: number;
  /** Spending by category id ("" for uncategorised), less yearly bills. */
  byCategory: Record<string, number>;
};

/** The days since entries began, up to the last 90, in the base currency. */
export type Observed = {
  days: number;
  income: number;
  /** Spending that didn't come from a repeating bill. */
  variable: number;
  essentialVariable: number;
  /** `variable` by category id ("" for uncategorised). */
  byCategory: Record<string, number>;
};

export type AdvisorDebt = {
  id: string;
  name: string;
  type: "loan" | "credit_card";
  /** What's owed now, positive. */
  owed: number;
  /** Monthly instalment or minimum payment (0 when unknown). */
  payment: number;
  interestRate: number | null;
  /** This month's payment, still unpaid after its due date. */
  overdue: number;
};

export type AdvisorInputs = {
  today: string;
  payday: { day: number; next: string; source: "setting" | "salary" | "month_end" };
  emergencyMonths: number;
  /** Full months with entries, oldest first, at most six. */
  history: HistoryMonth[];
  observed: Observed;
  /** Repeating bills, per month on average, in the base currency. */
  bills: {
    income: number;
    /** Bills of every frequency, yearly ones included. */
    fixed: number;
    /** Bills not in an optional category. */
    fixedEssential: number;
    yearly: number;
    /** Repeating transfers into savings. */
    saving: number;
    /** `fixed` by category id ("" for uncategorised). */
    fixedByCategory: Record<string, number>;
  };
  debts: AdvisorDebt[];
  /** Bank, cash and e-wallet balances. */
  everyday: number;
  /** Savings account balances; null when this person hides them. */
  savings: number | null;
  /** Bills, transfers and debt payments due before the next payday. */
  dueBeforePayday: { name: string; date: string; amount: number }[];
  emergencyFund: { saved: number; name: string } | null;
  goalsBehind: { id: string; name: string; currency: string; neededPerMonth: number; pace: number }[];
  overdueBills: { id: string; name: string; amount: number; days: number }[];
  /** Active expense categories. */
  categories: { id: string; name: string; essential: boolean }[];
};

export type Basis = "history" | "recent" | "bills" | "none";

export type Snapshot = {
  /** Where the typical month comes from: full months, recent weeks, bills only, or nothing yet. */
  basis: Basis;
  monthsOfHistory: number;
  observedDays: number;
  income: number;
  /** Typical spending per month, yearly bills spread out. */
  spending: number;
  /** Day-to-day spending per month (not from repeating bills). */
  variable: number;
  /** Loan instalments per month. Card spending is already in `spending`. */
  loanPayments: number;
  regularSaving: number;
  /** Left each month after spending, loan payments and regular saving. */
  free: number;
  /** Essential costs per month, loan instalments included: what the emergency fund covers. */
  essentials: number;
  everyday: number;
  dueBeforePayday: number;
  /** Day-to-day spending expected until payday. */
  livingToPayday: number;
  /** Everyday money not already needed before payday. */
  availableNow: number;
  payday: AdvisorInputs["payday"];
  daysToPayday: number;
  savings: number | null;
  emergency: {
    saved: number | null;
    source: "goal" | "savings" | null;
    name: string | null;
    starterTarget: number;
    fullTarget: number;
    months: number;
  };
  /** Optional categories by typical monthly spending, biggest first. */
  optional: { id: string; name: string; monthly: number }[];
};

/** Average that ignores the highest and lowest month once there are five or more. */
export function trimmedMean(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const kept = sorted.length >= 5 ? sorted.slice(1, -1) : sorted;
  return kept.reduce((a, b) => a + b, 0) / kept.length;
}

/** The first payday after `today`. A payday of 31 is the last day of each month. */
export function nextPayday(today: string, day: number): string {
  const thisMonth = dueDateIn(today.slice(0, 7), day);
  return thisMonth > today ? thisMonth : dueDateIn(shiftMonth(today.slice(0, 7), 1), day);
}

/** Paydays from `first` up to and including `until`. */
export function paydaysUntil(first: string, day: number, until: string): number {
  let n = 0;
  for (let m = first.slice(0, 7); ; m = shiftMonth(m, 1)) {
    const d = dueDateIn(m, day);
    if (d < first) continue;
    if (d > until) return n;
    n++;
  }
}

const sumOf = (values: number[]) => values.reduce((a, b) => a + b, 0);
const add = (into: Record<string, number>, from: Record<string, number>, scale = 1) => {
  for (const [k, v] of Object.entries(from)) into[k] = (into[k] ?? 0) + v * scale;
  return into;
};

/** The typical month, what's free to spend now, and the emergency fund targets. */
export function summarise(inputs: AdvisorInputs): Snapshot {
  const { history, observed, bills } = inputs;
  const billsVariableFree = bills.fixed - bills.yearly;
  let basis: Basis;
  let income = 0;
  let spending = 0;
  let variable = 0;
  let essentialVariable = 0;
  let byCategory: Record<string, number> = {};

  if (history.length >= MIN_HISTORY_MONTHS) {
    basis = "history";
    income = trimmedMean(history.map((m) => m.income));
    const withoutYearly = trimmedMean(history.map((m) => m.spending));
    spending = withoutYearly + bills.yearly;
    variable = Math.max(0, withoutYearly - billsVariableFree);
    essentialVariable = trimmedMean(history.map((m) => m.essentialVariable));
    const ids = new Set(history.flatMap((m) => Object.keys(m.byCategory)));
    for (const id of ids) byCategory[id] = trimmedMean(history.map((m) => m.byCategory[id] ?? 0));
  } else if (observed.days >= MIN_OBSERVED_DAYS) {
    // Too little history: repeating bills plus day-to-day spending so far.
    basis = "recent";
    const scale = DAYS_PER_MONTH / observed.days;
    variable = observed.variable * scale;
    essentialVariable = observed.essentialVariable * scale;
    spending = bills.fixed + variable;
    income = bills.income > 0 ? bills.income : observed.income * scale;
    byCategory = add(add({}, bills.fixedByCategory), observed.byCategory, scale);
  } else if (bills.income > 0 || bills.fixed > 0) {
    basis = "bills";
    spending = bills.fixed;
    income = bills.income;
    byCategory = add({}, bills.fixedByCategory);
  } else {
    basis = "none";
  }

  const loanPayments = sumOf(inputs.debts.filter((d) => d.type === "loan" && d.owed > 0).map((d) => Math.min(d.payment, d.owed)));
  const regularSaving = bills.saving;
  const essentials = basis === "none" ? 0 : bills.fixedEssential + essentialVariable + loanPayments;
  const daysToPayday = Math.max(0, daysBetween(inputs.today, inputs.payday.next));
  const livingToPayday = (variable / DAYS_PER_MONTH) * daysToPayday;
  const dueBeforePayday = sumOf(inputs.dueBeforePayday.map((d) => d.amount));

  const ef = inputs.emergencyFund;
  const emergencySaved = ef ? ef.saved : inputs.savings;
  const essentialIds = new Set(inputs.categories.filter((c) => c.essential).map((c) => c.id));
  const optional = inputs.categories
    .filter((c) => !essentialIds.has(c.id) && (byCategory[c.id] ?? 0) > 0)
    .map((c) => ({ id: c.id, name: c.name, monthly: byCategory[c.id] }))
    .sort((a, b) => b.monthly - a.monthly);

  return {
    basis,
    monthsOfHistory: history.length,
    observedDays: observed.days,
    income,
    spending,
    variable,
    loanPayments,
    regularSaving,
    free: income - spending - loanPayments - regularSaving,
    essentials,
    everyday: inputs.everyday,
    dueBeforePayday,
    livingToPayday,
    availableNow: inputs.everyday - dueBeforePayday - livingToPayday,
    payday: inputs.payday,
    daysToPayday,
    savings: inputs.savings,
    emergency: {
      saved: emergencySaved,
      source: ef ? "goal" : inputs.savings !== null ? "savings" : null,
      name: ef?.name ?? null,
      starterTarget: essentials,
      fullTarget: essentials * inputs.emergencyMonths,
      months: inputs.emergencyMonths,
    },
    optional,
  };
}

export type Verdict =
  /** Pay from everyday money and still cover everything until payday. */
  | "yes_now"
  /** Pay partly from savings and still keep the full emergency fund. */
  | "yes_savings"
  /** Save `perMonth` from each salary to have it by the date. */
  | "save_by_date"
  /** Can't save enough by the date at the current pace. */
  | "short_by_date"
  /** Save `perMonth` for `months` months. */
  | "save_up"
  /** Nothing is left over each month, or it would take over two years. */
  | "not_realistic"
  /** Not enough entries or bills to work anything out. */
  | "no_data";

export type Cut = { id: string; name: string; monthly: number; cut: number };

export type Affordability = {
  verdict: Verdict;
  price: number;
  byDate: string | null;
  availableNow: number;
  /** Everyday money left after buying now. */
  leftAfter: number | null;
  /** Still needed after using what's available now. */
  need: number;
  /** Taken from savings, for "yes_savings". */
  fromSavings: number | null;
  /** Paying from savings would work but leave less than the emergency fund. */
  savingsOption: { fromSavings: number; savingsAfter: number; emergencyTarget: number } | null;
  perMonth: number | null;
  months: number | null;
  /** "YYYY-MM" it can be bought, saving at `perMonth`. */
  readyMonth: string | null;
  paydaysLeft: number | null;
  /** More per month needed than is free, for "short_by_date". */
  extraPerMonth: number | null;
  /** Earliest it can be bought putting all free money towards it. */
  earliest: { months: number; readyMonth: string } | null;
  cuts: Cut[];
  /** With the cuts: months needed, or whether the date becomes reachable. */
  withCuts: { free: number; months: number | null; readyMonth: string | null; reachesDate: boolean | null } | null;
};

const roundUp = (n: number) => Math.ceil(n - 1e-9);
const readyAfter = (s: Snapshot, months: number) => shiftMonth(s.payday.next.slice(0, 7), months - 1);

/**
 * Up to three optional categories to trim by a fifth, biggest first. Small
 * ones aren't worth suggesting.
 */
export function suggestCuts(optional: Snapshot["optional"]): Cut[] {
  return optional
    .filter((c) => c.monthly >= 50)
    .slice(0, 3)
    .map((c) => ({ ...c, cut: Math.round(c.monthly * 0.2) }));
}

/** Whether `price` can be bought now, or by `byDate`, and how. */
export function checkAffordability(s: Snapshot, price: number, byDate: string | null): Affordability {
  const result: Affordability = {
    verdict: "no_data",
    price,
    byDate,
    availableNow: s.availableNow,
    leftAfter: null,
    need: price,
    fromSavings: null,
    savingsOption: null,
    perMonth: null,
    months: null,
    readyMonth: null,
    paydaysLeft: null,
    extraPerMonth: null,
    earliest: null,
    cuts: [],
    withCuts: null,
  };
  if (s.basis === "none") return result;

  if (price <= s.availableNow) return { ...result, verdict: "yes_now", need: 0, leftAfter: s.availableNow - price };

  const need = price - Math.max(0, s.availableNow);
  result.need = need;
  if (s.savings !== null && need <= s.savings) {
    const savingsAfter = s.savings - need;
    // Only "yes" when the emergency fund stays whole afterwards.
    if (s.emergency.fullTarget > 0 && savingsAfter >= s.emergency.fullTarget) {
      return { ...result, verdict: "yes_savings", fromSavings: need };
    }
    result.savingsOption = { fromSavings: need, savingsAfter, emergencyTarget: s.emergency.fullTarget };
  }

  const free = s.free;
  if (free > 0) {
    const months = roundUp(need / free);
    result.earliest = { months, readyMonth: readyAfter(s, months) };
  }

  if (byDate) {
    const n = paydaysUntil(s.payday.next, s.payday.day, byDate);
    result.paydaysLeft = n;
    if (n > 0) {
      const perMonth = roundUp(need / n);
      result.perMonth = perMonth;
      result.months = n;
      result.readyMonth = readyAfter(s, n);
      if (perMonth <= free) return { ...result, verdict: "save_by_date" };
      result.extraPerMonth = perMonth - Math.max(0, free);
    } else {
      result.extraPerMonth = need;
    }
    result.verdict = "short_by_date";
  } else if (free > 0 && result.earliest!.months <= MAX_SAVE_MONTHS) {
    const months = result.earliest!.months;
    return { ...result, verdict: "save_up", months, perMonth: roundUp(need / months), readyMonth: readyAfter(s, months) };
  } else {
    result.verdict = "not_realistic";
  }

  result.cuts = suggestCuts(s.optional);
  if (result.cuts.length) {
    const freeWithCuts = free + sumOf(result.cuts.map((c) => c.cut));
    const months = freeWithCuts > 0 ? roundUp(need / freeWithCuts) : null;
    result.withCuts = {
      free: freeWithCuts,
      months,
      readyMonth: months ? readyAfter(s, months) : null,
      reachesDate: byDate ? result.perMonth !== null && result.perMonth <= freeWithCuts : null,
    };
  }
  return result;
}

export type StepKey = "overdue" | "starter_fund" | "cards" | "full_fund" | "goals" | "rest";

export type PriorityStep = {
  key: StepKey;
  /** "unknown" when there isn't enough to tell, such as no emergency fund yet. */
  status: "done" | "todo" | "unknown";
  /** Still to pay or save, in the base currency (goals: per month). */
  amount: number | null;
  target: number | null;
  /** Amounts are in the base currency unless `currency` says otherwise. */
  items: { id: string; name: string; amount: number; note?: string; currency?: string }[];
};

/**
 * What to do with spare money, always in this order: overdue payments, a
 * starter emergency fund of one month, credit card balances (highest
 * interest first), the full emergency fund, goals behind schedule, then
 * everything else.
 */
export function priorities(s: Snapshot, inputs: AdvisorInputs): PriorityStep[] {
  const overdue = [
    ...inputs.overdueBills.map((b) => ({ id: b.id, name: b.name, amount: b.amount, note: `${b.days} day${b.days === 1 ? "" : "s"} overdue` })),
    ...inputs.debts.filter((d) => d.overdue > 0).map((d) => ({ id: d.id, name: d.name, amount: d.overdue, note: "this month's payment" })),
  ];
  const fund = (target: number): Pick<PriorityStep, "status" | "amount" | "target"> => {
    if (target <= 0 || s.emergency.saved === null) return { status: "unknown", amount: null, target: target > 0 ? target : null };
    const left = target - s.emergency.saved;
    return left <= 0 ? { status: "done", amount: 0, target } : { status: "todo", amount: left, target };
  };
  const cards = inputs.debts
    .filter((d) => d.type === "credit_card" && d.owed > 0)
    .sort((a, b) => (b.interestRate ?? -1) - (a.interestRate ?? -1));

  return [
    { key: "overdue", status: overdue.length ? "todo" : "done", amount: sumOf(overdue.map((o) => o.amount)), target: null, items: overdue },
    { key: "starter_fund", ...fund(s.emergency.starterTarget), items: [] },
    {
      key: "cards",
      status: cards.length ? "todo" : "done",
      amount: sumOf(cards.map((c) => c.owed)),
      target: null,
      items: cards.map((c) => ({
        id: c.id,
        name: c.name,
        amount: c.owed,
        note: c.interestRate !== null ? `${c.interestRate}% a year` : "interest rate not set",
      })),
    },
    { key: "full_fund", ...fund(s.emergency.fullTarget), items: [] },
    {
      key: "goals",
      status: inputs.goalsBehind.length ? "todo" : "done",
      amount: null,
      target: null,
      items: inputs.goalsBehind.map((g) => ({ id: g.id, name: g.name, amount: g.neededPerMonth, currency: g.currency })),
    },
    { key: "rest", status: "todo", amount: null, target: null, items: [] },
  ];
}
