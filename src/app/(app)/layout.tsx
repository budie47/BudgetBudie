import { BottomNav, MobileTopBar, SideNav } from "@/components/app-nav";
import { canWrite, requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, household } = await requireUser();
  const canAdd = canWrite(user);
  return (
    <div className="flex min-h-dvh">
      <SideNav householdName={household.name} userName={user.name} userId={user.id} canAdd={canAdd} />
      <div className="min-w-0 flex-1 pb-28 md:pb-12">
        <MobileTopBar userName={user.name} userId={user.id} />
        <main className="mx-auto w-full max-w-3xl px-4 has-[[data-wide-page]]:lg:max-w-6xl pt-5 sm:px-6 md:pt-10">{children}</main>
      </div>
      <BottomNav canAdd={canAdd} />
    </div>
  );
}
