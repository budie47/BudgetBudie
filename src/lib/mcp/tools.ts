import "server-only";
import { z } from "zod";
import type { Household, User } from "@/db/schema";
import { getAdvice } from "../advisor";
import { checkAffordability, type Snapshot } from "../advisor-math";
import { getBudgetStatuses } from "../budgets";
import { isValidDate, isValidMonth, monthRange, shiftMonth } from "../dates";
import { dueSoon, getDebts, type DebtStatus } from "../debts";
import { accountTypeLabel, debtKindLabel, isSavingsType } from "../defaults";
import { getGoals } from "../goals";
import { parseAmount, subtractAmounts, sumAmounts } from "../money";
import { getNetWorth } from "../net-worth";
import { getActivity, getAccountsWithBalances, getCategories, getMembers, getMonthTotals, type AccountWithBalance } from "../queries";
import { getBills, monthlyTotal } from "../recurring";
import { getCategoryComparison, getMonthlySeries, getNetWorthSeries, getTopItems, getTopShops } from "../reports";
import { getActiveTrip, getTripBreakdown, getTrips, getVisibleTrip } from "../trips";

export type ToolContext = { user: User; household: Household; today: string };

export type ToolDef = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  call: (args: unknown, ctx: ToolContext) => Promise<unknown>;
};

function defineTool<S extends z.ZodObject>(t: {
  name: string;
  title: string;
  description: string;
  input: S;
  run: (args: z.infer<S>, ctx: ToolContext) => Promise<unknown>;
}): ToolDef {
  const { $schema: _, ...inputSchema } = z.toJSONSchema(t.input, { io: "input" });
  return {
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema,
    call: (args, ctx) => t.run(t.input.parse(args ?? {}), ctx),
  };
}

const date = z
  .string()
  .refine((v) => isValidDate(v), "Use a date like 2026-11-30.")
  .describe("YYYY-MM-DD");
const month = z
  .string()
  .refine((v) => isValidMonth(v), "Use a month like 2026-11.")
  .describe("YYYY-MM");

/** Drops null and undefined fields so results stay short. */
function compact<T extends Record<string, unknown>>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== null && v !== undefined)) as Partial<T>;
}

const HIDDEN = "hidden";
const hiddenFor = (ctx: ToolContext, type: string) => ctx.user.hideSavings && isSavingsType(type);

function account(a: AccountWithBalance, ctx: ToolContext, inBase?: Map<string, string>) {
  const hide = hiddenFor(ctx, a.type);
  return compact({
    id: a.id,
    name: a.name,
    type: accountTypeLabel(a.type),
    currency: a.currency,
    balance: hide ? HIDDEN : a.balance,
    balance_in_base: a.currency === ctx.household.baseCurrency || hide ? undefined : inBase?.get(a.id),
    owner: a.ownerName,
    shared: a.visibility === "household",
    archived: a.archived || undefined,
    debt_kind: a.debtKind ? debtKindLabel(a.debtKind) : undefined,
    monthly_payment: a.monthlyPayment,
    due_day: a.dueDay,
  });
}

/** Resolves an id or a case-insensitive name against a list. */
function pick<T extends { id: string; name: string }>(list: T[], value: string | undefined, what: string): string | undefined {
  if (!value) return undefined;
  const found = list.find((x) => x.id === value) ?? list.find((x) => x.name.toLowerCase() === value.trim().toLowerCase());
  if (!found) throw new ToolInputError(`No ${what} called "${value}". Options: ${list.map((x) => x.name).join(", ") || "none"}.`);
  return found.id;
}

/** A mistake in the arguments, explained so the caller can correct it. */
export class ToolInputError extends Error {}

