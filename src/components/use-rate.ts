"use client";

import { useEffect, useState } from "react";

export type ClientRate = { rate: string; date: string; source: "same" | "bnm" | "last_used" };
type State = { key: string; rate: ClientRate | null; loading: boolean };

const cache = new Map<string, Promise<ClientRate | null>>();

function fetchRate(currency: string, date: string): Promise<ClientRate | null> {
  const key = `${currency}:${date}`;
  let p = cache.get(key);
  if (!p) {
    p = fetch(`/api/fx?currency=${encodeURIComponent(currency)}&date=${encodeURIComponent(date)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => (body?.rate as ClientRate | null) ?? null)
      .catch(() => null);
    cache.set(key, p);
    // Forget failures so the next try asks again.
    p.then((r) => {
      if (!r) cache.delete(key);
    });
  }
  return p;
}

/** The base-currency rate for `currency` on `date`, fetched from the server while you type. */
export function useRate(currency: string, base: string, date: string): { rate: ClientRate | null; loading: boolean } {
  const key = `${currency}:${date}`;
  const same = currency === base || !date;
  const [state, setState] = useState<State>({ key: "", rate: null, loading: false });
  useEffect(() => {
    if (same) return;
    let cancelled = false;
    fetchRate(currency, date).then((rate) => {
      if (!cancelled) setState({ key, rate, loading: false });
    });
    return () => {
      cancelled = true;
    };
  }, [currency, date, key, same]);
  if (same) return { rate: { rate: "1", date, source: "same" }, loading: false };
  return state.key === key ? state : { rate: null, loading: true };
}
