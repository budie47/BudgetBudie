import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BillRow } from "@/components/bill-row";
import { SubmitButton } from "@/components/form-bits";
import { PageHeader } from "@/components/page-header";
import { PlanTabs } from "@/components/plan-tabs";
import { canWrite, requireUser } from "@/lib/auth";
import { todayIn } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getBills, monthlyTotal } from "@/lib/recurring";
import { markRecurringPaid, skipRecurringOnce } from "./actions";

export const metadata: Metadata = { title: "Bills" };

export default async function RecurringPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { user, household } = await requireUser();
  const { saved } = await searchParams;
  const today = todayIn(household.timezone);
  const base = household.baseCurrency;
  const bills = await getBills(household.id, user.id, today, base);
  const due = bills.filter((b) => b.active && !b.autoAdd && b.dueIn <= 7);
  const rest = bills.filter((b) => !due.includes(b));
  const writer = canWrite(user);

  return (
    <>
      <PageHeader
        eyebrow={bills.length ? `About ${formatMoney(monthlyTotal(bills, "expense"), base)} a month in bills` : "Plan"}
        title="Bills and repeats"
        action={
          writer ? (
            <Link href="/recurring/new" className="btn-primary">
              <Plus size={16} aria-hidden="true" /> Add
            </Link>
          ) : null
        }
      />
      <PlanTabs active="/recurring" />
      {saved ? (
        <p role="status" className="mb-4 rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent">
          Saved.
        </p>
      ) : null}

      {due.length ? (
        <section className="mb-6">
          <h2 className="mb-2 px-1 font-sans text-xs font-bold tracking-wider text-muted uppercase">Due soon</h2>
          <ul className="card flex flex-col divide-y divide-line p-2">
            {due.map((b) => (
              <li key={b.id} className="flex flex-col gap-2 py-1">
                <BillRow b={b} href={b.ownerId === user.id ? `/recurring/${b.id}` : undefined} />
                {b.ownerId === user.id && writer ? (
                  <div className="flex flex-wrap gap-2 px-2 pb-2">
                    <form action={markRecurringPaid}>
                      <input type="hidden" name="id" value={b.id} />
                      <SubmitButton className="btn-primary py-1.5 text-sm" pendingText="Adding…">
                        Mark paid
                      </SubmitButton>
                    </form>
                    <form action={skipRecurringOnce}>
                      <input type="hidden" name="id" value={b.id} />
                      <SubmitButton className="btn-ghost py-1.5 text-sm">Skip this time</SubmitButton>
                    </form>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="mt-2 px-1 text-sm text-muted">
            Mark paid adds the usual amount. You can change the entry afterwards if this bill was different.
          </p>
        </section>
      ) : null}

      {rest.length ? (
        <ul className="card flex flex-col divide-y divide-line p-2">
          {rest.map((b) => (
            <li key={b.id}>
              <BillRow b={b} href={b.ownerId === user.id ? `/recurring/${b.id}` : undefined} />
            </li>
          ))}
        </ul>
      ) : !due.length ? (
        <div className="card flex flex-col gap-3 p-5">
          <p className="font-semibold">No bills or repeats yet.</p>
          <p className="text-sm text-muted">
            Add bills like electricity, water and Unifi, subscriptions like Netflix or Spotify, your salary, or a monthly
            transfer to savings. Fixed amounts can be added automatically; others remind you on Home when they&apos;re due.
          </p>
          {writer ? (
            <Link href="/recurring/new" className="btn-primary self-start">
              Add a bill
            </Link>
          ) : null}
        </div>
      ) : null}

      {bills.length ? (
        <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {(
            [
              ["Bills a month", monthlyTotal(bills, "expense")],
              ["Income a month", monthlyTotal(bills, "income")],
              ["Transfers a month", monthlyTotal(bills, "transfer")],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="card px-4 py-3">
              <dt className="text-xs font-semibold tracking-wider text-muted uppercase">{label}</dt>
              <dd className="tabular font-bold">{formatMoney(value, base)}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <p className="mt-5 px-1 text-sm text-muted">
        <b className="text-ink">Tip:</b> add yearly costs too, such as road tax, car insurance, school fees or Raya, as
        bills that repeat every year. Your priorities and &ldquo;Can I afford it?&rdquo; then set aside a twelfth of
        each one every month, so they don&apos;t come as a surprise.
      </p>
    </>
  );
}
