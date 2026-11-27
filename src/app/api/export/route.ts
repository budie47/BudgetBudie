import { and, asc, eq, gte, lte, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { accounts, categories, goals, transactions, trips, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { isValidDate } from "@/lib/dates";
import { transactionVisibleTo } from "@/lib/queries";

export const dynamic = "force-dynamic";

const toAccounts = alias(accounts, "to_accounts");
const payers = alias(users, "payers");
const creators = alias(users, "creators");

/** Every entry you can see as a CSV file, optionally between two dates. The columns can be imported back. */
export async function GET(req: NextRequest) {
  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { user, household } = current;
  const from = req.nextUrl.searchParams.get("from") ?? "";
  const to = req.nextUrl.searchParams.get("to") ?? "";
  const conditions: SQL[] = [eq(transactions.householdId, household.id), transactionVisibleTo(user.id)];
  if (isValidDate(from)) conditions.push(gte(transactions.occurredOn, from));
  if (isValidDate(to)) conditions.push(lte(transactions.occurredOn, to));

  const rows = await db
    .select({
      t: transactions,
      account: accounts,
      toAccount: toAccounts,
      category: categories.name,
      payer: payers.name,
      creator: creators.name,
      trip: trips,
      goal: goals,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(toAccounts, eq(toAccounts.id, transactions.toAccountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(trips, eq(trips.id, transactions.tripId))
    .leftJoin(goals, eq(goals.id, transactions.goalId))
    .innerJoin(payers, eq(payers.id, transactions.paidBy))
    .innerJoin(creators, eq(creators.id, transactions.createdBy))
    .where(and(...conditions))
    .orderBy(asc(transactions.occurredOn), asc(transactions.createdAt));

  // Other people's private accounts, goals and trips stay unnamed, as in the app.
  const seen = (a: { ownerId: string; visibility: string } | null) => !!a && (a.ownerId === user.id || a.visibility === "household");
  const csv = toCsv([
    ["Date", "Type", "Amount", "Currency", `Amount (${household.baseCurrency})`, "Account", "To account", "Amount received", "Category", "Shop or payee", "Note", "Paid by", "Added by", "Trip", "Goal", "From receipt"],
    ...rows.map((r) => [
      r.t.occurredOn,
      r.t.type,
      r.t.amount,
      r.t.currency,
      r.t.baseAmount,
      seen(r.account) ? r.account.name : "Private account",
      r.toAccount ? (seen(r.toAccount) ? r.toAccount.name : "Private account") : "",
      r.toAccount && r.toAccount.currency !== r.t.currency ? r.t.toAmount : "",
      r.category ?? "",
      r.t.merchant ?? "",
      r.t.note ?? "",
      r.payer,
      r.creator,
      seen(r.trip) ? r.trip!.name : "",
      seen(r.goal) ? r.goal!.name : "",
      r.t.receiptId ? "yes" : "",
    ]),
  ]);
  const name = `budgetbudie-${isValidDate(from) ? from : "all"}${isValidDate(to) ? `-to-${to}` : ""}.csv`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
