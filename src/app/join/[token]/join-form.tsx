"use client";

import { useActionState } from "react";
import { FieldError, FormError, SubmitButton, valueOf } from "@/components/form-bits";
import { acceptInvite } from "./actions";

export function JoinForm({ token, defaultName }: { token: string; defaultName: string }) {
  const [state, action] = useActionState(acceptInvite, undefined);
  return (
    <form action={action} className="card flex flex-col gap-4 p-5">
      <input type="hidden" name="token" value={token} />
      <FormError state={state} />
      <div>
        <label htmlFor="name" className="field-label">
          Your name
        </label>
        <input id="name" name="name" className="input" autoComplete="name" defaultValue={valueOf(state, "name", defaultName)} required />
        <FieldError state={state} name="name" />
      </div>
      <div>
        <label htmlFor="email" className="field-label">
          Email
        </label>
        <input id="email" name="email" type="email" className="input" autoComplete="email" defaultValue={valueOf(state, "email")} required />
        <p className="mt-1.5 text-sm text-muted">Used only to sign in. No emails are sent.</p>
        <FieldError state={state} name="email" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="password" className="field-label">
            Password
          </label>
          <input id="password" name="password" type="password" className="input" autoComplete="new-password" minLength={10} required />
          <FieldError state={state} name="password" />
        </div>
        <div>
          <label htmlFor="confirm" className="field-label">
            Confirm password
          </label>
          <input id="confirm" name="confirm" type="password" className="input" autoComplete="new-password" required />
          <FieldError state={state} name="confirm" />
        </div>
      </div>
      <p className="text-sm text-muted">At least 10 characters.</p>
      <SubmitButton pendingText="Joining…">Join household</SubmitButton>
    </form>
  );
}
