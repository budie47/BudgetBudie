"use client";

import { ArrowDown } from "lucide-react";
import { useActionState, useState } from "react";
import { FieldError, FormError, SubmitButton, valueOf, type FormState } from "./form-bits";
import { ConvertedAmount } from "./converted-amount";
import { SetAsideField, defaultSource } from "./set-aside-field";
import { useRate } from "./use-rate";
import type { SetAsideOptions } from "@/lib/pots";
import { convertAmount, currencySymbol, divideRates, parseAmount } from "@/lib/money";

type Option = { id: string; name: string };
type CategoryOption = Option & { kind: "expense" | "income"; color: string };
export type AccountOption = Option & { currency: string; shared: boolean; type: string };
export type GoalOption = Option & { accountId: string };
export type TripChoice = Option & { currency: string };
type EntryType = "expense" | "income" | "transfer";

export type TransactionFormValues = {
  id?: string;
  type: EntryType;
  amount: string;
  occurredOn: string;
  accountId: string;
  toAccountId: string;
  /** Empty means work it out from the rates. */
  toAmount: string;
  currency: string;
  /** Empty means work it out from the rates. */
  baseAmount: string;
  tripId: string;
  goalId: string;
  categoryId: string;
  merchant: string;
  note: string;
  paidBy: string;
  shared: boolean;
  /** Where card money was set aside from, as "pot:<id>" or "account:<id>"; "" for not set aside. */
  setAside: string;
  returnTo?: string;
};

const TYPES: { value: EntryType; label: string }[] = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfer" },
];

function accountLabel(a: AccountOption, base: string) {
  return a.currency === base ? a.name : `${a.name} (${a.currency})`;
}

