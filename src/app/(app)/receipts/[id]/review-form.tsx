"use client";

import { AlertTriangle, CheckCircle2, Plus, Trash2 } from "lucide-react";
import { useActionState, useMemo, useState } from "react";
import { ConvertedAmount } from "@/components/converted-amount";
import { FormError, SubmitButton } from "@/components/form-bits";
import { SetAsideField, defaultSource } from "@/components/set-aside-field";
import type { SetAsideOptions } from "@/lib/pots";
import { compareAmounts, currencySymbol, formatMoney, parseAmount, subtractAmounts, sumAmounts } from "@/lib/money";
import { saveReceipt } from "../actions";

type Option = { id: string; name: string };
type Item = { key: number; name: string; raw: string; qty: number | null; amount: string; categoryId: string; uncertain: boolean };

export type ReviewDraft = {
  merchant: string;
  date: string;
  currency: string;
  items: Omit<Item, "key">[];
  tax: string;
  taxIncluded: boolean;
  serviceCharge: string;
  discount: string;
  rounding: string;
  total: string;
};

function amountOrZero(value: string) {
  const p = parseAmount(value || "0", { allowNegative: true, allowZero: true });
  return p.ok ? p.value : null;
}

export function ReviewForm({
  receiptId,
  draft,
  categories,
  accounts,
  members,
  trips,
  setAside,
  defaultAccountId,
  defaultTripId,
  userId,
  baseCurrency,
  currencies,
}: {
  receiptId: string;
  draft: ReviewDraft;
  categories: Option[];
  accounts: (Option & { shared: boolean; currency: string; type: string })[];
  setAside: SetAsideOptions;
  members: Option[];
  trips: (Option & { currency: string })[];
  defaultAccountId: string;
  defaultTripId: string;
  userId: string;
  baseCurrency: string;
  currencies: string[];
}) {
  const [state, action] = useActionState(saveReceipt, undefined);
  const [merchant, setMerchant] = useState(draft.merchant);
  const [date, setDate] = useState(draft.date);
  const [items, setItems] = useState<Item[]>(draft.items.map((it, key) => ({ ...it, key })));
  const [tax, setTax] = useState(draft.tax);
  const [service, setService] = useState(draft.serviceCharge);
  const [discount, setDiscount] = useState(draft.discount);
  const [rounding, setRounding] = useState(draft.rounding);
  const [total, setTotal] = useState(draft.total);
  const [accountId, setAccountId] = useState(defaultAccountId);
  const [paidBy, setPaidBy] = useState(userId);
  const [share, setShare] = useState(false);
  const [nextKey, setNextKey] = useState(draft.items.length);
  const [currency, setCurrency] = useState(draft.currency);
  const [tripId, setTripId] = useState(defaultTripId);
  const [baseTotal, setBaseTotal] = useState<string | null>(null);
  const base = baseCurrency;
  const account = accounts.find((a) => a.id === accountId);
  // A foreign-currency account can only pay in its own currency.
  const cur = account && account.currency !== base ? account.currency : currency;
  // Until changed by hand, the source last used for the first item's category.
  const [asideChoice, setAsideChoice] = useState<string | null>(null);
  const asideSource =
    account?.type !== "credit_card"
      ? ""
      : asideChoice !== null && setAside.cards.find((c) => c.cardId === accountId)?.sources.some((s) => s.value === asideChoice)
        ? asideChoice
        : asideChoice === null
          ? defaultSource(setAside, accountId, items[0]?.categoryId ?? "")
          : "";
  const parsedTotal = parseAmount(total);

  const check = useMemo(() => {
    const amounts = items.map((i) => amountOrZero(i.amount));
    const parts = [tax, service, discount, rounding, total].map(amountOrZero);
    if (amounts.some((a) => a === null) || parts.some((p) => p === null)) return null;
    const itemsTotal = sumAmounts(amounts as string[]);
    const [t, s, d, r, tot] = parts as string[];
    const computed = sumAmounts([itemsTotal, draft.taxIncluded ? "0" : t, s, `-${d.replace("-", "")}`, r]);
    return { itemsTotal, computed, total: tot, difference: subtractAmounts(tot, computed) };
  }, [items, tax, service, discount, rounding, total, draft.taxIncluded]);

  const groups = useMemo(() => {
    const byCat = new Map<string, string[]>();
    for (const i of items) byCat.set(i.categoryId, [...(byCat.get(i.categoryId) ?? []), amountOrZero(i.amount) ?? "0"]);
    return [...byCat.entries()].map(([id, a]) => ({
      name: categories.find((c) => c.id === id)?.name ?? "No category",
      subtotal: sumAmounts(a),
    }));
  }, [items, categories]);

  function update(key: number, patch: Partial<Item>) {
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch, uncertain: false } : i)));
  }

  const payload = JSON.stringify({
    merchant,
    date,
    accountId,
    paidBy,
    share,
    total,
    currency: cur,
    baseTotal: cur === base ? "" : (baseTotal ?? ""),
    tripId,
    setAside: asideSource,
    items: items.map((i) => ({ name: i.name, raw: i.raw, qty: i.qty, amount: i.amount, categoryId: i.categoryId || null })),
  });

  const field = "input py-2";
  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="receiptId" value={receiptId} />
      <input type="hidden" name="payload" value={payload} />
      <FormError state={state} />

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="merchant" className="field-label">
            Shop
          </label>
          <input id="merchant" className={field} value={merchant} onChange={(e) => setMerchant(e.target.value)} maxLength={120} />
        </div>
        <div>
          <label htmlFor="date" className="field-label">
            Date
          </label>
          <input id="date" type="date" className={field} value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
      </div>

      <section aria-labelledby="items-heading" className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <h2 id="items-heading" className="text-lg font-bold">
            Items <span className="font-sans text-sm font-normal text-muted">({items.length})</span>
          </h2>
          {items.some((i) => i.uncertain) ? (
            <span className="text-sm text-warn">Check the highlighted lines</span>
          ) : null}
        </div>
        {items.map((item, n) => (
          <div
            key={item.key}
            className={`card grid grid-cols-[1fr_auto] gap-2 p-3 ${item.uncertain ? "border-warn bg-warn-soft" : ""}`}
          >
            <label className="sr-only" htmlFor={`name-${item.key}`}>
              Item {n + 1} name
            </label>
            <input
              id={`name-${item.key}`}
              className={`${field} min-w-0`}
              value={item.name}
              onChange={(e) => update(item.key, { name: e.target.value })}
            />
            <div className="flex items-center gap-1">
              <label className="sr-only" htmlFor={`amount-${item.key}`}>
                Item {n + 1} amount
              </label>
              <input
                id={`amount-${item.key}`}
                className={`${field} tabular w-24 text-right`}
                inputMode="decimal"
                value={item.amount}
                onChange={(e) => update(item.key, { amount: e.target.value })}
              />
              <button
                type="button"
                className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-bad"
                aria-label={`Remove ${item.name}`}
                onClick={() => setItems((l) => l.filter((i) => i.key !== item.key))}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="col-span-2 flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor={`cat-${item.key}`}>
                Item {n + 1} category
              </label>
              <select
                id={`cat-${item.key}`}
                className="input w-auto py-1.5 text-sm"
                value={item.categoryId}
                onChange={(e) => update(item.key, { categoryId: e.target.value })}
              >
                <option value="">No category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {item.qty ? <span className="text-sm text-muted">× {item.qty}</span> : null}
              {item.raw && item.raw.toLowerCase() !== item.name.toLowerCase() ? (
                <span className="truncate font-mono text-xs text-muted" title="As printed on the receipt">
                  {item.raw}
                </span>
              ) : null}
              {item.uncertain ? <span className="text-xs font-bold text-warn">Check this line</span> : null}
            </div>
          </div>
        ))}
        <button
          type="button"
          className="btn-ghost self-start"
          onClick={() => {
            setItems((l) => [...l, { key: nextKey, name: "", raw: "", qty: null, amount: "", categoryId: "", uncertain: false }]);
            setNextKey((k) => k + 1);
          }}
        >
          <Plus size={16} aria-hidden="true" /> Add item
        </button>
      </section>

      <section aria-labelledby="totals-heading" className="card flex flex-col gap-3 p-4">
        <h2 id="totals-heading" className="text-lg font-bold">
          Totals
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              ["tax", draft.taxIncluded ? "Tax (included)" : "Tax / SST", tax, setTax],
              ["service", "Service charge", service, setService],
              ["discount", "Discount", discount, setDiscount],
              ["rounding", "Rounding", rounding, setRounding],
            ] as const
          ).map(([id, label, value, set]) => (
            <div key={id}>
              <label htmlFor={id} className="field-label">
                {label}
              </label>
              <input id={id} className={`${field} tabular`} inputMode="decimal" value={value} onChange={(e) => set(e.target.value)} placeholder="0.00" />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="total" className="field-label">
              Total paid ({currencySymbol(cur)})
            </label>
            <input
              id="total"
              className="input tabular max-w-48 font-display text-xl font-bold"
              inputMode="decimal"
              value={total}
              onChange={(e) => {
                setTotal(e.target.value);
                setBaseTotal(null);
              }}
              required
            />
          </div>
          {account && account.currency === base ? (
            <div>
              <label htmlFor="currency" className="field-label">
                Currency
              </label>
              <select
                id="currency"
                className="input w-auto"
                value={currency}
                onChange={(e) => {
                  setCurrency(e.target.value);
                  setBaseTotal(null);
                }}
              >
                {currencies.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
        {cur !== base ? (
          <ConvertedAmount
            name="baseTotalField"
            currency={cur}
            base={base}
            amount={parsedTotal.ok ? parsedTotal.value : null}
            date={date}
            value={baseTotal}
            onChange={setBaseTotal}
          />
        ) : null}
        {check ? (
          check.difference === "0.00" ? (
            <p className="flex items-center gap-2 rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent">
              <CheckCircle2 size={18} aria-hidden="true" /> Items {formatMoney(check.itemsTotal, cur)} plus tax and charges
              match the total.
            </p>
          ) : (
            <p className="flex items-start gap-2 rounded-xl bg-warn-soft px-3.5 py-2.5 text-sm font-medium text-warn">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                The items and charges add up to {formatMoney(check.computed, cur)}, which is{" "}
                {formatMoney(check.difference.replace("-", ""), cur)} {compareAmounts(check.difference, "0") > 0 ? "less" : "more"} than
                the total. An item may be missing or misread. You can still save: the total is what&apos;s recorded.
              </span>
            </p>
          )
        ) : (
          <p className="rounded-xl bg-bad-soft px-3.5 py-2.5 text-sm text-bad">One of the amounts isn&apos;t a valid number.</p>
        )}
        {groups.length > 1 ? (
          <p className="text-sm text-muted">
            This will be saved as {groups.length} entries, one per category:{" "}
            {groups.map((g) => `${g.name} ${formatMoney(g.subtotal, cur)}`).join(", ")}, with tax and charges shared between them.
          </p>
        ) : null}
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="accountId" className="field-label">
            Paid from
          </label>
          <select
            id="accountId"
            className="input"
            value={accountId}
            onChange={(e) => {
              setAccountId(e.target.value);
              setBaseTotal(null);
            }}
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.currency === base ? a.name : `${a.name} (${a.currency})`}
              </option>
            ))}
          </select>
        </div>
        {trips.length ? (
          <div>
            <label htmlFor="tripId" className="field-label">
              Trip
            </label>
            <select id="tripId" className="input" value={tripId} onChange={(e) => setTripId(e.target.value)}>
              <option value="">Not part of a trip</option>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {members.length > 1 ? (
          <div>
            <label htmlFor="paidBy" className="field-label">
              Paid by
            </label>
            <select id="paidBy" className="input" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>
      {account?.type === "credit_card" ? (
        <SetAsideField
          options={setAside}
          cardId={account.id}
          cardName={account.name}
          value={asideSource}
          onChange={setAsideChoice}
          preselected={asideChoice === null}
        />
      ) : null}
      {members.length > 1 && account && !account.shared ? (
        <label className="flex items-start gap-3 rounded-xl border border-line bg-surface px-3.5 py-3">
          <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
          <span className="text-sm">
            <span className="block font-semibold">Share these entries and the receipt with the household</span>
            <span className="text-muted">{account.name} is private. Leave unticked to keep them to yourself.</span>
          </span>
        </label>
      ) : null}

      <SubmitButton pendingText="Saving…">Save expense</SubmitButton>
    </form>
  );
}
