"use client";

import { useActionState, useState } from "react";
import { FieldError, FormError, SubmitButton, valueOf, type FormState } from "@/components/form-bits";
import { ACCOUNT_TYPES, CURRENCY_NAMES, DEBT_KINDS, isDebtType } from "@/lib/defaults";
import { currencySymbol } from "@/lib/money";

export type AccountFormValues = {
  id?: string;
  name: string;
  type: string;
  currency: string;
  /** For debts, what's owed as a positive amount; otherwise the opening balance. */
  openingBalance: string;
  shared: boolean;
  debtKind: string;
  originalAmount: string;
  interestRate: string;
  monthlyPayment: string;
  dueDay: string;
  returnTo?: string;
};

export function AccountForm({
  action,
  initial,
  currencies,
  canChangeCurrency,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  initial: AccountFormValues;
  currencies: string[];
  /** Off once the account has entries, since they're recorded in its currency. */
  canChangeCurrency: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [type, setType] = useState(valueOf(state, "type", initial.type));
  const [currency, setCurrency] = useState(valueOf(state, "currency", initial.currency));
  const hint = ACCOUNT_TYPES.find((t) => t.value === type)?.hint;
  const debt = isDebtType(type);
  const sym = currencySymbol(currency);
  return (
    <form action={formAction} className="card flex flex-col gap-4 p-5">
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      {initial.returnTo ? <input type="hidden" name="returnTo" value={initial.returnTo} /> : null}
      <FormError state={state} />
      <div>
        <label htmlFor="name" className="field-label">
          Name
        </label>
        <input
          id="name"
          name="name"
          className="input"
          defaultValue={valueOf(state, "name", initial.name)}
          placeholder={type === "loan" ? "e.g. Myvi loan, PTPTN" : "e.g. Maybank savings, Touch 'n Go"}
          maxLength={60}
          required
        />
        <FieldError state={state} name="name" />
      </div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <label htmlFor="type" className="field-label">
            Type
          </label>
          <select id="type" name="type" className="input" value={type} onChange={(e) => setType(e.target.value)}>
            {ACCOUNT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          {hint ? <p className="mt-1.5 text-sm text-muted">{hint}</p> : null}
          <FieldError state={state} name="type" />
        </div>
        <div>
          <label htmlFor="currency" className="field-label">
            Currency
          </label>
          {canChangeCurrency ? (
            <select id="currency" name="currency" className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map((c) => (
                <option key={c} value={c}>
                  {c} · {CURRENCY_NAMES[c] ?? c}
                </option>
              ))}
            </select>
          ) : (
            <>
              <input type="hidden" name="currency" value={currency} />
              <p className="input bg-surface-2 text-muted">{currency}</p>
            </>
          )}
          <FieldError state={state} name="currency" />
        </div>
      </div>

      {type === "loan" ? (
        <div>
          <label htmlFor="debtKind" className="field-label">
            Kind of loan
          </label>
          <select id="debtKind" name="debtKind" className="input" defaultValue={valueOf(state, "debtKind", initial.debtKind || "hire_purchase")}>
            {DEBT_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <div>
        <label htmlFor="openingBalance" className="field-label">
          {debt ? `Amount owed when you started tracking (${sym})` : `Balance before you started tracking (${sym})`}
        </label>
        <input
          id="openingBalance"
          name="openingBalance"
          inputMode="decimal"
          className="input tabular"
          defaultValue={valueOf(state, "openingBalance", initial.openingBalance)}
          placeholder="0.00"
        />
        <p className="mt-1.5 text-sm text-muted">
          {type === "loan"
            ? "What's left to pay today, from your latest statement. Payments you record bring it down."
            : type === "credit_card"
              ? "Your card balance today. Spending on the card adds to it; payments bring it down."
              : "What's in the account today, before any entries you add here."}
        </p>
        <FieldError state={state} name="openingBalance" />
      </div>

      {debt ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {type === "loan" ? (
            <div>
              <label htmlFor="originalAmount" className="field-label">
                Original loan amount <span className="font-normal text-muted">(optional)</span>
              </label>
              <input
                id="originalAmount"
                name="originalAmount"
                inputMode="decimal"
                className="input tabular"
                defaultValue={valueOf(state, "originalAmount", initial.originalAmount)}
                placeholder="0.00"
              />
              <p className="mt-1.5 text-sm text-muted">Shows how much you&apos;ve paid off.</p>
              <FieldError state={state} name="originalAmount" />
            </div>
          ) : null}
          <div>
            <label htmlFor="monthlyPayment" className="field-label">
              {type === "loan" ? "Monthly instalment" : "Minimum monthly payment"} <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="monthlyPayment"
              name="monthlyPayment"
              inputMode="decimal"
              className="input tabular"
              defaultValue={valueOf(state, "monthlyPayment", initial.monthlyPayment)}
              placeholder="0.00"
            />
            <p className="mt-1.5 text-sm text-muted">A month counts as paid once you&apos;ve paid at least this much.</p>
            <FieldError state={state} name="monthlyPayment" />
          </div>
          <div>
            <label htmlFor="dueDay" className="field-label">
              Payment due on day <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="dueDay"
              name="dueDay"
              inputMode="numeric"
              className="input tabular"
              defaultValue={valueOf(state, "dueDay", initial.dueDay)}
              placeholder="e.g. 7"
            />
            <p className="mt-1.5 text-sm text-muted">Home reminds you a week before. 31 means the last day of the month.</p>
            <FieldError state={state} name="dueDay" />
          </div>
          {type === "loan" ? (
            <div>
              <label htmlFor="interestRate" className="field-label">
                Interest rate, % a year <span className="font-normal text-muted">(optional)</span>
              </label>
              <input
                id="interestRate"
                name="interestRate"
                inputMode="decimal"
                className="input tabular"
                defaultValue={valueOf(state, "interestRate", initial.interestRate)}
                placeholder="e.g. 4.2"
              />
              <p className="mt-1.5 text-sm text-muted">
                Leave empty for hire purchase and PTPTN, where the balance already includes the interest or charges.
              </p>
              <FieldError state={state} name="interestRate" />
            </div>
          ) : null}
        </div>
      ) : null}

      <label className="flex items-start gap-3 rounded-xl border border-line bg-surface-2/50 px-3.5 py-3">
        <input
          type="checkbox"
          name="share"
          defaultChecked={state?.values ? state.values.share === "on" : initial.shared}
          className="mt-0.5 size-4 accent-[var(--accent)]"
        />
        <span className="text-sm">
          <span className="block font-semibold">Share with household</span>
          <span className="text-muted">
            Family members can see this {debt ? "debt" : "account"}, its balance and every entry in it, and add entries to it.
            Leave unticked to keep it to yourself.
          </span>
        </span>
      </label>
      <SubmitButton pendingText="Saving…">{initial.id ? "Save changes" : debt ? "Add debt" : "Add account"}</SubmitButton>
    </form>
  );
}
