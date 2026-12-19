import "server-only";
import { CURRENCIES } from "./defaults";
import { getGoalOptions } from "./goals";
import type { AsideSource } from "./pot-math";
import { getSetAsideOptions } from "./pots";
import { getAccountsWithBalances, getCategories, getMembers } from "./queries";
import { getTripOptions } from "./trips";

/** Everything the entry form lists: accounts, categories, members, trips, pots and currencies. */
export async function getEntryOptions(
  householdId: string,
  userId: string,
  baseCurrency: string,
  keep: { accountIds?: (string | null)[]; categoryId?: string | null; paidBy?: string; tripId?: string | null; setAside?: AsideSource | null } = {},
) {
  const [accountRows, categoryRows, members, trips, goals] = await Promise.all([
    getAccountsWithBalances(householdId, userId, true),
    getCategories(householdId, true),
    getMembers(householdId, true),
    getTripOptions(householdId, userId, keep.tripId),
    getGoalOptions(householdId, userId),
  ]);
  const setAside = await getSetAsideOptions(householdId, userId, new Date().toISOString().slice(0, 10), {
    keep: keep.setAside,
    accounts: accountRows.filter((a) => !a.archived || a.id === keep.setAside?.id),
  });
  // Active accounts, categories and members, plus whichever an entry being edited already uses.
  const accounts = accountRows
    .filter((a) => !a.archived || keep.accountIds?.includes(a.id))
    .map((a) => ({ id: a.id, name: a.name, currency: a.currency, shared: a.visibility === "household", type: a.type }));
  const categories = categoryRows
    .filter((c) => !c.archived || c.id === keep.categoryId)
    .map((c) => ({ id: c.id, name: c.name, kind: c.kind, color: c.color }));
  const people = members
    .filter((m) => (!m.disabled && m.role !== "viewer") || m.id === keep.paidBy || m.id === userId)
    .map((m) => ({ id: m.id, name: m.name }));
  const currencies = [baseCurrency, ...CURRENCIES.filter((c) => c !== baseCurrency)];
  return {
    accounts,
    categories,
    members: people,
    trips: trips.map((t) => ({ id: t.id, name: t.name, currency: t.currency })),
    goals,
    setAside,
    currencies,
  };
}
