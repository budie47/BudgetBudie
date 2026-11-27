import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { households, users } from "@/db/schema";
import { Logo, Wordmark } from "@/components/logo";
import { findUsableInvite } from "@/lib/invites";
import { JoinForm } from "./join-form";

export const metadata: Metadata = { title: "Join", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await findUsableInvite(token);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-8 px-4 py-10 sm:py-16">
      <div className="flex items-center gap-3">
        <Logo />
        <Wordmark />
      </div>
      {invite ? (
        <JoinDetails token={token} householdId={invite.householdId} createdBy={invite.createdBy} name={invite.name} role={invite.role} />
      ) : (
        <div className="card flex flex-col gap-3 p-5">
          <h1 className="text-2xl font-bold">This invite link doesn&apos;t work</h1>
          <p className="text-muted">It may have expired (links last 48 hours) or already been used. Ask for a new link.</p>
          <Link href="/login" className="btn-ghost self-start">
            Go to sign in
          </Link>
        </div>
      )}
    </main>
  );
}

async function JoinDetails({
  token,
  householdId,
  createdBy,
  name,
  role,
}: {
  token: string;
  householdId: string;
  createdBy: string;
  name: string | null;
  role: "owner" | "member" | "viewer";
}) {
  const [[household], [inviter]] = await Promise.all([
    db.select({ name: households.name }).from(households).where(eq(households.id, householdId)).limit(1),
    db.select({ name: users.name }).from(users).where(eq(users.id, createdBy)).limit(1),
  ]);
  return (
    <>
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Join {household?.name ?? "the household"}</h1>
        <p className="text-muted">
          {inviter?.name ?? "Someone"} invited you{role === "viewer" ? " to view their shared budgets" : ""}. Choose how
          you&apos;ll sign in. Everything you add starts private; you decide what to share.
        </p>
      </div>
      <JoinForm token={token} defaultName={name ?? ""} />
    </>
  );
}
