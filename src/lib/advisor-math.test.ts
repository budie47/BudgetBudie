import { describe, expect, it } from "vitest";
import {
  checkAffordability,
  nextPayday,
  paydaysUntil,
  priorities,
  summarise,
  trimmedMean,
  type AdvisorInputs,
  type HistoryMonth,
} from "./advisor-math";

function inputs(over: Partial<AdvisorInputs> = {}): AdvisorInputs {
  return {
    today: "2026-12-09",
    payday: { day: 28, next: "2026-12-28", source: "salary" },
    emergencyMonths: 3,
    history: [],
    observed: { days: 0, income: 0, variable: 0, essentialVariable: 0, byCategory: {} },
    bills: { income: 0, fixed: 0, fixedEssential: 0, yearly: 0, saving: 0, fixedByCategory: {} },
    debts: [],
    everyday: 0,
    savings: null,
    dueBeforePayday: [],
    emergencyFund: null,
    goalsBehind: [],
    overdueBills: [],
    categories: [
      { id: "groceries", name: "Groceries", essential: true },
      { id: "dining", name: "Dining out", essential: false },
      { id: "shopping", name: "Shopping", essential: false },
    ],
    ...over,
  };
}

const month = (m: string, income: number, spending: number, extra: Partial<HistoryMonth> = {}): HistoryMonth => ({
  month: m,
  income,
  spending,
  essentialVariable: 0,
  byCategory: {},
  ...extra,
});

describe("trimmedMean", () => {
  it("averages short lists and drops the extremes of longer ones", () => {
    expect(trimmedMean([])).toBe(0);
    expect(trimmedMean([100, 200, 300])).toBe(200);
    expect(trimmedMean([100, 200, 300, 400, 5000])).toBe(300);
  });
});

describe("paydays", () => {
  it("finds the next payday after today, moving into short months", () => {
    expect(nextPayday("2026-12-09", 28)).toBe("2026-12-28");
    expect(nextPayday("2026-12-28", 28)).toBe("2027-01-28");
    expect(nextPayday("2027-01-31", 31)).toBe("2027-02-28");
  });
  it("counts paydays up to a date", () => {
    expect(paydaysUntil("2026-12-28", 28, "2026-12-27")).toBe(0);
    expect(paydaysUntil("2026-12-28", 28, "2026-12-28")).toBe(1);
    expect(paydaysUntil("2026-12-28", 28, "2027-06-30")).toBe(7);
  });
});

describe("summarise", () => {
  it("uses full months once there are three, spreading yearly bills", () => {
    const s = summarise(
      inputs({
        history: [month("2026-09", 7000, 4000), month("2026-10", 7000, 5000), month("2026-11", 7000, 4500)],
        bills: { income: 6656, fixed: 2100, fixedEssential: 2100, yearly: 100, saving: 200, fixedByCategory: {} },
        debts: [{ id: "car", name: "Car", type: "loan", owed: 8000, payment: 536, interestRate: 0, overdue: 0 }],
      }),
    );
    expect(s.basis).toBe("history");
    expect(s.income).toBe(7000);
    expect(s.spending).toBe(4600);
    expect(s.variable).toBe(2500);
    expect(s.free).toBe(7000 - 4600 - 536 - 200);
  });

  it("falls back to bills plus recent day-to-day spending", () => {
    const s = summarise(
      inputs({
        history: [month("2026-11", 0, 177)],
        observed: { days: 30.44, income: 1750, variable: 900, essentialVariable: 600, byCategory: { dining: 300 } },
        bills: { income: 6656.65, fixed: 2040, fixedEssential: 2040, yearly: 0, saving: 120, fixedByCategory: {} },
        everyday: 3000,
        dueBeforePayday: [{ name: "Cuckoo", date: "2026-12-20", amount: 70 }],
      }),
    );
    expect(s.basis).toBe("recent");
    expect(s.income).toBe(6656.65);
    expect(s.spending).toBeCloseTo(2940);
    expect(s.essentials).toBeCloseTo(2640);
    // 19 days of day-to-day spending until the 28th.
    expect(s.livingToPayday).toBeCloseTo((900 / 30.44) * 19);
    expect(s.availableNow).toBeCloseTo(3000 - 70 - (900 / 30.44) * 19);
    expect(s.optional).toEqual([{ id: "dining", name: "Dining out", monthly: 300 }]);
  });

  it("leaves card payments out, as card spending is already counted", () => {
    const s = summarise(
      inputs({
        bills: { income: 5000, fixed: 1000, fixedEssential: 1000, yearly: 0, saving: 0, fixedByCategory: {} },
        debts: [{ id: "card", name: "Visa", type: "credit_card", owed: 2000, payment: 100, interestRate: 18, overdue: 0 }],
      }),
    );
    expect(s.basis).toBe("bills");
    expect(s.loanPayments).toBe(0);
    expect(s.free).toBe(4000);
  });

  it("knows nothing without entries or bills", () => {
    const s = summarise(inputs());
    expect(s.basis).toBe("none");
    expect(checkAffordability(s, 100, null).verdict).toBe("no_data");
  });
});

