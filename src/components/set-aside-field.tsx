"use client";

import { PiggyBank } from "lucide-react";
import Link from "next/link";
import type { SetAsideOptions } from "@/lib/pots";

/** The source to preselect: the one last used for this category, if it can still be used for this card. */
export function defaultSource(options: SetAsideOptions, cardId: string, categoryId: string): string {
  const card = options.cards.find((c) => c.cardId === cardId);
  const last = options.defaults[categoryId];
  return card && last && card.sources.some((s) => s.value === last) ? last : "";
}

/** For card entries: which pot or account the money to pay it back comes from. */
export function SetAsideField({
  options,
  cardId,
  cardName,
  value,
  onChange,
  preselected = false,
  name,
}: {
  options: SetAsideOptions;
  cardId: string;
  cardName: string;
  value: string;
  onChange: (value: string) => void;
  /** True while the value is the remembered one, not one just chosen. */
  preselected?: boolean;
  name?: string;
}) {
  const card = options.cards.find((c) => c.cardId === cardId);
  if (!card) {
    return (
      <p className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm text-muted">
        Want to put the money aside as you spend?{" "}
        <Link href={`/goals/new?card=${cardId}`} className="font-semibold text-accent">
          Set up a pot for {cardName}
        </Link>
      </p>
    );
  }
  const pots = card.sources.filter((s) => s.group === "pot");
  const accounts = card.sources.filter((s) => s.group === "account");
  return (
    <div className="rounded-xl border border-line bg-surface px-3.5 py-3">
      <label htmlFor="setAside" className="field-label flex items-center gap-2">
        <PiggyBank size={16} aria-hidden="true" /> Set the money aside from
      </label>
      <select id="setAside" name={name} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Don&apos;t set aside</option>
        {pots.length ? (
          <optgroup label={`Pots in ${card.accountName}`}>
            {pots.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </optgroup>
        ) : null}
        <optgroup label="Accounts">
          {accounts.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </optgroup>
      </select>
      <p className="mt-1.5 text-sm text-muted">
        {value
          ? `Moves the same amount into ${card.potName}, ready to pay ${cardName}.${preselected ? " Chosen because you used it last time for this category." : ""}`
          : `Nothing is moved into ${card.potName}.`}
      </p>
    </div>
  );
}
