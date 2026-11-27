import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { VisibilityPill } from "@/components/visibility-pill";
import { canWrite, requireUser } from "@/lib/auth";
import { ACCOUNT_TYPES } from "@/lib/defaults";
import { formatMoney, sumAmounts } from "@/lib/money";
import { getAccountsWithBalances } from "@/lib/queries";

export const metadata: Metadata = { title: "Accounts" };

export default async function AccountsPage() {
  const { user, household } = await requireUser();
  const all = await getAccountsWithBalances(household.id, user.id, true);
  const active = all.filter((a) => !a.archived);
  const archived = all.filter((a) => a.archived);
  const cur = household.baseCurrency;
  const total = sumAmounts(active.filter((a) => a.currency === cur).map((a) => a.balance));

  return (
    <>
      <PageHeader
        title="Accounts"
        action={
          canWrite(user) ? (
            <Link href="/accounts/new" className="btn-primary">
              <Plus size={16} aria-hidden="true" /> Add
            </Link>
          ) : null
        }
      />
      <div className="card mb-6 p-5">
        <p className="text-sm text-muted">Total across accounts you can see</p>
        <p className={`tabular font-display text-3xl font-extrabold ${total.startsWith("-") ? "text-bad" : ""}`}>
          {formatMoney(total, cur)}
        </p>
        <p className="mt-1 text-sm text-muted">Credit card balances count as negative.</p>
      </div>

      <div className="flex flex-col gap-6">
        {ACCOUNT_TYPES.map((t) => {
          const items = active.filter((a) => a.type === t.value);
          if (!items.length) return null;
          return (
            <section key={t.value}>
              <h2 className="mb-2 px-1 font-sans text-xs font-bold tracking-wider text-muted uppercase">{t.label}</h2>
              <ul className="card divide-y divide-line">
                {items.map((a) => (
                  <li key={a.id}>
                    <Link
                      href={`/accounts/${a.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-3.5 transition hover:bg-surface-2"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{a.name}</span>
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                          <VisibilityPill visibility={a.visibility} />
                          {a.ownerId !== user.id ? <span>{a.ownerName}&apos;s</span> : null}
                          <span>
                            {a.transactionCount} {a.transactionCount === 1 ? "entry" : "entries"}
                          </span>
                        </span>
                      </span>
                      <span className={`tabular font-semibold ${a.balance.startsWith("-") ? "text-bad" : ""}`}>
                        {formatMoney(a.balance, a.currency)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

        {archived.length ? (
          <section>
            <h2 className="mb-2 px-1 font-sans text-xs font-bold tracking-wider text-muted uppercase">Archived</h2>
            <ul className="card divide-y divide-line opacity-80">
              {archived.map((a) => (
                <li key={a.id}>
                  <Link href={`/accounts/${a.id}`} className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-surface-2">
                    <span className="truncate">{a.name}</span>
                    <span className="tabular text-muted">{formatMoney(a.balance, a.currency)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </>
  );
}
