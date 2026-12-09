"use client";

import { useActionState, useState } from "react";
import { FieldError, FormError, SubmitButton, valueOf, type FormState } from "@/components/form-bits";
import { CATEGORY_COLORS } from "@/lib/defaults";
import { currencySymbol } from "@/lib/money";

export type GoalFormValues = {
  id?: string;
  name: string;
  targetAmount: string;
  startingAmount: string;
  targetDate: string;
  accountId: string;
  color: string;
  shared: boolean;
  emergencyFund: boolean;
};

export function GoalForm({
  action,
  initial,
  accounts,
  hasFamily,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  initial: GoalFormValues;
  accounts: { id: string; name: string; currency: string }[];
  hasFamily: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [accountId, setAccountId] = useState(valueOf(state, "accountId", initial.accountId));
  const [color, setColor] = useState(initial.color);
  const cur = accounts.find((a) => a.id === accountId)?.currency ?? "MYR";
  return (
    <form action={formAction} className="card flex flex-col gap-4 p-5">
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <FormError state={state} />
      <div>
        <label htmlFor="name" className="field-label">
          Goal
        </label>
        <input
          id="name"
          name="name"
          className="input"
          defaultValue={valueOf(state, "name", initial.name)}
          placeholder="e.g. Emergency fund, Family holiday"
          maxLength={60}
          required
        />
        <FieldError state={state} name="name" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="targetAmount" className="field-label">
            Target ({currencySymbol(cur)})
          </label>
          <input
            id="targetAmount"
            name="targetAmount"
            inputMode="decimal"
            className="input tabular"
            defaultValue={valueOf(state, "targetAmount", initial.targetAmount)}
            placeholder="0.00"
            required
          />
          <FieldError state={state} name="targetAmount" />
        </div>
        <div>
          <label htmlFor="targetDate" className="field-label">
            Reach it by <span className="font-normal text-muted">(optional)</span>
          </label>
          <input id="targetDate" name="targetDate" type="date" className="input" defaultValue={valueOf(state, "targetDate", initial.targetDate)} />
          <FieldError state={state} name="targetDate" />
        </div>
      </div>
      <div>
        <label htmlFor="accountId" className="field-label">
          Where the money is kept
        </label>
        <select id="accountId" name="accountId" className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
          <option value="" disabled>
            Choose an account
          </option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <p className="mt-1.5 text-sm text-muted">
          Transfers into this account that you tag with the goal count towards it. One account can hold several goals.
        </p>
        <FieldError state={state} name="accountId" />
      </div>
      <div>
        <label htmlFor="startingAmount" className="field-label">
          Already saved ({currencySymbol(cur)})
        </label>
        <input
          id="startingAmount"
          name="startingAmount"
          inputMode="decimal"
          className="input tabular"
          defaultValue={valueOf(state, "startingAmount", initial.startingAmount)}
          placeholder="0.00"
        />
        <FieldError state={state} name="startingAmount" />
      </div>
      <fieldset>
        <legend className="field-label">Colour</legend>
        <input type="hidden" name="color" value={color} />
        <div className="flex flex-wrap gap-2">
          {CATEGORY_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className={`size-7 rounded-full border-2 ${color === c ? "border-ink" : "border-transparent"}`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </fieldset>
      <label className="flex items-start gap-3 rounded-xl border border-line bg-surface-2/50 px-3.5 py-3">
        <input
          type="checkbox"
          name="emergencyFund"
          defaultChecked={state?.values ? state.values.emergencyFund === "on" : initial.emergencyFund}
          className="mt-0.5 size-4 accent-[var(--accent)]"
        />
        <span className="text-sm">
          <span className="block font-semibold">This is my emergency fund</span>
          <span className="text-muted">
            Money kept for job loss, illness or urgent repairs. Your priorities check it first. You can mark one goal.
          </span>
        </span>
      </label>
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
              Family members see the goal&apos;s progress and can add money to it. Leave unticked to keep it to yourself.
            </span>
          </span>
        </label>
      ) : null}
      <SubmitButton pendingText="Saving…">{initial.id ? "Save changes" : "Add goal"}</SubmitButton>
    </form>
  );
}
