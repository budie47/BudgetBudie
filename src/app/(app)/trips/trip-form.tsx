"use client";

import { useActionState } from "react";
import { FieldError, FormError, SubmitButton, valueOf, type FormState } from "@/components/form-bits";
import { CURRENCY_NAMES } from "@/lib/defaults";
import { currencySymbol } from "@/lib/money";

export type TripFormValues = {
  id?: string;
  name: string;
  startDate: string;
  endDate: string;
  currency: string;
  budget: string;
  shared: boolean;
};

export function TripForm({
  action,
  initial,
  currencies,
  baseCurrency,
  hasFamily,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  initial: TripFormValues;
  currencies: string[];
  baseCurrency: string;
  hasFamily: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className="card flex flex-col gap-4 p-5">
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <FormError state={state} />
      <div>
        <label htmlFor="name" className="field-label">
          Trip
        </label>
        <input
          id="name"
          name="name"
          className="input"
          defaultValue={valueOf(state, "name", initial.name)}
          placeholder="e.g. Bangkok, Dec 2026"
          maxLength={60}
          required
        />
        <FieldError state={state} name="name" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="startDate" className="field-label">
            From
          </label>
          <input id="startDate" name="startDate" type="date" className="input" defaultValue={valueOf(state, "startDate", initial.startDate)} required />
          <FieldError state={state} name="startDate" />
        </div>
        <div>
          <label htmlFor="endDate" className="field-label">
            To
          </label>
          <input id="endDate" name="endDate" type="date" className="input" defaultValue={valueOf(state, "endDate", initial.endDate)} required />
          <FieldError state={state} name="endDate" />
        </div>
      </div>
      <div>
        <label htmlFor="currency" className="field-label">
          Local currency
        </label>
        <select id="currency" name="currency" className="input" defaultValue={valueOf(state, "currency", initial.currency)}>
          {currencies.map((c) => (
            <option key={c} value={c}>
              {c} · {CURRENCY_NAMES[c] ?? c}
            </option>
          ))}
        </select>
        <p className="mt-1.5 text-sm text-muted">
          During the trip, new expenses and receipts start in this currency and are tagged with the trip.
        </p>
        <FieldError state={state} name="currency" />
      </div>
      <div>
        <label htmlFor="budget" className="field-label">
          Trip budget ({currencySymbol(baseCurrency)}) <span className="font-normal text-muted">(optional)</span>
        </label>
        <input
          id="budget"
          name="budget"
          inputMode="decimal"
          className="input tabular max-w-56"
          defaultValue={valueOf(state, "budget", initial.budget)}
          placeholder="0.00"
        />
        <FieldError state={state} name="budget" />
      </div>
      {hasFamily ? (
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
              Family members can tag their spending with this trip and see its totals. Their entries stay private unless they
              share them.
            </span>
          </span>
        </label>
      ) : null}
      <SubmitButton pendingText="Saving…">{initial.id ? "Save changes" : "Add trip"}</SubmitButton>
    </form>
  );
}
