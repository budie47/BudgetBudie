"use client";

import { useState } from "react";
import { formatDate } from "@/lib/dates";
import { convertAmount, currencySymbol, formatMoney, formatRate } from "@/lib/money";
import { useRate } from "./use-rate";

/**
 * Shows what a foreign amount is in the base currency, using the day's rate,
 * and lets the person type the exact amount instead (from a card statement).
 * `value` is that typed amount, or null to use the rate. It's sent as `name`;
 * an empty value tells the server to use the rate.
 */
export function ConvertedAmount({
  name,
  currency,
  base,
  amount,
  date,
  value,
  onChange,
}: {
  name: string;
  currency: string;
  base: string;
  /** The valid foreign amount, or null while it isn't a number yet. */
  amount: string | null;
  date: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const { rate, loading } = useRate(currency, base, date);
  const auto = amount && rate ? convertAmount(amount, rate.rate) : null;
  const typing = editing && value !== null;
  const shown = value ?? auto;
  const sym = currencySymbol(base);

  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-1.5 self-center text-center">
      <input type="hidden" name={name} value={value ?? ""} />
      {typing ? (
        <div className="w-full">
          <label htmlFor={`${name}-input`} className="field-label">
            Amount in {sym}
          </label>
          <input
            id={`${name}-input`}
            inputMode="decimal"
            className="input tabular text-center"
            value={value ?? ""}
            onChange={(e) => onChange(e.target.value)}
            placeholder={auto ?? "0.00"}
          />
          <p className="mt-1 text-xs text-muted">Use the amount on your card statement, if you have it.</p>
        </div>
      ) : (
        <>
          <p className="tabular rounded-full bg-info-soft px-3 py-1 text-sm font-semibold text-info">
            {shown
              ? `≈ ${formatMoney(shown, base)}`
              : rate
                ? `≈ ${formatMoney("0", base)}`
                : loading
                  ? "Getting the rate…"
                  : `No rate yet: type the ${sym} amount`}
          </p>
          {value !== null ? (
            <p className="text-xs text-muted">Using the {sym} amount you entered</p>
          ) : rate ? (
            <p className="text-xs text-muted">
              1 {currency} = {sym} {formatRate(rate.rate)} · {rate.source === "bnm" ? "Bank Negara rate" : "your last rate"} for{" "}
              {formatDate(rate.date)}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => {
              onChange(value ?? auto ?? "");
              setEditing(true);
            }}
            className="text-xs font-semibold text-accent"
          >
            Change {sym} amount
          </button>
        </>
      )}
    </div>
  );
}
