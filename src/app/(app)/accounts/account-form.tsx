"use client";

import { useActionState, useState } from "react";
import { FieldError, FormError, SubmitButton, valueOf, type FormState } from "@/components/form-bits";
import { ACCOUNT_TYPES } from "@/lib/defaults";

export function AccountForm({
  action,
  initial,
  currencyLabel,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  initial: { id?: string; name: string; type: string; openingBalance: string; shared: boolean };
  currencyLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [type, setType] = useState(initial.type);
  const hint = ACCOUNT_TYPES.find((t) => t.value === type)?.hint;
  return (
    <form action={formAction} className="card flex flex-col gap-4 p-5">
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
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
          placeholder="e.g. Maybank savings, Touch 'n Go"
          maxLength={60}
          required
        />
        <FieldError state={state} name="name" />
      </div>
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
        <label htmlFor="openingBalance" className="field-label">
          Balance before you started tracking ({currencyLabel})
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
          {type === "credit_card"
            ? "Enter what you currently owe as a negative number, e.g. -1245.00."
            : "What's in the account today, before any entries you add here."}
        </p>
        <FieldError state={state} name="openingBalance" />
      </div>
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
            Family members can see this account, its balance and every entry in it, and add entries to it. Leave
            unticked to keep it to yourself.
          </span>
        </span>
      </label>
      <SubmitButton pendingText="Saving…">{initial.id ? "Save changes" : "Add account"}</SubmitButton>
    </form>
  );
}
