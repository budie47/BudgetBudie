import Link from "next/link";

const TABS = [
  { href: "/budgets", label: "Budgets" },
  { href: "/goals", label: "Savings" },
  { href: "/debts", label: "Debts" },
  { href: "/trips", label: "Trips" },
  { href: "/recurring", label: "Bills" },
] as const;

/** Tabs across the Plan pages. */
export function PlanTabs({ active }: { active: (typeof TABS)[number]["href"] }) {
  return (
    <nav aria-label="Plan" className="mb-5 grid grid-cols-5 gap-1 rounded-xl bg-surface-2 p-1">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.href === active ? "page" : undefined}
          className={`rounded-lg py-2 text-center text-[13px] font-bold sm:text-sm transition ${
            t.href === active ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