describe("checkAffordability", () => {
  const base = (over: Partial<AdvisorInputs> = {}) =>
    summarise(
      inputs({
        bills: { income: 6000, fixed: 3000, fixedEssential: 2500, yearly: 0, saving: 0, fixedByCategory: { dining: 400, shopping: 300 } },
        everyday: 2000,
        ...over,
      }),
    );

  it("says yes when everyday money covers it", () => {
    const r = checkAffordability(base(), 1500, null);
    expect(r.verdict).toBe("yes_now");
    expect(r.leftAfter).toBe(500);
  });

  it("allows savings only when the emergency fund stays whole", () => {
    // Essentials 2,500 a month × 3 = 7,500 to keep.
    expect(checkAffordability(base({ savings: 10000 }), 4000, null).verdict).toBe("yes_savings");
    const r = checkAffordability(base({ savings: 8000 }), 4000, null);
    expect(r.verdict).toBe("save_up");
    expect(r.savingsOption).toEqual({ fromSavings: 2000, savingsAfter: 6000, emergencyTarget: 7500 });
  });

  it("never mentions savings when they're hidden", () => {
    const r = checkAffordability(base({ savings: null }), 4000, null);
    expect(r.savingsOption).toBeNull();
  });

  it("plans saving up from each salary", () => {
    // Need 3,500 more; 3,000 free a month → 2 paydays, ready in January.
    const r = checkAffordability(base(), 5500, null);
    expect(r.verdict).toBe("save_up");
    expect(r.months).toBe(2);
    expect(r.perMonth).toBe(1750);
    expect(r.readyMonth).toBe("2027-01");
  });

  it("checks a target date", () => {
    const ok = checkAffordability(base(), 8000, "2027-06-30");
    expect(ok.verdict).toBe("save_by_date");
    expect(ok.paydaysLeft).toBe(7);
    expect(ok.perMonth).toBe(858);

    const short = checkAffordability(base(), 30000, "2027-03-31");
    expect(short.verdict).toBe("short_by_date");
    expect(short.perMonth).toBe(7000);
    expect(short.extraPerMonth).toBe(4000);
    expect(short.earliest).toEqual({ months: 10, readyMonth: "2027-09" });
    expect(short.cuts.map((c) => [c.name, c.cut])).toEqual([
      ["Dining out", 80],
      ["Shopping", 60],
    ]);
    expect(short.withCuts?.reachesDate).toBe(false);
  });

  it("can't be done before the next payday without the money now", () => {
    const r = checkAffordability(base(), 5000, "2026-12-20");
    expect(r.verdict).toBe("short_by_date");
    expect(r.paydaysLeft).toBe(0);
    expect(r.extraPerMonth).toBe(3000);
  });

  it("isn't realistic with nothing left over or over two years", () => {
    const tight = summarise(
      inputs({ bills: { income: 3000, fixed: 3200, fixedEssential: 3200, yearly: 0, saving: 0, fixedByCategory: {} } }),
    );
    expect(checkAffordability(tight, 1000, null).verdict).toBe("not_realistic");
    expect(checkAffordability(base(), 100000, null).verdict).toBe("not_realistic");
  });
});

describe("priorities", () => {
  it("orders overdue, starter fund, cards, full fund, goals, the rest", () => {
    const i = inputs({
      bills: { income: 6000, fixed: 2000, fixedEssential: 2000, yearly: 0, saving: 0, fixedByCategory: {} },
      emergencyFund: { saved: 3000, name: "Emergency fund" },
      overdueBills: [{ id: "b1", name: "TNB", amount: 150, days: 3 }],
      debts: [
        { id: "c1", name: "Card A", type: "credit_card", owed: 1000, payment: 50, interestRate: 15, overdue: 0 },
        { id: "c2", name: "Card B", type: "credit_card", owed: 500, payment: 50, interestRate: 18, overdue: 0 },
        { id: "l1", name: "Car", type: "loan", owed: 9000, payment: 500, interestRate: 0, overdue: 500 },
      ],
    });
    const steps = priorities(summarise(i), i);
    expect(steps.map((s) => s.key)).toEqual(["overdue", "starter_fund", "cards", "full_fund", "goals", "rest"]);
    expect(steps[0]).toMatchObject({ status: "todo", amount: 650 });
    // Essentials 2,000 + car 500 = 2,500 a month; 3,000 saved.
    expect(steps[1]).toMatchObject({ status: "done", target: 2500 });
    expect(steps[2].items.map((c) => c.name)).toEqual(["Card B", "Card A"]);
    expect(steps[3]).toMatchObject({ status: "todo", amount: 4500, target: 7500 });
    expect(steps[4].status).toBe("done");
  });

  it("can't judge the emergency fund without one or with savings hidden", () => {
    const i = inputs({ bills: { income: 6000, fixed: 2000, fixedEssential: 2000, yearly: 0, saving: 0, fixedByCategory: {} } });
    expect(priorities(summarise(i), i)[1].status).toBe("unknown");
    const withSavings = inputs({ ...i, savings: 9000 });
    expect(priorities(summarise(withSavings), withSavings)[3].status).toBe("done");
  });
});
