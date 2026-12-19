import "server-only";
import { and, desc, eq, gte, inArray, isNull, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { accounts, goals, potMoves, transactions, type Account } from "@/db/schema";
import { isDebtType, isSavingsType } from "./defaults";
import { getGoals, goalVisibleTo, type GoalStatus } from "./goals";
import { compareAmounts, formatMoney, subtractAmounts, sumAmounts } from "./money";
import { formatSource, parseSource, type AsideSource } from "./pot-math";
import { accountVisibleTo, getAccountsWithBalances, transactionVisibleTo, type AccountWithBalance } from "./queries";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// ---- Setting money aside for card entries -----------------------------------
// When you pay by credit card, the money for it can be set aside straight away
// in the pot that pays the card. From another pot in the same account that's a
// pot move; from another account it's a transfer. Either one is tied to the
// card entry, so it's changed and deleted with it.

export type CardPotOption = {
  cardId: string;
  potId: string;
  potName: string;
  accountName: string;
  sources: { value: string; label: string; group: "pot" | "account" }[];
};

export type SetAsideOptions = {
  cards: CardPotOption[];
  /** The source used last for each category ("" for none), to preselect it. */
  defaults: Record<string, string>;
};

/** Credit cards that have a pot, and where money for each can come from. */
export async function getSetAsideOptions(
  householdId: string,
  userId: string,
  today: string,
  opts: { keep?: AsideSource | null; accounts?: AccountWithBalance[] } = {},
): Promise<SetAsideOptions> {
  const pots = (await getGoals(householdId, userId, today, { includeArchived: !!opts.keep })).filter(
    (g) => !g.archived || (opts.keep?.kind === "pot" && g.id === opts.keep.id),
  );
  const cardPots = pots.filter((g) => g.card?.cover && g.accountVisible && !g.archived);
  if (!cardPots.length) return { cards: [], defaults: {} };
  const [accountRows, defaults] = await Promise.all([
    opts.accounts ?? getAccountsWithBalances(householdId, userId),
    getLastSources(userId),
  ]);
  const cards: CardPotOption[] = [];
  // Your own pot for a card comes before one shared with you.
  for (const pot of [...cardPots].sort((a, b) => Number(b.ownerId === userId) - Number(a.ownerId === userId))) {
    if (cards.some((c) => c.cardId === pot.card!.id)) continue;
    cards.push({
      cardId: pot.card!.id,
      potId: pot.id,
      potName: pot.name,
      accountName: pot.accountName,
      sources: [
        ...pots
          .filter((g) => !g.card && g.accountId === pot.accountId)
          .map((g) => ({ value: formatSource({ kind: "pot", id: g.id }), label: `${g.name} · ${formatMoney(g.saved, g.currency)}`, group: "pot" as const })),
        ...accountRows
          .filter((a) => !isDebtType(a.type) && a.type !== "asset" && a.currency === pot.currency && (!a.archived || a.id === opts.keep?.id))
          .map((a) => ({
            value: formatSource({ kind: "account", id: a.id }),
            label:
              a.id === pot.accountId
                ? `${a.name}, not in a pot`
                : isSavingsType(a.type)
                  ? a.name
                  : `${a.name} · ${formatMoney(a.balance, a.currency)}`,
            group: "account" as const,
          })),
      ],
    });
  }
  return { cards, defaults };
}

/** For each category, where this person last set card money aside from. */
async function getLastSources(userId: string): Promise<Record<string, string>> {
  const rows = await db.execute<{ category: string; source: string }>(sql`
    select distinct on (category) category, source from (
      select coalesce(e.category_id::text, '') as category, m.created_at,
        case when m.from_goal_id is null then 'account:' || g.account_id else 'pot:' || m.from_goal_id end as source
      from pot_moves m
      join transactions e on e.id = m.transaction_id
      join goals g on g.id = m.to_goal_id
      where m.created_by = ${userId}
      union all
      select coalesce(e.category_id::text, ''), c.created_at, 'account:' || c.account_id
      from transactions c
      join transactions e on e.id = c.covers_id
      where c.created_by = ${userId}
    ) x order by category, created_at desc`);
  return Object.fromEntries(rows.rows.map((r) => [r.category, r.source]));
}

export type Cover = { source: AsideSource; amount: string };

/** Where the money for a card entry was set aside from, or null. */
export async function getCover(entryId: string): Promise<Cover | null> {
  const [[move], [transfer]] = await Promise.all([
    db
      .select({ from: potMoves.fromGoalId, accountId: goals.accountId, amount: potMoves.amount })
      .from(potMoves)
      .innerJoin(goals, eq(goals.id, potMoves.toGoalId))
      .where(eq(potMoves.transactionId, entryId))
      .limit(1),
    db
      .select({ accountId: transactions.accountId, amount: transactions.amount })
      .from(transactions)
      .where(eq(transactions.coversId, entryId))
      .limit(1),
  ]);
  if (move) return { source: move.from ? { kind: "pot", id: move.from } : { kind: "account", id: move.accountId }, amount: move.amount };
  if (transfer) return { source: { kind: "account", id: transfer.accountId }, amount: transfer.amount };
  return null;
}

export type CoverPlan = { source: AsideSource; potId: string };

/**
 * Checks a chosen source for an amount charged to `cardId`. `replacing` is
 * what an entry being edited already took, which is put back first.
 */
export async function planCover(opts: {
  householdId: string;
  userId: string;
  today: string;
  cardId: string;
  amount: string;
  raw: string;
  replacing?: Cover | null;
}): Promise<{ ok: true; plan: CoverPlan | null } | { ok: false; error: string }> {
  if (!opts.raw) return { ok: true, plan: null };
  const source = parseSource(opts.raw);
  const options = await getSetAsideOptions(opts.householdId, opts.userId, opts.today, { keep: opts.replacing?.source });
  const card = options.cards.find((c) => c.cardId === opts.cardId);
  if (!source || !card?.sources.some((s) => s.value === formatSource(source))) {
    return { ok: false, error: "Choose where to take the money from, or don't set it aside." };
  }
  if (source.kind === "pot") {
    const [pot] = await getGoals(opts.householdId, opts.userId, opts.today, { includeArchived: true, ids: [source.id] });
    const back = opts.replacing?.source.kind === "pot" && opts.replacing.source.id === source.id ? opts.replacing.amount : "0";
    const available = sumAmounts([pot.saved, back]);
    if (compareAmounts(available, opts.amount) < 0) {
      return { ok: false, error: `${pot.name} only has ${formatMoney(available, pot.currency)}. Choose another pot or don't set it aside.` };
    }
  }
  return { ok: true, plan: { source, potId: card.potId } };
}

type CoveredEntry = {
  id: string;
  householdId: string;
  /** What the card was charged, in the card's currency, and its value in the base currency. */
  amount: string;
  baseAmount: string;
  fxRate: string | null;
  occurredOn: string;
  label: string | null;
};

/** Records (or replaces, or with no plan removes) the money set aside for a card entry. */
export async function writeCover(tx: Tx, userId: string, entry: CoveredEntry, plan: CoverPlan | null) {
  await tx.delete(potMoves).where(eq(potMoves.transactionId, entry.id));
  await tx.delete(transactions).where(eq(transactions.coversId, entry.id));
  if (!plan) return;
  const [pot] = await tx
    .select({ goal: goals, account: accounts })
    .from(goals)
    .innerJoin(accounts, eq(accounts.id, goals.accountId))
    .where(eq(goals.id, plan.potId));
  const note = entry.label ? `Set aside for ${entry.label}`.slice(0, 500) : "Set aside for a card payment";
  if (plan.source.kind === "pot" || plan.source.id === pot.account.id) {
    await tx.insert(potMoves).values({
      householdId: entry.householdId,
      fromGoalId: plan.source.kind === "pot" ? plan.source.id : null,
      toGoalId: pot.goal.id,
      amount: entry.amount,
      occurredOn: entry.occurredOn,
      transactionId: entry.id,
      createdBy: userId,
    });
    return;
  }
  const [from] = await tx.select().from(accounts).where(eq(accounts.id, plan.source.id));
  await tx.insert(transactions).values({
    householdId: entry.householdId,
    type: "transfer",
    amount: entry.amount,
    currency: from.currency,
    baseAmount: entry.baseAmount,
    fxRate: entry.fxRate,
    occurredOn: entry.occurredOn,
    accountId: from.id,
    toAccountId: pot.account.id,
    toAmount: entry.amount,
    goalId: pot.goal.id,
    coversId: entry.id,
    note,
    visibility: from.visibility === "household" && pot.account.visibility === "household" ? "household" : "private",
    paidBy: userId,
    createdBy: userId,
  });
}

/**
 * Keeps the set-aside amount and date in step when an entry is changed by
 * someone whose form can't show where the money came from.
 */
export async function syncCover(tx: Tx, entry: CoveredEntry) {
  await tx.update(potMoves).set({ amount: entry.amount, occurredOn: entry.occurredOn }).where(eq(potMoves.transactionId, entry.id));
  await tx
    .update(transactions)
    .set({ amount: entry.amount, toAmount: entry.amount, baseAmount: entry.baseAmount, fxRate: entry.fxRate, occurredOn: entry.occurredOn })
    .where(eq(transactions.coversId, entry.id));
}

/** What a card was charged for an entry, in the card's currency. */
export function chargedAmount(entry: { amount: string; currency: string; baseAmount: string }, card: Pick<Account, "currency">) {
  return entry.currency === card.currency ? entry.amount : entry.baseAmount;
}

/** "Move RM85.00 from Car to UOB payment" after saving, as a reminder to do the same at the bank. */
export async function getCoverSummary(householdId: string, userId: string, entryIds: string[]) {
  if (!entryIds.length) return null;
  const fromPot = alias(goals, "from_pot");
  const toPot = alias(goals, "to_pot");
  const [moves, transfers] = await Promise.all([
    db
      .select({ amount: potMoves.amount, currency: accounts.currency, from: fromPot.name, to: toPot.name, account: accounts.name })
      .from(potMoves)
      .innerJoin(toPot, eq(toPot.id, potMoves.toGoalId))
      .innerJoin(accounts, eq(accounts.id, toPot.accountId))
      .leftJoin(fromPot, eq(fromPot.id, potMoves.fromGoalId))
      .where(and(eq(potMoves.householdId, householdId), eq(potMoves.createdBy, userId), inArray(potMoves.transactionId, entryIds))),
    db
      .select({ amount: transactions.amount, currency: transactions.currency, from: accounts.name, to: toPot.name })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .innerJoin(toPot, eq(toPot.id, transactions.goalId))
      .where(and(eq(transactions.householdId, householdId), eq(transactions.createdBy, userId), inArray(transactions.coversId, entryIds))),
  ]);
  const all = [...moves.map((m) => ({ ...m, from: m.from ?? m.account })), ...transfers];
  if (!all.length) return null;
  return { amount: formatMoney(sumAmounts(all.map((a) => a.amount)), all[0].currency), from: all[0].from, to: all[0].to };
}

// ---- Pot pages --------------------------------------------------------------

export type PotMoveRow = {
  id: string;
  /** Positive when money came into this pot. */
  amount: string;
  occurredOn: string;
  /** The pot on the other side, or null for money that isn't in a pot. */
  other: string | null;
  note: string | null;
  entryId: string | null;
  entryLabel: string | null;
  canDelete: boolean;
};

/** Money moved between this pot and others in the same account, newest first. */
export async function getPotMoves(householdId: string, userId: string, potId: string, limit: number): Promise<PotMoveRow[]> {
  const other = alias(goals, "other_pot");
  const rows = await db
    .select({
      m: potMoves,
      otherId: other.id,
      otherName: other.name,
      otherSeen: sql<boolean>`coalesce(${other.ownerId} = ${userId} or ${other.visibility} = 'household', false)`,
      merchant: transactions.merchant,
      entryNote: transactions.note,
      entrySeen: sql<boolean>`coalesce(${transactionVisibleTo(userId)}, false)`,
    })
    .from(potMoves)
    .leftJoin(other, sql`${other.id} = case when ${potMoves.toGoalId} = ${potId} then ${potMoves.fromGoalId} else ${potMoves.toGoalId} end`)
    .leftJoin(transactions, eq(transactions.id, potMoves.transactionId))
    .leftJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(and(eq(potMoves.householdId, householdId), or(eq(potMoves.fromGoalId, potId), eq(potMoves.toGoalId, potId))))
    .orderBy(desc(potMoves.occurredOn), desc(potMoves.createdAt))
    .limit(limit);
  return rows.map(({ m, otherId, otherName, otherSeen, merchant, entryNote, entrySeen }) => ({
    id: m.id,
    amount: m.toGoalId === potId ? m.amount : `-${m.amount}`,
    occurredOn: m.occurredOn,
    other: otherId ? (otherSeen ? otherName : "a private pot") : null,
    note: m.note,
    entryId: m.transactionId && entrySeen ? m.transactionId : null,
    entryLabel: m.transactionId ? (entrySeen ? merchant || entryNote || "Card entry" : "A card entry") : null,
    canDelete: !m.transactionId && m.createdBy === userId,
  }));
}

/** Card entries added since the pot was linked and the card last paid, with no money set aside. */
export async function getUncoveredEntries(householdId: string, userId: string, pot: GoalStatus) {
  if (!pot.card?.cover || !pot.card.linkedAt) return [];
  const covering = alias(transactions, "covering");
  const conditions = [
    eq(transactions.householdId, householdId),
    eq(transactions.accountId, pot.card.id),
    transactionVisibleTo(userId),
    inArray(transactions.type, ["expense", "transfer"]),
    gte(transactions.createdAt, pot.card.linkedAt),
    notExists(db.select({ x: sql`1` }).from(potMoves).where(eq(potMoves.transactionId, transactions.id))),
    notExists(db.select({ x: sql`1` }).from(covering).where(eq(covering.coversId, transactions.id))),
  ];
  if (pot.card.lastPaidOn) conditions.push(gte(transactions.occurredOn, pot.card.lastPaidOn));
  return db
    .select({
      id: transactions.id,
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
      occurredOn: transactions.occurredOn,
      merchant: transactions.merchant,
      note: transactions.note,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(and(...conditions))
    .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt))
    .limit(10);
}

export type PotAccount = {
  id: string;
  name: string;
  currency: string;
  type: AccountWithBalance["type"];
  /** Money in the account that isn't in any pot; negative when the pots hold more than the account. Null when it can't be shown. */
  unassigned: string | null;
};

/** The accounts pots are kept in, with the money that isn't in a pot. */
export async function getPotAccounts(householdId: string, userId: string, pots: GoalStatus[]): Promise<PotAccount[]> {
  const ids = new Set(pots.filter((p) => !p.archived && p.accountVisible).map((p) => p.accountId));
  if (!ids.size) return [];
  const [accountRows, others] = await Promise.all([
    getAccountsWithBalances(householdId, userId, true),
    // With someone else's private pot in the account, the figure would be wrong.
    db
      .select({ accountId: goals.accountId })
      .from(goals)
      .where(and(inArray(goals.accountId, [...ids]), eq(goals.archived, false), sql`not (${goalVisibleTo(userId)})`)),
  ]);
  return accountRows
    .filter((a) => ids.has(a.id))
    .map((a) => ({
      id: a.id,
      name: a.name,
      currency: a.currency,
      type: a.type,
      unassigned: others.some((o) => o.accountId === a.id)
        ? null
        : subtractAmounts(a.balance, sumAmounts(pots.filter((p) => !p.archived && p.accountId === a.id).map((p) => p.saved))),
    }));
}

/** Credit cards that don't have one of this person's active pots yet. */
export async function getCardsWithoutPot(householdId: string, userId: string, exceptPotId?: string) {
  const rows = await db
    .select({ id: accounts.id, name: accounts.name, currency: accounts.currency })
    .from(accounts)
    .leftJoin(goals, and(eq(goals.cardAccountId, accounts.id), eq(goals.ownerId, userId), eq(goals.archived, false)))
    .where(
      and(
        eq(accounts.householdId, householdId),
        eq(accounts.type, "credit_card"),
        accountVisibleTo(userId),
        exceptPotId
          ? or(and(isNull(goals.id), eq(accounts.archived, false)), eq(goals.id, exceptPotId))
          : and(isNull(goals.id), eq(accounts.archived, false)),
      ),
    );
  return rows;
}
