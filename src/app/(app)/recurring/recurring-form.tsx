"use client";

import { useActionState, useState } from "react";
import { FieldError, FormError, SubmitButton, valueOf, type FormState } from "@/components/form-bits";
import { currencySymbol } from "@/lib/money";

type EntryType = "expense" | "income" | "transfer";
type AccountOption = { id: string; name: string; currency: string; type: string };
type PotOption = { id: string; name: string; accountId: string };
type CategoryOption = { id: string; name: string; kind: "expense" | "income" };

export type RecurringFormValues = {
  id?: string;
  name: string;
  type: EntryType;
  amount: string;
  currency: string;
  accountId: string;
  toAccountId: string;
  goalId: string;
  categoryId: string;
  merchant: string;
  frequency: "weekly" | "monthly" | "yearly";
  every: string;
  nextDate: string;
  endDate: string;
  autoAdd: boolean;
  shared: boolean;
};

const UNIT = { weekly: ["week", "weeks"], monthly: ["month", "months"], yearly: ["year", "years"] } as const;

export function RecurringForm({
  action,
  initial,
  accounts,
  categories,
  goals,
  currencies,
  baseCurrency,
  hasFamily,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  initial: RecurringFormValues;
  accounts: AccountOption[];
  categories: CategoryOption[];
  goals: PotOption[];
  currencies: string[];
  baseCurrency: string;
  hasFamily: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [type, setType] = useState<EntryType>(initial.type);
  const [accountId, setAccountId] = useState(initial.accountId);
  const [toAccountId, setToAccountId] = useState(initial.toAccountId || accounts.find((a) => a.id !== initial.accountId)?.id || "");
  const [goalId, setGoalId] = useState(initial.goalId);
  const [currency, setCurrency] = useState(initial.currency);
  const [frequency, setFrequency] = useState(initial.frequency);
  const [every, setEvery] = useState(initial.every);
  const account = accounts.find((a) => a.id === accountId);
  const pots = goals.filter((g) => g.accountId === toAccountId || g.accountId === accountId);
  function changeAccount(id: string) {
    setAccountId(id);
    if (id === toAccountId) setToAccountId(accounts.find((a) => a.id !== id)?.id ?? "");
  }
  const foreignAccount = account && account.currency !== baseCurrency;
  const cur = type === "transfer" || foreignAccount ? (account?.currency ?? baseCurrency) : currency;
  const checked = (name: string, fallback: boolean) => (state?.values ? state.values[name] === "on" : fallback);
  const n = Number(every) || 1;

  return (
    <form action={formAction} className="card flex flex-col gap-4 p-5">
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <input type="hidden" name="type" value={type} />
      <FormError state={state} />

      <div role="radiogroup" aria-label="Type" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
        {(
          [
            ["expense", "Bill"],
            ["income", "Income"],
            ["transfer", "Transfer"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={type === value}
            onClick={() => setType(value)}
            className={`rounded-lg py-2 text-sm font-bold transition ${type === value ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div>
        <label htmlFor="name" className="field-label">
          Name
        </label>
        <input
          id="name"
          name="name"
          className="input"
          defaultValue={valueOf(state, "name", initial.name)}
          placeholder={type === "income" ? "e.g. Salary" : type === "transfer" ? "e.g. Car loan instalment, monthly savings" : "e.g. TNB electricity, Netflix, Unifi"}
          maxLength={60}
          required
        />
        <FieldError state={state} name="name" />
      </div>

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <label htmlFor="amount" className="field-label">
            {type === "expense" ? "Usual amount" : "Amount"} ({currencySymbol(cur)})
          </label>
          <input
            id="amount"
            name="amount"
            inputMode="decimal"
            className="input tabular"
            defaultValue={valueOf(state, "amount", initial.amount)}
            placeholder="0.00"
            required
          />
          <FieldError state={state} name="amount" />
        </div>
        {type !== "transfer" && !foreignAccount ? (
          <div>
            <label htmlFor="currency" className="field-label">
              Currency
            </label>
            <select id="currency" name="currency" className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <FieldError state={state} name="currency" />
          </div>
        ) : (
          <input type="hidden" name="currency" value={cur} />
        )}
      </div>
      {type !== "transfer" && cur !== baseCurrency ? (
        <p className="-mt-2 text-sm text-muted">Each time it&apos;s added, the amount is converted at that day&apos;s rate.</p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="accountId" className="field-label">
            {type === "income" ? "Paid into" : type === "transfer" ? "From" : "Paid from"}
          </label>
          <select id="accountId" name="accountId" className="input" value={accountId} onChange={(e) => changeAccount(e.target.value)}>
            {accounts
              .filter((a) => type === "transfer" || a.type !== "loan")
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.currency === baseCurrency ? a.name : `${a.name} (${a.currency})`}
                </option>
              ))}
          </select>
          <FieldError state={state} name="accountId" />
        </div>
        {type === "transfer" ? (
          <div>
            <label htmlFor="toAccountId" className="field-label">
              To
            </label>
            <select id="toAccountId" name="toAccountId" className="input" value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
              {accounts
                .filter((a) => a.id !== accountId)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.currency === baseCurrency ? a.name : `${a.name} (${a.currency})`}
                  </option>
                ))}
            </select>
            <FieldError state={state} name="toAccountId" />
          </div>
        ) : (
          <div>
            <label htmlFor="categoryId" className="field-label">
              Category
            </label>
            <select id="categoryId" name="categoryId" className="input" defaultValue={valueOf(state, "categoryId", initial.categoryId)} key={type}>
              <option value="">No category</option>
              {categories
                .filter((c) => c.kind === type)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            <FieldError state={state} name="categoryId" />
          </div>
        )}
      </div>

      {type === "transfer" && pots.length ? (
        <div>
          <label htmlFor="goalId" className="field-label">
            Pot
          </label>
          <select id="goalId" name="goalId" className="input" value={pots.some((g) => g.id === goalId) ? goalId : ""} onChange={(e) => setGoalId(e.target.value)}>
            <option value="">No pot</option>
            {pots.map((g) => (
              <option key={g.id} value={g.id}>
                {g.accountId === toAccountId ? `Add to ${g.name}` : `Take from ${g.name}`}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-sm text-muted">Every entry this adds is counted in the pot.</p>
          <FieldError state={state} name="goalId" />
        </div>
      ) : null}

      {type !== "transfer" ? (
        <div>
          <label htmlFor="merchant" className="field-label">
            {type === "income" ? "From" : "Paid to"} <span className="font-normal text-muted">(optional)</span>
          </label>
          <input id="merchant" name="merchant" className="input" defaultValue={valueOf(state, "merchant", initial.merchant)} maxLength={120} />
          <FieldError state={state} name="merchant" />
        </div>
      ) : null}

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="sr-only">How often</legend>
        <div>
          <label htmlFor="every" className="field-label">
            Repeats every
          </label>
          <div className="flex gap-2">
            <input
              id="every"
              name="every"
              inputMode="numeric"
              className="input tabular w-20"
              value={every}
              onChange={(e) => setEvery(e.target.value)}
              aria-label="Every how many"
            />
            <select
              name="frequency"
              className="input"
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as typeof frequency)}
              aria-label="Weeks, months or years"
            >
              {(["weekly", "monthly", "yearly"] as const).map((f) => (
                <option key={f} value={f}>
                  {UNIT[f][n === 1 ? 0 : 1]}
                </option>
              ))}
            </select>
          </div>
          <FieldError state={state} name="every" />
          <FieldError state={state} name="frequency" />
        </div>
        <div>
          <label htmlFor="nextDate" className="field-label">
            Next due
          </label>
          <input id="nextDate" name="nextDate" type="date" className="input" defaultValue={valueOf(state, "nextDate", initial.nextDate)} required />
          <FieldError state={state} name="nextDate" />
        </div>
      </fieldset>
      <div>
        <label htmlFor="endDate" className="field-label">
          Ends <span className="font-normal text-muted">(optional)</span>
        </label>
        <input id="endDate" name="endDate" type="date" className="input max-w-56" defaultValue={valueOf(state, "endDate", initial.endDate)} />
        <p className="mt-1.5 text-sm text-muted">For example, the last instalment of a loan.</p>
        <FieldError state={state} name="endDate" />
      </div>

      <label className="flex items-start gap-3 rounded-xl border border-line bg-surface-2/50 px-3.5 py-3">
        <input type="checkbox" name="autoAdd" defaultChecked={checked("autoAdd", initial.autoAdd)} className="mt-0.5 size-4 accent-[var(--accent)]" />
        <span className="text-sm">
          <span className="block font-semibold">Add it automatically</span>
          <span className="text-muted">
            Good for fixed amounts like subscriptions, salary and instalments. Leave unticked for bills that change, like
            electricity: Home reminds you when it&apos;s due and you mark it paid.
          </span>
        </span>
      </label>
      {hasFamily ? (
        <label className="flex items-start gap-3 rounded-xl border border-line bg-surface-2/50 px-3.5 py-3">
          <input type="checkbox" name="share" defaultChecked={checked("share", initial.shared)} className="mt-0.5 size-4 accent-[var(--accent)]" />
          <span className="text-sm">
            <span className="block font-semibold">Share with household</span>
            <span className="text-muted">Family members see this bill and the entries it adds. Leave unticked to keep it to yourself.</span>
          </span>
        </label>
      ) : null}
      <SubmitButton pendingText="Saving…">{initial.id ? "Save changes" : "Add"}</SubmitButton>
    </form>
  );
}
