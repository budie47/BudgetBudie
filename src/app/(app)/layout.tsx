import { BottomNav, SideNav } from "@/components/app-nav";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, household } = await requireUser();
  return (
    <div className="flex min-h-dvh">
      <SideNav householdName={household.name} userName={user.name} />
      <div className="min-w-0 flex-1 pb-28 md:pb-12">
        <main className="mx-auto w-full max-w-3xl px-4 pt-6 sm:px-6 md:pt-10">{children}</main>
      </div>
      <BottomNav />
    </div>
  );
}
