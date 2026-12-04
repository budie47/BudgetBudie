"use client";

import { useActionState } from "react";
import { CopyField } from "@/components/copy-field";
import { FieldError, FormError, FormOk, SubmitButton } from "@/components/form-bits";
import { createAccessToken } from "./actions";

/** Creates a token, then shows it once with the command that connects Claude Code. */
export function TokenForm({ endpoint }: { endpoint: string }) {
  const [state, action] = useActionState(createAccessToken, undefined);
  const token = state?.data?.token;
  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="token-name" className="field-label">
            Name
          </label>
          <input id="token-name" name="name" className="input" placeholder="e.g. Claude Code on my PC" maxLength={60} />
          <FieldError state={state} name="name" />
        </div>
        <SubmitButton className="btn-primary" pendingText="Creating…">
          Create token
        </SubmitButton>
      </form>
      <FormError state={state} />
      {token ? (
        <div className="flex flex-col gap-3 rounded-xl border border-accent bg-accent-soft p-4">
          <FormOk state={state} />
          <CopyField value={token} label="Access token" />
          <p className="text-sm font-semibold">To connect Claude Code, run this on your computer:</p>
          <CopyField
            value={`claude mcp add --transport http --scope user budgetbudie ${endpoint} --header "Authorization: Bearer ${token}"`}
            label="Claude Code command"
          />
          <p className="text-sm text-muted">Treat it like a password: anyone with it can read what you can see in BudgetBudie.</p>
        </div>
      ) : null}
    </div>
  );
}
