import { getCoverSummary } from "@/lib/pots";

/** After saving a card entry: what to move at the bank, as the app only keeps the record. */
export async function AsideNote({ householdId, userId, entryIds }: { householdId: string; userId: string; entryIds: string[] }) {
  const s = await getCoverSummary(householdId, userId, entryIds);
  if (!s) return null;
  return (
    <p role="status" className="mb-4 rounded-xl bg-info-soft px-3.5 py-2.5 text-sm text-info">
      Set aside in the app. Now do the same at your bank: move <b className="tabular">{s.amount}</b> from <b>{s.from}</b> to <b>{s.to}</b>.
    </p>
  );
}
