"use client";

import { Home, List, Plus, Settings, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo, Wordmark } from "./logo";

const ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/activity", label: "Activity", icon: List },
  { href: "/add", label: "Add", icon: Plus, primary: true },
  { href: "/accounts", label: "Accounts", icon: Wallet },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function SideNav({ householdName, userName }: { householdName: string; userName: string }) {
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 border-r border-line bg-surface px-4 py-6 md:flex">
      <Link href="/" className="flex items-center gap-2.5 px-2">
        <Logo size={34} />
        <Wordmark />
      </Link>
      <Link href="/add" className="btn-primary">
        <Plus size={18} aria-hidden="true" /> Add transaction
      </Link>
      <nav className="flex flex-col gap-1" aria-label="Main">
        {ITEMS.filter((i) => !("primary" in i)).map(({ href, label, icon: Icon }) => {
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
      <div className="mt-auto px-2 text-sm">
        <div className="font-semibold">{userName}</div>
        <div className="text-muted">{householdName}</div>
      </div>
    </aside>
  );
}

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface/95 px-1 pt-1.5 backdrop-blur md:hidden"
      style={{ paddingBottom: "max(10px, env(safe-area-inset-bottom))" }}
    >
      {ITEMS.map(({ href, label, icon: Icon, ...rest }) => {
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
