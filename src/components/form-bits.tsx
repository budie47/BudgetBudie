"use client";

import { useFormStatus } from "react-dom";

export type FormState =
  | {
      error?: string;
      fieldErrors?: Record<string, string>;
      ok?: string;
      values?: Record<string, string>;
      /** Extra results to show once, such as a new invite link. */
      data?: Record<string, string>;
    }
  | undefined;

/** What to show in a field: what was just submitted if the form came back with errors, else the initial value. */
export function valueOf(state: FormState, name: string, fallback = ""): string {
  return state?.values?.[name] ?? fallback;
}

export function SubmitButton({
  children,
  pendingText,
  className = "btn-primary",
  name,
  value,
}: {
  children: React.ReactNode;
  pendingText?: string;
  className?: string;
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} name={name} value={value}>
      {pending && pendingText ? pendingText : children}
    </button>
  );
}

export function FormError({ state }: { state: FormState }) {
  if (!state?.error) return null;
  return (
    <p role="alert" className="rounded-xl bg-bad-soft px-3.5 py-2.5 text-sm font-medium text-bad">
      {state.error}
    </p>
  );
}

export function FormOk({ state }: { state: FormState }) {
  if (!state?.ok) return null;
  return (
    <p role="status" className="rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent">
      {state.ok}
    </p>
  );
}

export function FieldError({ state, name }: { state: FormState; name: string }) {
  const msg = state?.fieldErrors?.[name];
  if (!msg) return null;
  return <p className="mt-1.5 text-sm font-medium text-bad">{msg}</p>;
}
