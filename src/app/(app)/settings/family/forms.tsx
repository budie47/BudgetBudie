"use client";

import { Check, Copy } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { FormError, FormOk, SubmitButton } from "@/components/form-bits";
import { createInvite, resetMemberPassword } from "./actions";

function CopyField({ value, label }: { value: string; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access needs HTTPS on most phones; fall back to selecting the text.
      ref.current?.select();
    }
  }
  return (
    <div className="flex gap-2">
      <label className="sr-only" htmlFor={`copy-${label}`}>
        {label}
      </label>
      <input
        ref={ref}
        id={`copy-${label}`}
        readOnly
        value={value}
        onFocus={(e) => e.currentTarget.select()}
        className="input min-w-0 flex-1 font-mono text-sm"
      />
      <button type="button" onClick={copy} className="btn-ghost shrink-0">
        {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

export function InviteForm() {
  const [state, action] = useActionState(createInvite, undefined);
  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-col gap-3">
        <FormError state={state} />
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <div>
            <label htmlFor="invite-name" className="field-label">
              Their name (optional)
            </label>
            <input id="invite-name" name="name" className="input" placeholder="e.g. Aina" maxLength={80} />
          </div>
          <div>
            <label htmlFor="invite-role" className="field-label">
              Role
            </label>
            <select id="invite-role" name="role" className="input" defaultValue="member">
              <option value="member">Adult member</option>
              <option value="viewer">Viewer (read-only)</option>
            </select>
          </div>
        </div>
        <SubmitButton className="btn-primary self-start" pendingText="Creating…">
          Create invite link
        </SubmitButton>
      </form>
      {state?.data?.link ? (
        <div className="flex flex-col gap-2 rounded-xl border border-accent bg-accent-soft p-4">
          <FormOk state={state} />
          <CopyField value={state.data.link} label="Invite link" />
          <p className="text-sm text-muted">
            Send it over WhatsApp or show it as text. They open it on their phone while on your home network (or over
            Tailscale), then choose their own email and password.
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function ResetPasswordForm({ id, name }: { id: string; name: string }) {
  const [state, action] = useActionState(resetMemberPassword, undefined);
  const [confirming, setConfirming] = useState(false);
  if (state?.data?.password) {
    return (
      <div className="flex flex-col gap-2 rounded-xl bg-warn-soft p-3">
        <p className="text-sm text-warn">{state.ok}</p>
        <CopyField value={state.data.password} label={`Temporary password for ${name}`} />
      </div>
    );
  }
  return confirming ? (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <FormError state={state} />
      <span className="text-sm">Sign {name} out and set a temporary password?</span>
      <SubmitButton className="btn-danger px-3 py-2" pendingText="Resetting…">
        Reset
      </SubmitButton>
      <button type="button" className="btn-ghost px-3 py-2" onClick={() => setConfirming(false)}>
        Cancel
      </button>
    </form>
  ) : (
    <button type="button" className="btn-ghost px-3 py-2" onClick={() => setConfirming(true)}>
      Reset password
    </button>
  );
}
