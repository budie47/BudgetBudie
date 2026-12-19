// Pure helpers for pots and credit card payment pots.

import { addDays, daysBetween, dueDates } from "./dates";
import { compareAmounts, subtractAmounts } from "./money";

/** Where money set aside for a card entry comes from: another pot, or an account. */
export type AsideSource = { kind: "pot" | "account"; id: string };

const SOURCE = /^(pot|account):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** Reads "pot:<id>" or "account:<id>" from a form; null for anything else. */
export function parseSource(value: string): AsideSource | null {
  const m = SOURCE.exec(value);
  return m ? { kind: m[1].toLowerCase() as AsideSource["kind"], id: m[2].toLowerCase() } : null;
}

export function formatSource(s: AsideSource): string {
  return `${s.kind}:${s.id}`;
}

/** How a card's balance compares with the money put aside for it. All amounts are 0 or more. */
export type CardCover = {
  owed: string;
  aside: string;
  /** Owed but not put aside yet. */
  short: string;
  /** Put aside beyond what's owed. */
  extra: string;
  /** What can be paid from the pot now. */
  payable: string;
};

/** `cardBalance` is negative while money is owed; `aside` is what's in the pot. */
export function cardCover(cardBalance: string, aside: string): CardCover {
  const positive = (v: string) => (compareAmounts(v, "0") > 0 ? v : "0.00");
  const owed = positive(subtractAmounts("0", cardBalance));
  const held = positive(aside);
  return {
    owed,
    aside: held,
    short: positive(subtractAmounts(owed, held)),
    extra: positive(subtractAmounts(held, owed)),
    payable: compareAmounts(held, owed) < 0 ? held : owed,
  };
}

// A payment made a few days early counts for the pay day, and the reminder
// stops after a while so it doesn't nag all month.
const EARLY_DAYS = 5;
const REMIND_DAYS = 10;

/**
 * The pay day to remind about today, or null. `lastPaidOn` is when money last
 * left the pot's account from this pot; `linkedOn` is when the pot was set up
 * for the card, so a pay day before that is never reminded about.
 */
export function cardPayReminder(opts: {
  today: string;
  payDay: number | null;
  lastPaidOn: string | null;
  linkedOn: string | null;
  payable: string;
}): string | null {
  if (!opts.payDay || compareAmounts(opts.payable, "0") <= 0) return null;
  const { next, previous } = dueDates(opts.today, opts.payDay);
  const day = next === opts.today ? next : previous;
  if (daysBetween(day, opts.today) > REMIND_DAYS) return null;
  if (opts.linkedOn && opts.linkedOn > day) return null;
  if (opts.lastPaidOn && opts.lastPaidOn >= addDays(day, -EARLY_DAYS)) return null;
  return day;
}
