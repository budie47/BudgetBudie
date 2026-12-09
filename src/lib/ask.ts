import "server-only";
import type { Household, User } from "@/db/schema";
import { getAdvice } from "./advisor";
import { checkAffordability } from "./advisor-math";
import { parseQuestion, type AskContext, type Lang } from "./ask-parse";
import {
  affordReply,
  debtsReply,
  freeReply,
  goalsReply,
  helpReply,
  investmentReply,
  prioritiesReply,
  spendingReply,
  type DebtLine,
  type Reply,
} from "./ask-words";
import { canWrite } from "./auth";
import { monthRange } from "./dates";
import { getDebts, type DebtStatus } from "./debts";
import { getGoals } from "./goals";
import { getMonthTotals } from "./queries";
import { getCategoryComparison } from "./reports";

export type LangChoice = "auto" | Lang;
type Ctx = { user: User; household: Household; today: string };

function debtKind(d: DebtStatus): DebtLine["kind"] {
  if (d.type === "credit_card") return "card";
  switch (d.debtKind) {
    case "hire_purchase":
      return "car";
    case "housing":
      return "house";
    case "ptptn":
      return "ptptn";
    case "personal":
      return "personal";
    default:
      return "loan";
  }
}

/** Reads a question and answers it from the engine. Nothing is saved. */
export async function answer(ctx: Ctx, text: string, prev: AskContext | null, choice: LangChoice): Promise<{ reply: Reply; context: AskContext }> {
  const { user, household, today } = ctx;
  const parsed = parseQuestion(text, today, prev);
  const lang: Lang = choice === "auto" ? parsed.lang : choice;
  const currency = household.baseCurrency;
  const context: AskContext = { intent: parsed.intent, amount: parsed.amount, by: parsed.by, item: parsed.item, month: parsed.month, debt: parsed.debt };

  switch (parsed.intent) {
    case "afford": {
      const advice = await getAdvice(ctx);
      const result = parsed.amount !== null ? checkAffordability(advice.snapshot, parsed.amount, parsed.by) : null;
      return {
        context,
        reply: affordReply({
          parsed,
          lang,
          result,
          snapshot: advice.snapshot,
          steps: advice.priorities,
          currency,
          canWrite: canWrite(user),
          hideSavings: user.hideSavings,
          today,
        }),
      };
    }
    case "free": {
      const advice = await getAdvice(ctx);
      return { context, reply: freeReply({ lang, snapshot: advice.snapshot, inputs: advice.inputs, currency }) };
    }
    case "priorities": {
      const advice = await getAdvice(ctx);
      return { context, reply: prioritiesReply({ lang, snapshot: advice.snapshot, steps: advice.priorities, currency, canWrite: canWrite(user) }) };
    }
    case "spending": {
      const month = parsed.month ?? today.slice(0, 7);
      const { start, end } = monthRange(month);
      const [totals, categories] = await Promise.all([
        getMonthTotals(household.id, user.id, start, end),
        getCategoryComparison(household.id, user.id, month),
      ]);
      return {
        context,
        reply: spendingReply({
          lang,
          month,
          today,
          spent: totals.expense,
          income: totals.income,
          categories: categories.filter((c) => Number(c.total) > 0 || Number(c.average) > 0),
          currency,
        }),
      };
    }
    case "goals": {
      const [goals, advice] = await Promise.all([getGoals(household.id, user.id, today), getAdvice(ctx)]);
      return {
        context,
        reply: goalsReply({
          lang,
          goals: goals.map((g) => ({
            name: g.name,
            currency: g.currency,
            saved: g.saved,
            target: g.targetAmount,
            percent: Math.floor(g.percent),
            status: g.projection.status,
            neededPerMonth: g.projection.neededPerMonth,
            targetDate: g.targetDate,
            isEmergencyFund: g.isEmergencyFund,
          })),
          essentials: advice.snapshot.essentials,
          emergencyMonths: advice.snapshot.emergency.months,
          currency,
          canWrite: canWrite(user),
        }),
      };
    }
    case "debts": {
      const debts = await getDebts(household.id, user.id, today);
      return {
        context,
        reply: debtsReply({
          lang,
          filter: parsed.debt,
          currency,
          debts: debts
            .filter((d) => !d.archived)
            .map((d) => ({
              name: d.name,
              kind: debtKind(d),
              currency: d.currency,
              owed: d.owed,
              paymentsLeft: d.paymentsLeft,
              payoffMonth: d.payoffMonth,
              neverPaidOff: d.neverPaidOff,
              paid: d.months.at(-1)?.status ? d.months.at(-1)!.status === "paid" : null,
              dueDate: d.due && !d.due.paid ? d.due.date : null,
              interestRate: d.interestRate,
            })),
        }),
      };
    }
    case "investment":
      return { context, reply: investmentReply(lang) };
    default:
      return { context, reply: helpReply(lang) };
  }
}