export function TransactionForm({
  action,
  initial,
  accounts,
  categories,
  members,
  trips = [],
  goals = [],
  setAside,
  baseCurrency,
  currencies,
  mode,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  initial: TransactionFormValues;
  accounts: AccountOption[];
  categories: CategoryOption[];
  members: Option[];
  trips?: TripChoice[];
  goals?: GoalOption[];
  setAside: SetAsideOptions;
  baseCurrency: string;
  currencies: string[];
  mode: "create" | "edit";
}) {
  const base = baseCurrency;
  const [state, formAction] = useActionState(action, undefined);
  const [type, setType] = useState<EntryType>(initial.type);
  const [amount, setAmount] = useState(initial.amount);
  const [date, setDate] = useState(initial.occurredOn);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [accountId, setAccountId] = useState(initial.accountId);
  const [toAccountId, setToAccountId] = useState(
    initial.toAccountId || accounts.find((a) => a.id !== initial.accountId)?.id || "",
  );
  const [currency, setCurrency] = useState(initial.currency);
  const [tripId, setTripId] = useState(initial.tripId);
  const [goalId, setGoalId] = useState(initial.goalId);
  // A typed RM amount (or amount received), kept until the amount, currency or date changes.
  const [baseOverride, setBaseOverride] = useState<string | null>(initial.baseAmount || null);
  const [toOverride, setToOverride] = useState<string | null>(initial.toAmount || null);

  // Null until changed by hand. New entries then start from the source last
  // used for the category; edited ones from what was saved.
  const [asideChoice, setAsideChoice] = useState<string | null>(mode === "edit" ? initial.setAside : null);

  const account = accounts.find((a) => a.id === accountId);
  const toAccount = accounts.find((a) => a.id === toAccountId);
  const fromCurrency = account?.currency ?? base;
  const toCurrency = toAccount?.currency ?? base;
  // Spending abroad works from an account in that currency, or from a base-currency account.
  const entryCurrency = type === "transfer" ? fromCurrency : fromCurrency !== base ? fromCurrency : currency;
  const parsedAmount = parseAmount(amount);

  const fromRate = useRate(fromCurrency, base, date);
  const toRate = useRate(toCurrency, base, date);
  const autoTo =
    parsedAmount.ok && fromRate.rate && toRate.rate
      ? convertAmount(parsedAmount.value, divideRates(fromRate.rate.rate, toRate.rate.rate))
      : null;

  const visibleCategories = categories.filter((c) => c.kind === type);
  const goalChoices = goals.filter((g) => g.accountId === toAccountId || g.accountId === accountId);

  function resetConversions() {
    setBaseOverride(null);
    setToOverride(null);
  }

  function switchType(next: EntryType) {
    setType(next);
    if (!categories.some((c) => c.id === categoryId && c.kind === next)) setCategoryId("");
  }

  function changeAccount(id: string) {
    setAccountId(id);
    const next = accounts.find((a) => a.id === id);
    if (next && next.currency !== base) setCurrency(next.currency);
    if (id === toAccountId) setToAccountId(accounts.find((a) => a.id !== id)?.id ?? "");
    resetConversions();
  }

  function changeTrip(id: string) {
    setTripId(id);
    const trip = trips.find((t) => t.id === id);
    if (trip && fromCurrency === base) {
      setCurrency(trip.currency);
      resetConversions();
    }
  }

  const transfer = type === "transfer";
  const onCard = type !== "income" && account?.type === "credit_card";
  const asideCard = setAside.cards.find((c) => c.cardId === accountId);
  const asideValue =
    asideChoice !== null
      ? asideCard?.sources.some((s) => s.value === asideChoice)
        ? asideChoice
        : ""
      : defaultSource(setAside, accountId, transfer ? "" : categoryId);

  return (
    <form action={formAction} className="flex flex-col gap-5">
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      {initial.returnTo ? <input type="hidden" name="returnTo" value={initial.returnTo} /> : null}
      <input type="hidden" name="type" value={type} />
      <FormError state={state} />

      <div role="radiogroup" aria-label="Type" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
        {TYPES.map((t) => (
          <button
            key={t.value}
            type="button"
            role="radio"
            aria-checked={type === t.value}
            onClick={() => switchType(t.value)}
            className={`rounded-lg py-2 text-sm font-bold transition ${
              type === t.value ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="card flex flex-col items-center gap-2 px-4 py-5">
        <label htmlFor="amount" className="text-sm text-muted">
          {transfer ? "Amount moved" : "Amount"}
        </label>
        <div className="flex items-baseline gap-2">
          {!transfer && fromCurrency === base ? (
            <>
              <label htmlFor="currency" className="sr-only">
                Currency
              </label>
              <select
                id="currency"
                name="currency"
                value={currency}
                onChange={(e) => {
                  setCurrency(e.target.value);
                  resetConversions();
                }}
                className="rounded-lg border border-line bg-surface px-1.5 py-1 font-display text-lg font-bold text-muted"
              >
                {currencies.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <input type="hidden" name="currency" value={entryCurrency} />
              <span className="font-display text-2xl font-bold text-muted">{currencySymbol(entryCurrency)}</span>
            </>
          )}
          <input
            id="amount"
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              resetConversions();
            }}
            placeholder="0.00"
            autoFocus={mode === "create"}
            required
            className={`tabular w-44 bg-transparent text-center font-display text-4xl font-extrabold tracking-tight outline-none placeholder:text-muted/50 ${
              type === "income" ? "text-accent" : ""
            }`}
          />
        </div>
        <FieldError state={state} name="amount" />
        <FieldError state={state} name="currency" />

        {!transfer && entryCurrency !== base ? (
          <>
            <ConvertedAmount
              name="baseAmount"
              currency={entryCurrency}
              base={base}
              amount={parsedAmount.ok ? parsedAmount.value : null}
              date={date}
              value={baseOverride}
              onChange={setBaseOverride}
            />
            <FieldError state={state} name="baseAmount" />
          </>
        ) : null}
      </div>

      {transfer ? (
        <div className="flex flex-col gap-2">
          <div>
            <label htmlFor="accountId" className="field-label">
              From
            </label>
            <select id="accountId" name="accountId" className="input" value={accountId} onChange={(e) => changeAccount(e.target.value)} required>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {accountLabel(a, base)}
                </option>
              ))}
            </select>
            <FieldError state={state} name="accountId" />
          </div>
          <ArrowDown size={18} className="mx-auto text-muted" aria-hidden="true" />
          <div>
            <label htmlFor="toAccountId" className="field-label">
              To
            </label>
            <select
              id="toAccountId"
              name="toAccountId"
              className="input"
              value={toAccountId}
              onChange={(e) => {
                setToAccountId(e.target.value);
                setToOverride(null);
                if (!goals.some((g) => g.id === goalId && (g.accountId === e.target.value || g.accountId === accountId))) setGoalId("");
              }}
              required
            >
              {accounts
                .filter((a) => a.id !== accountId)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {accountLabel(a, base)}
                  </option>
                ))}
            </select>
            <FieldError state={state} name="toAccountId" />
          </div>
          {toAccount && toCurrency !== fromCurrency ? (
            <div>
              <label htmlFor="toAmount" className="field-label">
                Amount received in {toCurrency}
              </label>
              <input
                id="toAmount"
                name="toAmount"
                inputMode="decimal"
                className="input tabular"
                value={toOverride ?? autoTo ?? ""}
                onChange={(e) => setToOverride(e.target.value)}
                placeholder="0.00"
              />
              <p className="mt-1.5 text-sm text-muted">
                {toOverride === null && autoTo ? "Worked out from today's rates. Change it to what you actually got." : "What arrived in the account."}
              </p>
              <FieldError state={state} name="toAmount" />
            </div>
          ) : null}
          {toAccount ? (
            <p className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm text-muted">
              {toAccount.type === "loan" || toAccount.type === "credit_card"
                ? `Records a payment to ${toAccount.name}. Not counted as spending.`
                : toAccount.type === "savings" || toAccount.type === "asset"
                  ? "Counted as saved this month, not as spending."
                  : "Moves money between accounts. Not counted as spending or income."}
            </p>
          ) : null}
          {goalChoices.length ? (
            <div>
              <label htmlFor="goalId" className="field-label">
                Pot
              </label>
              <select id="goalId" name="goalId" className="input" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
                <option value="">None</option>
                {goalChoices.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.accountId === toAccountId ? `Add to ${g.name}` : `Take from ${g.name}`}
                  </option>
                ))}
              </select>
              <FieldError state={state} name="goalId" />
            </div>
          ) : null}
        </div>
      ) : (
        <fieldset>
          <legend className="field-label">Category</legend>
          <input type="hidden" name="categoryId" value={categoryId} />
          <div className="flex flex-wrap gap-2">
            {visibleCategories.map((c) => {
              const selected = categoryId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setCategoryId(selected ? "" : c.id)}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                    selected ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface hover:border-muted"
                  }`}
                >
                  <span aria-hidden="true" className="size-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                  {c.name}
                </button>
              );
            })}
          </div>
          <FieldError state={state} name="categoryId" />
        </fieldset>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {!transfer ? (
          <div>
            <label htmlFor="accountId" className="field-label">
              {type === "expense" ? "Paid from" : "Received into"}
            </label>
            <select id="accountId" name="accountId" className="input" value={accountId} onChange={(e) => changeAccount(e.target.value)} required>
              {accounts
                .filter((a) => a.type !== "loan")
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {accountLabel(a, base)}
                  </option>
                ))}
            </select>
            <FieldError state={state} name="accountId" />
          </div>
        ) : null}
        <div>
          <label htmlFor="occurredOn" className="field-label">
            Date
          </label>
          <input
            id="occurredOn"
            name="occurredOn"
            type="date"
            className="input"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              resetConversions();
            }}
            required
          />
          <FieldError state={state} name="occurredOn" />
        </div>
      </div>

      {onCard && account ? (
        <div>
          <SetAsideField
            name="setAside"
            options={setAside}
            cardId={account.id}
            cardName={account.name}
            value={asideValue}
            onChange={setAsideChoice}
            preselected={asideChoice === null}
          />
          <FieldError state={state} name="setAside" />
        </div>
      ) : null}

      {!transfer && trips.length ? (
        <div>
          <label htmlFor="tripId" className="field-label">
            Trip
          </label>
          <select id="tripId" name="tripId" className="input" value={tripId} onChange={(e) => changeTrip(e.target.value)}>
            <option value="">Not part of a trip</option>
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <FieldError state={state} name="tripId" />
        </div>
      ) : null}

      {!transfer && members.length > 1 ? (
        <div>
          <label htmlFor="paidBy" className="field-label">
            {type === "expense" ? "Paid by" : "Received by"}
          </label>
          <select id="paidBy" name="paidBy" className="input" defaultValue={valueOf(state, "paidBy", initial.paidBy)}>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <FieldError state={state} name="paidBy" />
        </div>
      ) : null}

      {!transfer ? (
        <div>
          <label htmlFor="merchant" className="field-label">
            {type === "expense" ? "Shop or payee" : "From"}
          </label>
          <input
            id="merchant"
            name="merchant"
            className="input"
            defaultValue={valueOf(state, "merchant", initial.merchant)}
            placeholder={type === "expense" ? "e.g. Kedai Runcit Seri Murni" : "e.g. Employer"}
            maxLength={120}
          />
          <FieldError state={state} name="merchant" />
        </div>
      ) : null}

      <div>
        <label htmlFor="note" className="field-label">
          Note
        </label>
        <textarea id="note" name="note" rows={2} className="input" defaultValue={valueOf(state, "note", initial.note)} maxLength={500} />
        <FieldError state={state} name="note" />
      </div>

      {transfer || members.length < 2 ? null : account?.shared ? (
        <p className="rounded-xl bg-info-soft px-3.5 py-2.5 text-sm text-info">
          {account.name} is shared, so your household can see this entry.
        </p>
      ) : (
        <label className="flex items-start gap-3 rounded-xl border border-line bg-surface px-3.5 py-3">
          <input
            type="checkbox"
            name="share"
            defaultChecked={state?.values ? state.values.share === "on" : initial.shared}
            className="mt-0.5 size-4 accent-[var(--accent)]"
          />
          <span className="text-sm">
            <span className="block font-semibold">Share this entry with the household</span>
            <span className="text-muted">
              {account?.name ?? "This account"} is private. Leave unticked to keep this entry to yourself.
            </span>
          </span>
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingText="Saving…" name="intent" value="save">
          {mode === "create" ? "Save" : "Save changes"}
        </SubmitButton>
        {mode === "create" && !initial.returnTo ? (
          <SubmitButton className="btn-ghost" name="intent" value="another">
            Save and add another
          </SubmitButton>
        ) : null}
      </div>
    </form>
  );
}
