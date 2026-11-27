import { BarChart3, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { HiddenAmount, SavingsToggle } from "@/components/savings-toggle";
import { VisibilityPill } from "@/components/visibility-pill";
import { canWrite, requireUser } from "@/lib/auth";
import { todayIn } from "@/lib/dates";
import { accountTypeLabel, debtKindLabel, isSavingsType } from "@/lib/defaults";
import { formatMoney } from "@/lib/money";
import { getNetWorth } from "@/lib/net-worth";
import { getAccountsWithBalances } from "@/lib/queries";

export const metadata: Metadata = { title: "Accounts" };

const GROUPS = [
  { label: "Everyday", types: ["bank", "cash", "ewallet"] },
  { label: "Savings and assets", types: ["savings", "asset"] },
  { label: "Debts", types: ["credit_card", "loan"] },
];

export default async function AccountsPage() {
  const { user, household } = await requireUser();
  const all = await getAccountsWithBalances(household.id, user.id, true);
  const active = all.filter((a) => !a.archived);
  const archived = all.filter((a) => a.archived);
  const base = household.baseCurrency;
  // With savings hidden, the totals leave out savings and asset accounts entirely.
  const hide = user.hideSavings;
  const worth = await getNetWorth(household.id, hide ? active.filter((a) => !isSavingsType(a.type)) : active, base, todayIn(household.timezone));
  const masked = (type: string) => hide && isSavingsType(type);

  return (
    <>
      <PageHeader
        title="Accounts"
        action={
          <div className="flex gap-2">
            <Link href="/reports" className="btn-ghost">
              <BarChart3 size={16} aria-hidden="true" /> Reports
            </Link>
            {canWrite(user) ? (
              <Link href="/accounts/new" className="btn-primary">
                <Plus size={16} aria-hidden="true" /> Add
              </Link>
            ) : null}
          </div>
        }
      />
      <div className="card mb-6 flex flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted">{hide ? "Everyday money across accounts you can see" : "Net worth across accounts you can see"}</p>
            <p className={`tabular font-display text-3xl font-extrabold ${!hide && worth.net.startsWith("-") ? "text-bad" : ""}`}>
              {formatMoney(hide ? worth.assets : worth.net, base)}
            </p>
          </div>
          <SavingsToggle hidden={hide} back="/accounts" />
        </div>
        <dl className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-surface-2 px-3 py-2.5">
            <dt className="text-[11px] font-semibold tracking-wider text-muted uppercase">{hide ? "Savings and assets" : "You have"}</dt>
            <dd className="font-bold">{hide ? <HiddenAmount currency={base === "MYR" ? "RM" : base} /> : <span className="tabular">{formatMoney(worth.assets, base)}</span>}</dd>
          </div>
          <div className="rounded-xl bg-surface-2 px-3 py-2.5">
            <dt className="text-[11px] font-semibold tracking-wider text-muted uppercase">You owe</dt>
            <dd className="tabular font-bold text-bad">{formatMoney(worth.debts, base)}</dd>
          </div>
        </dl>
        {hide ? (
          <p className="text-sm text-muted">Savings and asset balances are hidden, so they don&apos;t feel like spending money.</p>
        ) : null}
        {worth.missing.length ? (
          <p className="text-sm text-warn">Not included, as there&apos;s no exchange rate yet: {worth.missing.join(", ")}.</p>
        ) : all.some((a) => a.currency !== base) ? (
          <p className="text-sm text-muted">Foreign balances are converted at today&apos;s rate.</p>
        ) : null}
      </div>

      <div className="flex flex-col gap-6">
        {GROUPS.map((group) => {
          const items = active.filter((a) => group.types.includes(a.type));
          if (!items.length) return null;
          return (
            <section key={group.label}>
              <h2 className="mb-2 px-1 font-sans text-xs font-bold tracking-wider text-muted uppercase">{group.label}</h2>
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
                          <span>{a.type === "loan" ? debtKindLabel(a.debtKind) : accountTypeLabel(a.type)}</span>
                          <VisibilityPill visibility={a.visibility} />
                          {a.ownerId !== user.id ? <span>{a.ownerName}&apos;s</span> : null}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        {masked(a.type) ? (
                          <span className="block font-semibold">
                            <HiddenAmount currency={a.currency === "MYR" ? "RM" : a.currency} />
                          </span>
                        ) : (
                          <span className={`tabular block font-semibold ${a.balance.startsWith("-") ? "text-bad" : ""}`}>
                            {formatMoney(a.balance, a.currency)}
                          </span>
                        )}
                        {!masked(a.type) && a.currency !== base && worth.inBase.has(a.id) ? (
                          <span className="tabular block text-xs text-muted">≈ {formatMoney(worth.inBase.get(a.id), base)}</span>
                        ) : null}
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
                    {masked(a.type) ? <HiddenAmount /> : <span className="tabular text-muted">{formatMoney(a.balance, a.currency)}</span>}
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
