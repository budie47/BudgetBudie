"use client";

import { useActionState } from "react";
import { FormError, SubmitButton, valueOf } from "@/components/form-bits";
import { login } from "./actions";

export function LoginForm() {
  const [state, action] = useActionState(login, undefined);
  return (
    <form action={action} className="card flex flex-col gap-4 p-5">
      <h1 className="text-xl font-bold">Sign in</h1>
      <FormError state={state} />
      <div>
        <label htmlFor="email" className="field-label">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          className="input"
          autoComplete="username"
          defaultValue={valueOf(state, "email")}
          required
          autoFocus
        />
      </div>
      <div>
        <label htmlFor="password" className="field-label">
          Password
        </label>
        <input id="password" name="password" type="password" className="input" autoComplete="current-password" required />
      </div>
      <SubmitButton pendingText="Signing in…">Sign in</SubmitButton>
      <p className="text-center text-sm text-muted">Forgot your password? Whoever runs the server can reset it. See the README.</p>
    </form>
  );
}
