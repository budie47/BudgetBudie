"use client";

import { useActionState, useState } from "react";
import { FieldError, FormError, SubmitButton, valueOf, type FormState } from "./form-bits";
import { currencySymbol } from "@/lib/money";

type Option = { id: string; name: string };
type CategoryOption = Option & { kind: "expense" | "income"; color: string };
type AccountOption = Option & { currency: string; shared: boolean };

export type TransactionFormValues = {
  id?: string;
  type: "expense" | "income";
  amount: string;
  occurredOn: string;
  accountId: string;
  categoryId: string;
  merchant: string;
  note: string;
  paidBy: string;
  shared: boolean;
};

export function TransactionForm({
  action,
  initial,
  accounts,
  categories,
  members,
  mode,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  initial: TransactionFormValues;
  accounts: AccountOption[];
  categories: CategoryOption[];
  members: Option[];
  mode: "create" | "edit";
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [type, setType] = useState(initial.type);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [accountId, setAccountId] = useState(initial.accountId);
  const visibleCategories = categories.filter((c) => c.kind === type);
  const selectedAccount = accounts.find((a) => a.id === accountId);
  const currency = selectedAccount?.currency ?? "MYR";

  function switchType(next: "expense" | "income") {
    setType(next);
    if (!categories.some((c) => c.id === categoryId && c.kind === next)) setCategoryId("");
  }

  return (
    <form action={formAction} className="flex flex-col gap-5">
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <input type="hidden" name="type" value={type} />
      <FormError state={state} />

      <div role="radiogroup" aria-label="Type" className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
        {(["expense", "income"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={type === t}
            onClick={() => switchType(t)}
            className={`rounded-lg py-2 text-sm font-bold transition ${
              type === t ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            {t === "expense" ? "Expense" : "Income"}
          </button>
        ))}
      </div>

      <div className="card flex flex-col items-center gap-1 px-4 py-5">
        <label htmlFor="amount" className="text-sm text-muted">
          Amount
        </label>
        <div className="flex items-baseline gap-2">
          <span className="font-display text-2xl font-bold text-muted">{currencySymbol(currency)}</span>
          <input
            id="amount"
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            defaultValue={valueOf(state, "amount", initial.amount)}
            placeholder="0.00"
            autoFocus={mode === "create"}
            required
            className={`tabular w-48 bg-transparent text-center font-display text-4xl font-extrabold tracking-tight outline-none placeholder:text-muted/50 ${
              type === "income" ? "text-accent" : ""
            }`}
          />
        </div>
        <FieldError state={state} name="amount" />
      </div>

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

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="accountId" className="field-label">
            {type === "expense" ? "Paid from" : "Received into"}
          </label>
          <select
            id="accountId"
            name="accountId"
            className="input"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            required
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <FieldError state={state} name="accountId" />
        </div>
        <div>
          <label htmlFor="occurredOn" className="field-label">
            Date
          </label>
          <input id="occurredOn" name="occurredOn" type="date" className="input" defaultValue={valueOf(state, "occurredOn", initial.occurredOn)} required />
          <FieldError state={state} name="occurredOn" />
        </div>
      </div>

      {members.length > 1 ? (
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

      <div>
        <label htmlFor="note" className="field-label">
          Note
        </label>
        <textarea id="note" name="note" rows={2} className="input" defaultValue={valueOf(state, "note", initial.note)} maxLength={500} />
        <FieldError state={state} name="note" />
      </div>

      {members.length < 2 ? null : selectedAccount?.shared ? (
        <p className="rounded-xl bg-info-soft px-3.5 py-2.5 text-sm text-info">
          {selectedAccount.name} is shared, so your household can see this entry.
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
              {selectedAccount?.name ?? "This account"} is private. Leave unticked to keep this entry to yourself.
            </span>
          </span>
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingText="Saving…" name="intent" value="save">
          {mode === "create" ? "Save" : "Save changes"}
        </SubmitButton>
        {mode === "create" ? (
          <SubmitButton className="btn-ghost" name="intent" value="another">
            Save and add another
          </SubmitButton>
        ) : null}
      </div>
    </form>
  );
}
