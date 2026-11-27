"use client";

import { useActionState } from "react";
import { FieldError, FormError, SubmitButton, valueOf, type FormState } from "@/components/form-bits";
import { currencySymbol } from "@/lib/money";

export function BudgetForm({
  action,
  categories,
  currency,
  initial,
  canChangeSharing,
  hasFamily,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  categories: { id: string; name: string }[];
  currency: string;
  initial: { id?: string; categoryId: string; amount: string; shared: boolean; rollover: boolean };
  canChangeSharing: boolean;
  hasFamily: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const checked = (name: string, fallback: boolean) => (state?.values ? state.values[name] === "on" : fallback);
  return (
    <form action={formAction} className="card flex flex-col gap-4 p-5">
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <FormError state={state} />
      <div>
        <label htmlFor="categoryId" className="field-label">
          Category
        </label>
        <select
          id="categoryId"
          name="categoryId"
          className="input"
          defaultValue={valueOf(state, "categoryId", initial.categoryId)}
          required
        >
          <option value="" disabled>
            Choose a category
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <FieldError state={state} name="categoryId" />
      </div>
      <div>
        <label htmlFor="amount" className="field-label">
          Monthly limit ({currencySymbol(currency)})
        </label>
        <input
          id="amount"
          name="amount"
          inputMode="decimal"
          className="input tabular"
          placeholder="0.00"
          defaultValue={valueOf(state, "amount", initial.amount)}
          required
        />
        <p className="mt-1.5 text-sm text-muted">Resets on the 1st of every month.</p>
        <FieldError state={state} name="amount" />
      </div>

      <label className="flex items-start gap-3 rounded-xl border border-line px-3.5 py-3">
        <input type="checkbox" name="rollover" defaultChecked={checked("rollover", initial.rollover)} className="mt-0.5 size-4 accent-[var(--accent)]" />
        <span className="text-sm">
          <span className="block font-semibold">Roll over to next month</span>
          <span className="text-muted">
            Money left at the end of a month is added to the next one. Overspending is taken off it.
          </span>
        </span>
      </label>

      {hasFamily ? (
        <label className={`flex items-start gap-3 rounded-xl border border-line px-3.5 py-3 ${canChangeSharing ? "" : "opacity-60"}`}>
          <input
            type="checkbox"
            name="share"
            defaultChecked={checked("share", initial.shared)}
            disabled={!canChangeSharing}
            className="mt-0.5 size-4 accent-[var(--accent)]"
          />
          <span className="text-sm">
            <span className="block font-semibold">Share with household</span>
            <span className="text-muted">
              Everyone's spending in this category counts towards it, and everyone can see the totals per person. The
              entries themselves stay private unless they're shared. Leave unticked for a budget that only counts your own
              spending.
            </span>
          </span>
        </label>
      ) : null}

      <SubmitButton pendingText="Saving…">{initial.id ? "Save changes" : "Add budget"}</SubmitButton>
    </form>
  );
}
