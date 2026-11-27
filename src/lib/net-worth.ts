import "server-only";
import { isDebtType } from "./defaults";
import { getRate } from "./fx";
import { compareAmounts, convertAmount, subtractAmounts, sumAmounts } from "./money";
import type { AccountWithBalance } from "./queries";

/**
 * Each account's balance in the base currency, and the totals: what you own,
 * what you owe and the difference. Foreign balances use today's rate; an
 * account with no rate available is left out and listed in `missing`.
 */
export async function getNetWorth(householdId: string, accounts: AccountWithBalance[], base: string, today: string) {
  const currencies = [...new Set(accounts.map((a) => a.currency).filter((c) => c !== base))];
  const rates = new Map(
    await Promise.all(currencies.map(async (c) => [c, (await getRate(householdId, c, base, today))?.rate ?? null] as const)),
  );
  const inBase = new Map<string, string>();
  const missing: string[] = [];
  for (const a of accounts) {
    const rate = a.currency === base ? "1" : rates.get(a.currency);
    if (!rate) missing.push(a.name);
    else inBase.set(a.id, a.currency === base ? a.balance : convertAmount(a.balance, rate));
  }
  const values = accounts.filter((a) => inBase.has(a.id)).map((a) => ({ a, v: inBase.get(a.id)! }));
  // A credit card in credit counts as an asset, a bank account overdrawn as a debt.
  const assets = sumAmounts(values.filter(({ v }) => compareAmounts(v, "0") > 0).map(({ v }) => v));
  const debts = sumAmounts(values.filter(({ v }) => compareAmounts(v, "0") < 0).map(({ v }) => v.replace("-", "")));
  return {
    inBase,
    assets,
    debts,
    net: subtractAmounts(assets, debts),
    missing,
    hasDebtAccounts: accounts.some((a) => isDebtType(a.type)),
  };
}
