"use client";

import { BarChart3, Home, List, MessageCircleQuestion, PiggyBank, Plus, Receipt, Settings, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Avatar } from "./avatar";
import { Logo, Wordmark } from "./logo";

const MAIN = [
  { href: "/", label: "Home", icon: Home },
  { href: "/activity", label: "Activity", icon: List },
  // Budgets, savings goals, debts and trips.
  { href: "/budgets", label: "Plan", icon: PiggyBank },
  { href: "/accounts", label: "Accounts", icon: Wallet },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/receipts", label: "Receipts", icon: Receipt },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/ask", label: "Ask", icon: MessageCircleQuestion },
] as const;

const PLAN_PATHS = ["/budgets", "/goals", "/debts", "/trips", "/recurring"];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  const paths = href === "/budgets" ? PLAN_PATHS : [href];
  return paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

type NavProps = { householdName: string; userName: string; userId: string; canAdd: boolean };

export function SideNav({ householdName, userName, userId, canAdd }: NavProps) {
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 border-r border-line bg-surface px-4 py-6 md:flex">
      <Link href="/" className="flex items-center gap-2.5 px-2">
        <Logo size={34} />
        <Wordmark />
      </Link>
      {canAdd ? (
        <Link href="/add" className="btn-primary">
          <Plus size={18} aria-hidden="true" /> Add transaction
        </Link>
      ) : null}
      <nav className="flex flex-col gap-1" aria-label="Main">
        {[MAIN[0], MAIN[7], MAIN[1], MAIN[5], MAIN[2], MAIN[3], MAIN[6], MAIN[4]].map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                active ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface-2 hover:text-ink"
              }`}
            >
              <Icon size={18} aria-hidden="true" />
              {label}
            </Link>
          );
        })}
      </nav>
      <Link href="/settings" className="mt-auto flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-sm hover:bg-surface-2">
        <Avatar name={userName} id={userId} size={32} />
        <span className="min-w-0">
          <span className="block truncate font-semibold">{userName}</span>
          <span className="block truncate text-muted">{householdName}</span>
        </span>
      </Link>
    </aside>
  );
}

/** Small header on phones, with a shortcut to Settings. */
export function MobileTopBar({ userName, userId }: { userName: string; userId: string }) {
  return (
    <div
      className="flex items-center justify-between px-4 pt-3 md:hidden"
      style={{ paddingTop: "max(12px, env(safe-area-inset-top))" }}
    >
      <Link href="/" className="flex items-center gap-2" aria-label="BudgetBudie home">
        <Logo size={28} />
        <Wordmark />
      </Link>
      <div className="flex items-center gap-2">
        <Link
          href="/ask"
          className="flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1.5 text-sm font-semibold text-ink"
        >
          <MessageCircleQuestion size={16} aria-hidden="true" /> Ask
        </Link>
        <Link href="/settings" aria-label="Settings">
          <Avatar name={userName} id={userId} size={32} />
        </Link>
      </div>
    </div>
  );
}

export function BottomNav({ canAdd }: { canAdd: boolean }) {
  const pathname = usePathname();
  const items = canAdd
    ? [MAIN[0], MAIN[1], { href: "/add", label: "Add", icon: Plus, primary: true }, MAIN[2], MAIN[3]]
    : [MAIN[0], MAIN[1], MAIN[2], MAIN[3], MAIN[4]];
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface/95 px-1 pt-1.5 backdrop-blur md:hidden"
      style={{ paddingBottom: "max(10px, env(safe-area-inset-bottom))" }}
    >
      {items.map(({ href, label, icon: Icon, ...rest }) => {
        const active = isActive(pathname, href);
        if ("primary" in rest) {
          return (
            <Link key={href} href={href} className="flex flex-col items-center gap-1 text-[11px] font-bold text-accent">
              <span className="-mt-6 grid size-12 place-items-center rounded-2xl bg-accent text-accent-ink shadow-lg shadow-accent/30">
                <Icon size={24} aria-hidden="true" />
              </span>
              {label}
            </Link>
          );
        }
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex flex-col items-center gap-1 py-1 text-[11px] font-semibold ${active ? "text-accent" : "text-muted"}`}
          >
            <Icon size={20} aria-hidden="true" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