function debt(d: DebtStatus) {
  const now = d.months.at(-1)!;
  return compact({
    id: d.id,
    name: d.name,
    type: d.type === "credit_card" ? "Credit card" : debtKindLabel(d.debtKind),
    currency: d.currency,
    outstanding: d.owed,
    original_amount: d.originalAmount,
    percent_paid: d.percentPaid === null ? null : Math.floor(d.percentPaid),
    monthly_payment: d.minimum,
    interest_rate_percent: d.interestRate ? Number(d.interestRate) : null,
    payments_left: d.paymentsLeft,
    payoff_month: d.payoffMonth,
    payments_dont_cover_interest: d.neverPaidOff || undefined,
    this_month: now.status ? { status: now.status, paid: now.paid } : null,
    next_due: d.due ? { date: d.due.date, in_days: d.due.days, paid: d.due.paid, paid_so_far: d.due.paidSoFar } : null,
    months: d.months.filter((m) => m.status).map((m) => ({ month: m.month, status: m.status, paid: m.paid, owed_after: m.owedAtEnd })),
    owner: d.ownerName,
    shared: d.visibility === "household",
  });
}


const r2 = (n: number | null | undefined) => (n === null || n === undefined ? undefined : (Math.round(n * 100) / 100).toFixed(2));

/** The typical month behind the advice, in the base currency. */
function snapshotOut(s: Snapshot, hideSavings: boolean) {
  return compact({
    based_on:
      s.basis === "history"
        ? `the last ${s.monthsOfHistory} full months`
        : s.basis === "recent"
          ? `repeating bills plus day-to-day spending over the last ${s.observedDays} days (under 3 full months of entries, so rough)`
          : s.basis === "bills"
            ? "repeating bills and income only (too few entries; day-to-day spending not counted)"
            : "nothing yet",
    typical_month: {
      income: r2(s.income),
      spending_with_yearly_bills_spread: r2(s.spending),
      loan_instalments: r2(s.loanPayments),
      regular_saving: r2(s.regularSaving),
      free_each_month: r2(s.free),
    },
    essentials_per_month: r2(s.essentials),
    next_payday: s.payday.next,
    payday_source: s.payday.source,
    until_payday: {
      everyday_money: r2(s.everyday),
      due_before_payday: r2(s.dueBeforePayday),
      day_to_day_spending_until_payday: r2(s.livingToPayday),
      free_to_spend_now: r2(s.availableNow),
    },
    savings: hideSavings ? HIDDEN : r2(s.savings),
    emergency_fund: {
      saved: s.emergency.source === "savings" && hideSavings ? HIDDEN : r2(s.emergency.saved),
      counted_from: s.emergency.source === "goal" ? `goal: ${s.emergency.name}` : s.emergency.source === "savings" ? "savings accounts" : "not set up",
      starter_target_one_month: r2(s.emergency.starterTarget),
      full_target: r2(s.emergency.fullTarget),
      months: s.emergency.months,
    },
  });
}

