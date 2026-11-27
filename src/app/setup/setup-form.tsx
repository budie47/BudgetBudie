"use client";

import { useActionState } from "react";
import { FieldError, FormError, SubmitButton, valueOf } from "@/components/form-bits";
import { CURRENCIES, TIMEZONES } from "@/lib/defaults";
import { completeSetup } from "./actions";

export function SetupForm() {
  const [state, action] = useActionState(completeSetup, undefined);
  return (
    <form action={action} className="card flex flex-col gap-5 p-5 sm:p-6">
      <FormError state={state} />
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 font-display text-lg font-bold">Household</legend>
        <div>
          <label htmlFor="householdName" className="field-label">
            Household name
          </label>
          <input
            id="householdName"
            name="householdName"
            className="input"
            placeholder="Budie's family"
            defaultValue={valueOf(state, "householdName")}
            required
          />
          <FieldError state={state} name="householdName" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="currency" className="field-label">
              Main currency
            </label>
            <select id="currency" name="currency" className="input" defaultValue={valueOf(state, "currency", "MYR")}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c === "MYR" ? "MYR · Ringgit Malaysia" : c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="timezone" className="field-label">
              Time zone
            </label>
            <select
              id="timezone"
              name="timezone"
              className="input"
              defaultValue={valueOf(state, "timezone", "Asia/Kuala_Lumpur")}
            >
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz.replace("_", " ")}
                </option>
              ))}
            </select>
          </div>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-4 border-t border-line pt-5">
        <legend className="mb-3 font-display text-lg font-bold">Your owner account</legend>
        <div>
          <label htmlFor="name" className="field-label">
            Your name
          </label>
          <input id="name" name="name" className="input" autoComplete="name" defaultValue={valueOf(state, "name")} required />
          <FieldError state={state} name="name" />
        </div>
        <div>
          <label htmlFor="email" className="field-label">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            className="input"
            autoComplete="email"
            defaultValue={valueOf(state, "email")}
            required
          />
          <p className="mt-1.5 text-sm text-muted">Used only to sign in. No emails are sent.</p>
          <FieldError state={state} name="email" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="password" className="field-label">
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              className="input"
              autoComplete="new-password"
              minLength={10}
              required
            />
            <FieldError state={state} name="password" />
          </div>
          <div>
            <label htmlFor="confirm" className="field-label">
              Confirm password
            </label>
            <input
              id="confirm"
              name="confirm"
              type="password"
              className="input"
              autoComplete="new-password"
              required
            />
            <FieldError state={state} name="confirm" />
          </div>
        </div>
        <p className="text-sm text-muted">At least 10 characters.</p>
      </fieldset>

      <SubmitButton pendingText="Setting up…">Create household</SubmitButton>
    </form>
  );
}
