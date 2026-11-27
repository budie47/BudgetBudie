import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { Metadata } from "next";
import { db } from "@/db";
import { invites, users } from "@/db/schema";
import { Avatar } from "@/components/avatar";
import { SubmitButton } from "@/components/form-bits";
import { PageHeader } from "@/components/page-header";
import { requireOwner } from "@/lib/auth";
import { changeRole, revokeInvite, setMemberDisabled } from "./actions";
import { InviteForm, ResetPasswordForm } from "./forms";

export const metadata: Metadata = { title: "Family" };

const ROLE_LABEL = { owner: "Owner", member: "Adult member", viewer: "Viewer" } as const;

function lastSeen(date: Date | null, timeZone: string) {
  if (!date) return "Never signed in";
  return `Active ${new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeZone }).format(date)}`;
}

export default async function FamilyPage() {
  const { user, household } = await requireOwner();
  const [members, pending] = await Promise.all([
    db.select().from(users).where(eq(users.householdId, household.id)).orderBy(users.createdAt),
    db
      .select()
      .from(invites)
      .where(and(eq(invites.householdId, household.id), isNull(invites.usedAt), gt(invites.expiresAt, new Date())))
      .orderBy(desc(invites.createdAt)),
  ]);

  return (
    <>
      <PageHeader eyebrow="Settings" title="Family" />
      <div className="flex flex-col gap-5">
        <section className="card flex flex-col gap-1 p-5">
          <h2 className="mb-2 text-lg font-bold">Members</h2>
          <ul className="flex flex-col divide-y divide-line">
            {members.map((m) => (
              <li key={m.id} className={`flex flex-col gap-3 py-3.5 ${m.disabled ? "opacity-60" : ""}`}>
                <div className="flex items-center gap-3">
                  <Avatar name={m.name} id={m.id} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">
                      {m.name}
                      {m.id === user.id ? <span className="font-normal text-muted"> (you)</span> : null}
                    </p>
                    <p className="truncate text-sm text-muted">
                      {m.email} · {m.disabled ? "Removed" : lastSeen(m.lastActiveAt, household.timezone)}
                    </p>
                  </div>
                  {m.role === "owner" || m.id === user.id ? (
                    <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-accent">
                      {ROLE_LABEL[m.role]}
                    </span>
                  ) : (
                    <form action={changeRole} className="flex items-center gap-1">
                      <input type="hidden" name="id" value={m.id} />
                      <label className="sr-only" htmlFor={`role-${m.id}`}>
                        Role for {m.name}
                      </label>
                      <select id={`role-${m.id}`} name="role" defaultValue={m.role} className="input w-auto py-1.5 text-sm">
                        <option value="member">Adult member</option>
                        <option value="viewer">Viewer</option>
                      </select>
                      <SubmitButton className="btn-ghost px-3 py-1.5">Save</SubmitButton>
                    </form>
                  )}
                </div>
                {m.id !== user.id && m.role !== "owner" ? (
                  <div className="flex flex-wrap items-center gap-2 pl-12">
                    {!m.disabled ? <ResetPasswordForm id={m.id} name={m.name} /> : null}
                    <form action={setMemberDisabled}>
                      <input type="hidden" name="id" value={m.id} />
                      <input type="hidden" name="disabled" value={m.disabled ? "0" : "1"} />
                      <SubmitButton className={m.disabled ? "btn-ghost px-3 py-2" : "btn-ghost px-3 py-2 text-bad"}>
                        {m.disabled ? "Restore access" : "Remove access"}
                      </SubmitButton>
                    </form>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">
            Removing someone signs them out and stops them signing in. Their past entries stay in your history.
          </p>
        </section>

        <section className="card flex flex-col gap-4 p-5">
          <div>
            <h2 className="text-lg font-bold">Invite someone</h2>
            <p className="text-sm text-muted">
              No email server needed: you get a link that works once, for 48 hours.
            </p>
          </div>
          <InviteForm />
          {pending.length ? (
            <div className="border-t border-line pt-4">
              <h3 className="mb-2 font-sans text-sm font-bold">Waiting to be used</h3>
              <ul className="flex flex-col gap-2">
                {pending.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 text-sm">
                    <span>
                      {i.name ?? "Unnamed invite"} · {ROLE_LABEL[i.role]} · expires{" "}
                      {new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeStyle: "short", timeZone: household.timezone }).format(i.expiresAt)}
                    </span>
                    <form action={revokeInvite}>
                      <input type="hidden" name="id" value={i.id} />
                      <SubmitButton className="btn-ghost px-3 py-1.5">Cancel</SubmitButton>
                    </form>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">For safety, a link is shown only once. Create a new one if it was lost.</p>
            </div>
          ) : null}
        </section>

        <section className="card flex flex-col gap-3 p-5 text-sm">
          <h2 className="text-lg font-bold">Who can see what</h2>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-muted">
            <li>
              Everything starts as <b className="text-ink">Only me</b>. Tick &quot;Share with household&quot; on an account,
              budget or single entry to share it.
            </li>
            <li>Entries in a shared account are visible to everyone in the household.</li>
            <li>
              A shared budget counts everyone&apos;s spending in its category and shows totals per person, without showing
              private entries.
            </li>
            <li>
              <b className="text-ink">Adult members</b> can add entries, accounts and budgets. <b className="text-ink">Viewers</b>{" "}
              can only look at what&apos;s shared.
            </li>
          </ul>
        </section>
      </div>
    </>
  );
}