export const TOOLS: ToolDef[] = [
  defineTool({
    name: "get_overview",
    title: "Overview",
    description:
      "Start here. Today's date, the household and its base currency, family members, every account with its balance, totals, this month's income and spending, budgets that are near or over, bills and debt payments due in the next week, and any trip happening now.",
    input: z.object({}),
    run: async (_, ctx) => {
      const { user, household, today } = ctx;
      const base = household.baseCurrency;
      const m = today.slice(0, 7);
      const { start, end } = monthRange(m);
      const [accounts, members, totals, budgets, bills, debts, trip] = await Promise.all([
        getAccountsWithBalances(household.id, user.id),
        getMembers(household.id),
        getMonthTotals(household.id, user.id, start, end),
        getBudgetStatuses(household.id, user.id, m),
        getBills(household.id, user.id, today, base),
        getDebts(household.id, user.id, today),
        getActiveTrip(household.id, user.id, today),
      ]);
      const counted = user.hideSavings ? accounts.filter((a) => !isSavingsType(a.type)) : accounts;
      const worth = await getNetWorth(household.id, counted, base, today);
      return compact({
        today,
        household: household.name,
        base_currency: base,
        timezone: household.timezone,
        you: { name: user.name, role: user.role },
        family: members.map((x) => ({ name: x.name, role: x.role })),
        savings_hidden: user.hideSavings
          ? "This person hides savings and asset balances so they don't encourage spending. Those balances show as \"hidden\" and are left out of the totals. Don't try to work them out."
          : undefined,
        accounts: accounts.map((a) => account(a, ctx, worth.inBase)),
        totals: user.hideSavings
          ? { everyday_money: worth.assets, owed: worth.debts }
          : { assets: worth.assets, owed: worth.debts, net_worth: worth.net },
        accounts_without_rate: worth.missing.length ? worth.missing : undefined,
        this_month: {
          month: m,
          income: totals.income,
          spending: totals.expense,
          saved: totals.saved,
          debt_paid: totals.debtPaid,
          income_left_after_spending: subtractAmounts(totals.income, totals.expense),
        },
        budgets_needing_attention: budgets
          .filter((b) => b.state !== "ok")
          .map((b) => ({ category: b.categoryName, state: b.state, available: b.available, spent: b.spent, left: b.left })),
        bills_due_this_week: bills
          .filter((b) => b.active && b.dueIn <= 7)
          .map((b) => ({ name: b.name, amount: b.amount, currency: b.currency, due: b.nextDate, in_days: b.dueIn, added_automatically: b.autoAdd })),
        debt_payments_due_this_week: dueSoon(debts).map((d) => ({
          name: d.name,
          due: d.due!.date,
          in_days: d.due!.days,
          monthly_payment: d.minimum,
          paid_so_far: d.due!.paidSoFar,
        })),
        trip_now: trip ? { id: trip.id, name: trip.name, from: trip.startDate, to: trip.endDate, currency: trip.currency } : undefined,
      });
    },
  }),

  defineTool({
    name: "list_accounts",
    title: "Accounts",
    description:
      "Accounts this person can see, with balances in each account's own currency and in the base currency. Loans and credit cards have negative balances (what's owed).",
    input: z.object({ include_archived: z.boolean().default(false).describe("Include archived accounts") }),
    run: async ({ include_archived }, ctx) => {
      const accounts = await getAccountsWithBalances(ctx.household.id, ctx.user.id, include_archived);
      const worth = await getNetWorth(ctx.household.id, accounts, ctx.household.baseCurrency, ctx.today);
      return { base_currency: ctx.household.baseCurrency, accounts: accounts.map((a) => account(a, ctx, worth.inBase)) };
    },
  }),

  defineTool({
    name: "list_categories",
    title: "Categories",
    description: "Expense and income categories, for filtering search_transactions.",
    input: z.object({ include_archived: z.boolean().default(false) }),
    run: async ({ include_archived }, ctx) => {
      const rows = await getCategories(ctx.household.id, include_archived);
      return rows.map((c) => compact({ id: c.id, name: c.name, kind: c.kind, archived: c.archived || undefined }));
    },
  }),

  defineTool({
    name: "search_transactions",
    title: "Search transactions",
    description:
      "Find entries (expenses, income and transfers), newest first, with totals across every match. Filters combine. `query` matches the shop or payee, note, category or trip. Accounts, categories and people can be given by name or id. amount is in the entry's currency; amount_in_base is in the base currency.",
    input: z.object({
      from: date.optional().describe("First date, YYYY-MM-DD"),
      to: date.optional().describe("Last date, YYYY-MM-DD"),
      query: z.string().max(100).optional().describe("Text to look for, e.g. a shop name"),
      type: z.enum(["expense", "income", "transfer"]).optional(),
      account: z.string().max(100).optional().describe("Account name or id; matches either side of a transfer"),
      category: z.string().max(100).optional().describe("Category name or id"),
      paid_by: z.string().max(100).optional().describe("Family member's name or id"),
      trip_id: z.string().uuid().optional(),
      limit: z.number().int().min(1).max(500).default(50).describe("Most entries to list (totals always cover every match)"),
    }),
    run: async (args, ctx) => {
      const { user, household } = ctx;
      const [accounts, categories, members] = await Promise.all([
        args.account ? getAccountsWithBalances(household.id, user.id, true) : [],
        args.category ? getCategories(household.id, true) : [],
        args.paid_by ? getMembers(household.id, true) : [],
      ]);
      const cap = 5000;
      const { rows, hasMore } = await getActivity(
        household.id,
        user.id,
        {
          q: args.query?.trim() || undefined,
          type: args.type,
          accountId: pick(accounts, args.account, "account"),
          categoryId: pick(categories, args.category, "category"),
          paidBy: pick(members, args.paid_by, "family member"),
          tripId: args.trip_id,
          start: args.from,
          end: args.to,
        },
        cap,
      );
      const sum = (type: string) => sumAmounts(rows.filter((r) => r.type === type).map((r) => r.baseAmount));
      return compact({
        base_currency: household.baseCurrency,
        matches: hasMore ? `more than ${cap}` : rows.length,
        totals_in_base: { expense: sum("expense"), income: sum("income"), transfer: sum("transfer") },
        totals_note: hasMore ? `Totals cover only the newest ${cap} matches; narrow the dates for exact totals.` : undefined,
        entries: rows.slice(0, args.limit).map((r) =>
          compact({
            id: r.id,
            date: r.occurredOn,
            type: r.type,
            amount: r.amount,
            currency: r.currency,
            amount_in_base: r.currency === household.baseCurrency ? undefined : r.baseAmount,
            account: r.accountName,
            to_account: r.toAccountName,
            amount_received: r.toAmount && r.toCurrency && r.toCurrency !== r.currency ? `${r.toAmount} ${r.toCurrency}` : undefined,
            category: r.categoryName,
            shop_or_payee: r.merchant,
            note: r.note,
            paid_by: r.paidByName,
            trip: r.tripName,
            goal: r.goalName,
            from_receipt: r.receiptId ? true : undefined,
          }),
        ),
        more_entries: rows.length > args.limit ? rows.length - args.limit : undefined,
      });
    },
  }),

  defineTool({
    name: "month_summary",
    title: "Month summary",
    description:
      "One month in the base currency: income, spending, saved and debt paid; spending by category next to last month and the three-month average; every budget with what's left; and the shops where the most was spent.",
    input: z.object({ month: month.optional().describe("YYYY-MM; defaults to this month") }),
    run: async (args, ctx) => {
      const { user, household } = ctx;
      const m = args.month ?? ctx.today.slice(0, 7);
      const { start, end } = monthRange(m);
      const [totals, categories, budgets, shops] = await Promise.all([
        getMonthTotals(household.id, user.id, start, end),
        getCategoryComparison(household.id, user.id, m),
        getBudgetStatuses(household.id, user.id, m),
        getTopShops(household.id, user.id, start, end, 10),
      ]);
      return {
        month: m,
        base_currency: household.baseCurrency,
        is_current_month: m === ctx.today.slice(0, 7),
        totals: {
          income: totals.income,
          spending: totals.expense,
          saved: totals.saved,
          debt_paid: totals.debtPaid,
          income_left_after_spending: subtractAmounts(totals.income, totals.expense),
        },
        spending_by_category: categories.map((c) => ({
          category: c.name,
          spent: c.total,
          last_month: c.previous,
          three_month_average: c.average,
        })),
        budgets: budgets.map((b) =>
          compact({
            category: b.categoryName,
            owner: b.ownerName,
            shared: b.visibility === "household",
            monthly_limit: b.amount,
            carried_over: b.rollover ? b.carried : undefined,
            available: b.available,
            spent: b.spent,
            left: b.left,
            percent_used: Math.round(b.percent),
            state: b.state,
            spent_by_person: b.byPerson.length > 1 ? b.byPerson.map((p) => ({ name: p.name, spent: p.spent })) : undefined,
          }),
        ),
        top_shops: shops.map((s) => ({ shop: s.name, visits: s.visits, spent: s.total })),
      };
    },
  }),

  defineTool({
    name: "get_debts",
    title: "Debts",
    description:
      "Loans and credit cards: what's outstanding, payments left, estimated payoff month, the next due date, and a Paid/Unpaid status for each of the last 12 months. A month is paid once its payments reach the monthly instalment or minimum payment.",
    input: z.object({}),
    run: async (_, ctx) => (await getDebts(ctx.household.id, ctx.user.id, ctx.today)).map(debt),
  }),

  defineTool({
    name: "get_goals",
    title: "Pots and savings goals",
    description:
      "Pots (tabung): money set aside inside an account, with the amount in each. A pot may have a target, with the recent monthly pace, what's needed per month to hit the target date, and whether it's on track. A pot with pays_card holds money already spent on that credit card until the card is paid: owed, put_aside and not_covered show how much of the card is covered. Don't treat that money as savings.",
    input: z.object({ include_archived: z.boolean().default(false) }),
    run: async ({ include_archived }, ctx) => {
      const goals = await getGoals(ctx.household.id, ctx.user.id, ctx.today, { includeArchived: include_archived });
      return goals.map((g) =>
        compact({
          name: g.name,
          account: g.accountName,
          currency: g.currency,
          target: g.targetAmount,
          saved: g.saved,
          percent: g.percent === null ? undefined : Math.floor(g.percent),
          pays_card: g.card
            ? compact({
                card: g.card.name,
                owed: g.card.cover?.owed,
                put_aside: g.card.cover?.aside,
                not_covered: g.card.cover?.short,
                pay_day: g.card.payDay,
                payment_due: g.card.remind,
              })
            : undefined,
          target_date: g.targetDate,
          saving_per_month_recently: g.card ? undefined : g.pace.toFixed(2),
          needed_per_month: g.projection.neededPerMonth?.toFixed(2),
          months_left: g.projection.monthsLeft,
          months_to_reach_at_recent_pace: g.projection.monthsAtPace,
          status: g.card ? "card_payment" : g.projection.status,
          owner: g.ownerName,
          shared: g.visibility === "household",
          archived: g.archived || undefined,
        }),
      );
    },
  }),

  defineTool({
    name: "get_bills",
    title: "Bills and repeats",
    description:
      "Recurring bills, income and transfers: amount, how often, next due date (negative in_days means overdue), whether it's added automatically, and the monthly totals in the base currency.",
    input: z.object({}),
    run: async (_, ctx) => {
      const bills = await getBills(ctx.household.id, ctx.user.id, ctx.today, ctx.household.baseCurrency);
      return {
        base_currency: ctx.household.baseCurrency,
        per_month: { bills: monthlyTotal(bills, "expense"), income: monthlyTotal(bills, "income"), transfers: monthlyTotal(bills, "transfer") },
        items: bills.map((b) =>
          compact({
            name: b.name,
            type: b.type === "expense" ? "bill" : b.type,
            amount: b.amount,
            currency: b.currency,
            repeats: `every ${b.every === 1 ? "" : `${b.every} `}${{ weekly: "week", monthly: "month", yearly: "year" }[b.frequency]}${b.every === 1 ? "" : "s"}`,
            next_due: b.nextDate,
            in_days: b.dueIn,
            ends: b.endDate,
            added_automatically: b.autoAdd,
            paused: b.active ? undefined : true,
            account: b.accountName,
            to_account: b.toAccountName,
            category: b.categoryName,
            paid_to: b.merchant,
            per_month_in_base: b.monthlyBase,
            owner: b.ownerName,
            shared: b.visibility === "household",
          }),
        ),
      };
    },
  }),

  defineTool({
    name: "get_trips",
    title: "Trips",
    description: "Trips with dates and total spent. Give trip_id for one trip's spending by category, by person and by currency.",
    input: z.object({ trip_id: z.string().uuid().optional() }),
    run: async ({ trip_id }, ctx) => {
      const { user, household } = ctx;
      if (trip_id) {
        const trip = await getVisibleTrip(household.id, user.id, trip_id);
        if (!trip) throw new ToolInputError("No trip with that id.");
        const b = await getTripBreakdown(trip.id);
        return compact({
          name: trip.name,
          from: trip.startDate,
          to: trip.endDate,
          currency: trip.currency,
          budget: trip.budget,
          base_currency: household.baseCurrency,
          spent_in_base: sumAmounts(b.byCategory.map((c) => c.total)),
          by_category: b.byCategory.map((c) => ({ category: c.name, spent_in_base: c.total })),
          by_person: b.byPerson.map((p) => ({ name: p.name, spent_in_base: p.total })),
          by_currency: b.byCurrency.map((c) => ({ currency: c.currency, spent: c.total, in_base: c.base })),
        });
      }
      const trips = await getTrips(household.id, user.id);
      return trips.map((t) =>
        compact({
          id: t.id,
          name: t.name,
          from: t.startDate,
          to: t.endDate,
          currency: t.currency,
          budget: t.budget,
          spent_in_base: t.spent,
          entries: t.entries,
          owner: t.ownerName,
          shared: t.visibility === "household",
        }),
      );
    },
  }),

  defineTool({
    name: "get_trends",
    title: "Trends",
    description:
      "Month by month, in the base currency: income, spending, saved and debt paid, plus net worth at each month's end (unless this person hides savings).",
    input: z.object({
      months: z.number().int().min(2).max(24).default(12).describe("How many months, ending with this month"),
      end_month: month.optional().describe("YYYY-MM; defaults to this month"),
    }),
    run: async ({ months, end_month }, ctx) => {
      const { user, household, today } = ctx;
      const endMonth = end_month ?? today.slice(0, 7);
      const [series, worth] = await Promise.all([
        getMonthlySeries(household.id, user.id, endMonth, months),
        user.hideSavings ? null : getNetWorthSeries(household.id, user.id, endMonth, today, household.baseCurrency, months),
      ]);
      const worthBy = new Map(worth?.map((w) => [w.month, w.value]));
      return compact({
        base_currency: household.baseCurrency,
        net_worth_note: user.hideSavings ? "Net worth isn't shown because this person hides savings and asset balances." : undefined,
        months: series.map((s) =>
          compact({
            month: s.month,
            income: s.income,
            spending: s.expense,
            saved: s.saved,
            debt_paid: s.debtPaid,
            net_worth_at_end: worthBy.get(s.month),
          }),
        ),
      });
    },
  }),

  defineTool({
    name: "top_spending",
    title: "Top shops and items",
    description:
      "Between two dates: where the most was spent (in the base currency), and the items bought most often from scanned receipts.",
    input: z.object({
      from: date.optional().describe("First date, YYYY-MM-DD; defaults to three months ago"),
      to: date.optional().describe("Last date, YYYY-MM-DD; defaults to today"),
      limit: z.number().int().min(1).max(50).default(10),
    }),
    run: async (args, ctx) => {
      const { user, household, today } = ctx;
      const from = args.from ?? `${shiftMonth(today.slice(0, 7), -2)}-01`;
      const to = args.to ?? today;
      if (from > to) throw new ToolInputError("`from` is after `to`.");
      const [shops, items] = await Promise.all([
        getTopShops(household.id, user.id, from, to, args.limit),
        getTopItems(household.id, user.id, from, to, args.limit),
      ]);
      return {
        from,
        to,
        base_currency: household.baseCurrency,
        shops: shops.map((s) => ({ shop: s.name, visits: s.visits, spent: s.total })),
        items_from_receipts: items.map((i) => ({ item: i.name, times_bought: i.times, total: i.total, currency: i.currency })),
      };
    },
  }),

  defineTool({
    name: "check_affordability",
    title: "Can I afford it?",
    description:
      "Works out exactly whether a purchase is affordable now, by a date, or after saving up, the same way the app's Can I afford it? page does. Use this instead of doing the maths yourself. Returns a verdict (yes_now, yes_savings, save_by_date, short_by_date, save_up, not_realistic, no_data), the amount per month and the month it can be bought, suggested cuts from optional categories, and the figures used. Amounts are in the base currency.",
    input: z.object({
      price: z.string().max(20).describe("Price in the base currency, e.g. \"3500\""),
      by_date: date.optional().describe("Optional date to buy it by, YYYY-MM-DD"),
    }),
    run: async ({ price, by_date }, ctx) => {
      const parsed = parseAmount(price);
      if (!parsed.ok) throw new ToolInputError(`price: ${parsed.error}`);
      if (by_date && by_date <= ctx.today) throw new ToolInputError("by_date must be after today.");
      const advice = await getAdvice(ctx);
      const r = checkAffordability(advice.snapshot, Number(parsed.value), by_date ?? null);
      const steps = advice.priorities;
      const first = (key: string) => steps.find((x) => x.key === key)?.status === "todo";
      return compact({
        base_currency: ctx.household.baseCurrency,
        verdict: r.verdict,
        price: r2(r.price),
        by_date: r.byDate,
        free_to_spend_now: r2(r.availableNow),
        left_after_buying_now: r2(r.leftAfter),
        still_needed: r2(r.need),
        from_savings: r2(r.fromSavings),
        savings_option:
          r.savingsOption && !ctx.user.hideSavings
            ? { from_savings: r2(r.savingsOption.fromSavings), savings_after: r2(r.savingsOption.savingsAfter), emergency_fund_target: r2(r.savingsOption.emergencyTarget), note: "would leave less than the emergency fund" }
            : undefined,
        save_per_month: r2(r.perMonth),
        months: r.months,
        ready_month: r.readyMonth,
        paydays_left: r.paydaysLeft,
        short_per_month: r2(r.extraPerMonth),
        earliest_with_all_free_money: r.earliest ? { months: r.earliest.months, ready_month: r.earliest.readyMonth } : undefined,
        suggested_cuts: r.cuts.length ? r.cuts.map((c) => ({ category: c.name, typical_per_month: r2(c.monthly), cut: r2(c.cut) })) : undefined,
        with_cuts: r.withCuts
          ? compact({ free_each_month: r2(r.withCuts.free), months: r.withCuts.months, ready_month: r.withCuts.readyMonth, reaches_date: r.withCuts.reachesDate })
          : undefined,
        comes_first: [first("overdue") && "overdue payments", first("starter_fund") && "starter emergency fund", first("cards") && "credit card balances"].filter(Boolean),
        figures: snapshotOut(advice.snapshot, ctx.user.hideSavings),
      });
    },
  }),

  defineTool({
    name: "get_priorities",
    title: "Priorities",
    description:
      "Where spare money should go, in a fixed order: overdue payments, a starter emergency fund of one month of essentials, credit card balances (highest interest first), the full emergency fund, goals behind schedule, then everything else. Each step is done, todo or unknown, with amounts in the base currency. Also returns the typical month the advice is based on.",
    input: z.object({}),
    run: async (_, ctx) => {
      const advice = await getAdvice(ctx);
      const current = advice.priorities.find((x) => x.status !== "done")?.key;
      return {
        base_currency: ctx.household.baseCurrency,
        current_step: current,
        steps: advice.priorities.map((x, i) =>
          compact({
            order: i + 1,
            step: x.key,
            status: x.status,
            still_to_go: r2(x.amount),
            target: r2(x.target),
            items: x.items.length ? x.items.map((it) => compact({ name: it.name, amount: r2(it.amount), currency: it.currency, note: it.note })) : undefined,
          }),
        ),
        figures: snapshotOut(advice.snapshot, ctx.user.hideSavings),
      };
    },
  }),
];

export const INSTRUCTIONS = `BudgetBudie is a family's self-hosted budgeting app. These tools are read-only and act as one family member: they see only what that person can see in the app, and other people's private accounts are named "Private account".
Call get_overview first for today's date, the base currency and the accounts. Amounts are decimal strings: an entry's amount is in its own currency, and totals are in the base currency unless a field says otherwise. Loan and credit card balances are negative.
If savings are hidden for this person, respect that: don't estimate or reveal hidden balances.
For "can I afford…" or "what should I pay first" questions, use check_affordability and get_priorities: they do the maths exactly. Help with budgeting, saving and debt only, not investment advice.`;
