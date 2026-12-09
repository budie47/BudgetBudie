"use client";

import { useActionState } from "react";
import { FieldError, FormError, FormOk, SubmitButton } from "@/components/form-bits";
import { CATEGORY_COLORS } from "@/lib/defaults";
import { changePassword, createCategory, updateHousehold, updateProfile } from "./actions";

export function HouseholdForm({
  name,
  payday,
  emergencyMonths,
  canEdit,
}: {
  name: string;
  payday: number | null;
  emergencyMonths: number;
  canEdit: boolean;
}) {
  const [state, action] = useActionState(updateHousehold, undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <FormError state={state} />
      <FormOk state={state} />
      <div>
        <label htmlFor="household-name" className="field-label">
          Household name
        </label>
        <input id="household-name" name="name" className="input" defaultValue={name} disabled={!canEdit} required />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="payday" className="field-label">
            Payday
          </label>
          <select id="payday" name="payday" className="input" defaultValue={payday ? String(payday) : ""} disabled={!canEdit}>
            <option value="">From the repeating salary</option>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                {d === 31 ? "Last day of the month" : `${d}${d % 10 === 1 && d !== 11 ? "st" : d % 10 === 2 && d !== 12 ? "nd" : d % 10 === 3 && d !== 13 ? "rd" : "th"} of the month`}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-sm text-muted">When the main salary arrives. Used for &ldquo;bills due before payday&rdquo;.</p>
        </div>
        <div>
          <label htmlFor="emergency-months" className="field-label">
            Emergency fund size
          </label>
          <select id="emergency-months" name="emergencyMonths" className="input" defaultValue={String(emergencyMonths)} disabled={!canEdit}>
            {[3, 4, 5, 6, 9, 12].map((m) => (
              <option key={m} value={m}>
                {m} months of essentials
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-sm text-muted">3 months is common; 6 if there&apos;s one income or it&apos;s irregular.</p>
        </div>
      </div>
      {canEdit ? <SubmitButton className="btn-ghost self-start">Save</SubmitButton> : null}
    </form>
  );
}

export function ProfileForm({ name }: { name: string }) {
  const [state, action] = useActionState(updateProfile, undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <FormError state={state} />
      <FormOk state={state} />
      <div>
        <label htmlFor="profile-name" className="field-label">
          Your name
        </label>
        <input id="profile-name" name="name" className="input" defaultValue={name} required />
      </div>
      <SubmitButton className="btn-ghost self-start">Save</SubmitButton>
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState(changePassword, undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <FormError state={state} />
      <FormOk state={state} />
      <div>
        <label htmlFor="current" className="field-label">
          Current password
        </label>
        <input id="current" name="current" type="password" className="input" autoComplete="current-password" required />
        <FieldError state={state} name="current" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="next" className="field-label">
            New password
          </label>
          <input id="next" name="next" type="password" className="input" autoComplete="new-password" minLength={10} required />
          <FieldError state={state} name="next" />
        </div>
        <div>
          <label htmlFor="confirm" className="field-label">
            Confirm new password
          </label>
          <input id="confirm" name="confirm" type="password" className="input" autoComplete="new-password" required />
          <FieldError state={state} name="confirm" />
        </div>
      </div>
      <SubmitButton className="btn-ghost self-start" pendingText="Changing…">
        Change password
      </SubmitButton>
    </form>
  );
}

export function NewCategoryForm() {
  const [state, action] = useActionState(createCategory, undefined);
  return (
    <form action={action} className="card flex flex-col gap-3 p-4">
      <h2 className="font-sans text-sm font-bold">New category</h2>
      <FormError state={state} />
      <FormOk state={state} />
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <label className="sr-only" htmlFor="new-cat-name">
          Name
        </label>
        <input id="new-cat-name" name="name" className="input" placeholder="Category name" maxLength={40} required />
        <label className="sr-only" htmlFor="new-cat-kind">
          Type
        </label>
        <select id="new-cat-kind" name="kind" className="input" defaultValue="expense">
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </select>
        <label className="sr-only" htmlFor="new-cat-color">
          Colour
        </label>
        <select id="new-cat-color" name="color" className="input" defaultValue={CATEGORY_COLORS[5]}>
          {CATEGORY_COLORS.map((c) => (
            <option key={c} value={c} style={{ color: c }}>
              ● {c}
            </option>
          ))}
        </select>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="essential" className="size-4 accent-[var(--accent)]" />
        Essential spending (hard to cut, like groceries or utilities)
      </label>
      <SubmitButton className="btn-primary self-start">Add category</SubmitButton>
    </form>
  );
}
