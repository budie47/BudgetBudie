"use client";

import { useActionState } from "react";
import { FormError, FormOk, SubmitButton, valueOf } from "@/components/form-bits";
import { correctBalance } from "./actions";

/** Sets the balance to match a statement without adding an entry. */
export function BalanceForm({ id, current, label, hint }: { id: string; current: string; label: string; hint: string }) {
  const [state, action] = useActionState(correctBalance, undefined);
  return (
    <form action={action} className="card flex flex-col gap-3 p-5">
      <input type="hidden" name="id" value={id} />
      <h2 className="font-sans text-base font-bold">Update the balance</h2>
      <FormError state={state} />
      <FormOk state={state} />
      <div>
        <label htmlFor="balance" className="field-label">
          {label}
        </label>
        <input id="balance" name="balance" inputMode="decimal" className="input tabular max-w-56" defaultValue={valueOf(state, "balance", current)} />
        <p className="mt-1.5 text-sm text-muted">{hint}</p>
      </div>
      <SubmitButton className="btn-ghost self-start" pendingText="Saving…">
        Update balance
      </SubmitButton>
    </form>
  );
}
