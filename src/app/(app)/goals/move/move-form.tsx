"use client";

import { ArrowDown } from "lucide-react";
import { useActionState, useState } from "react";
import { FieldError, FormError, SubmitButton, valueOf, type FormState } from "@/components/form-bits";
import { currencySymbol, formatMoney } from "@/lib/money";

type Pot = { id: string; name: string; accountId: string; saved: string; currency: string };

export function MoveForm({
  action,
  accounts,
  pots,
  initial,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  accounts: { id: string; name: string }[];
  pots: Pot[];
  initial: { accountId: string; fromId: string; toId: string; amount: string; occurredOn: string };
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [accountId, setAccountId] = useState(initial.accountId);
  const [fromId, setFromId] = useState(initial.fromId);
  const [toId, setToId] = useState(initial.toId);
  const [amount, setAmount] = useState(initial.amount);
  const mine = pots.filter((p) => p.accountId === accountId);
  const cur = mine[0]?.currency ?? "MYR";
  const accountName = accounts.find((a) => a.id === accountId)?.name ?? "";
  const choices = [...mine.map((p) => ({ id: p.id, label: `${p.name} · ${formatMoney(p.saved, p.currency)}` })), { id: "none", label: `${accountName}, not in a pot` }];

  function changeAccount(id: string) {
    const next = pots.filter((p) => p.accountId === id);
    setAccountId(id);
    setFromId(next[0]?.id ?? "none");
    setToId(next[1]?.id ?? "none");
  }

  function changeFrom(id: string) {
    setFromId(id);
    if (id === toId) setToId(choices.find((c) => c.id !== id)!.id);
  }

  return (
    <form action={formAction} className="card flex flex-col gap-4 p-5">
      <FormError state={state} />
      {accounts.length > 1 ? (
        <div>
          <label htmlFor="account" className="field-label">
            Pots in
          </label>
          <select id="account" className="input" value={accountId} onChange={(e) => changeAccount(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div>
        <label htmlFor="amount" className="field-label">
          Amount ({currencySymbol(cur)})
        </label>
        <input
          id="amount"
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          className="input tabular font-display text-xl font-bold"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0.00"
          required
        />
        <FieldError state={state} name="amount" />
      </div>
      <div className="flex flex-col gap-2">
        <div>
          <label htmlFor="fromId" className="field-label">
            From
          </label>
          <select id="fromId" name="fromId" className="input" value={fromId} onChange={(e) => changeFrom(e.target.value)}>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <FieldError state={state} name="fromId" />
        </div>
        <ArrowDown size={18} className="mx-auto text-muted" aria-hidden="true" />
        <div>
          <label htmlFor="toId" className="field-label">
            To
          </label>
          <select id="toId" name="toId" className="input" value={toId} onChange={(e) => setToId(e.target.value)}>
            {choices
              .filter((c) => c.id !== fromId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
          </select>
          <FieldError state={state} name="toId" />
        </div>
      </div>
      <div>
        <label htmlFor="occurredOn" className="field-label">
          Date
        </label>
        <input id="occurredOn" name="occurredOn" type="date" className="input" defaultValue={valueOf(state, "occurredOn", initial.occurredOn)} required />
        <FieldError state={state} name="occurredOn" />
      </div>
      <div>
        <label htmlFor="note" className="field-label">
          Note <span className="font-normal text-muted">(optional)</span>
        </label>
        <input id="note" name="note" className="input" defaultValue={valueOf(state, "note", "")} maxLength={500} />
        <FieldError state={state} name="note" />
      </div>
      <p className="text-sm text-muted">The balance of {accountName} stays the same, and nothing is counted as spending.</p>
      <SubmitButton pendingText="Moving…">Move money</SubmitButton>
    </form>
  );
}
