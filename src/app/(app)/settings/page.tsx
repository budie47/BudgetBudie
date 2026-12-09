import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/form-bits";
import { aiSettings, aiUsageFor } from "@/lib/ask-ai";
import { requireUser } from "@/lib/auth";
import { formatBytes, getBackupStatus } from "@/lib/backup-status";
import { todayIn } from "@/lib/dates";
import { fxEnabled } from "@/lib/fx";
import { logout } from "../../login/actions";
import { HouseholdForm, PasswordForm, ProfileForm } from "./forms";

export const metadata: Metadata = { title: "Settings" };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card flex flex-col gap-4 p-5">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

export default async function SettingsPage() {
  const { user, household } = await requireUser();
  const backup = await getBackupStatus();
  const backupAgeHours = backup ? (Date.now() - new Date(backup.finishedAt).getTime()) / 3_600_000 : null;
  const backupStale = backupAgeHours === null || backupAgeHours > 36 || !backup?.ok;
  const ai = aiSettings();
  const aiUsage = ai ? await aiUsageFor(todayIn(household.timezone).slice(0, 7)) : null;
  const n = new Intl.NumberFormat("en-MY");

  return (
    <>
      <PageHeader title="Settings" />
      <div className="flex flex-col gap-5">
        {user.role === "owner" ? (
          <Link href="/settings/family" className="card flex items-center justify-between p-5 transition hover:bg-surface-2">
            <span>
              <span className="block text-lg font-bold">Family</span>
              <span className="block text-sm text-muted">Invite your family, change roles, reset passwords</span>
            </span>
            <ChevronRight className="text-muted" aria-hidden="true" />
          </Link>
        ) : null}
        <Link href="/settings/import" className="card flex items-center justify-between p-5 transition hover:bg-surface-2">
          <span>
            <span className="block text-lg font-bold">Import and export</span>
            <span className="block text-sm text-muted">Download a CSV of your entries, or import a bank statement</span>
          </span>
          <ChevronRight className="text-muted" aria-hidden="true" />
        </Link>
        <Link href="/settings/claude" className="card flex items-center justify-between p-5 transition hover:bg-surface-2">
          <span>
            <span className="block text-lg font-bold">Claude access</span>
            <span className="block text-sm text-muted">Let an AI assistant read your budget through MCP (read-only)</span>
          </span>
          <ChevronRight className="text-muted" aria-hidden="true" />
        </Link>
        <Link href="/settings/categories" className="card flex items-center justify-between p-5 transition hover:bg-surface-2">
          <span>
            <span className="block text-lg font-bold">Categories</span>
            <span className="block text-sm text-muted">Rename, recolour, mark essentials, add or archive</span>
          </span>
          <ChevronRight className="text-muted" aria-hidden="true" />
        </Link>

        <Section title="Exchange rates">
          <p className="text-sm text-muted">
            {fxEnabled()
              ? "Amounts in other currencies are converted with Bank Negara Malaysia's daily noon rate. Only the currency code and month are sent to fetch it, and each rate is kept on your server. You can always type the amount from your card statement instead."
              : `Fetching rates is turned off on this server (FX_SOURCE=off). Amounts in other currencies use your last rate for that currency, or the ${household.baseCurrency} amount you type.`}
          </p>
        </Section>

        <Section title="Ask">
          {ai && aiUsage ? (
            <>
              <p className="text-sm text-muted">
                Ask uses Google Gemini ({ai.model}) to read questions its own rules can&apos;t
                {ai.reword ? ", and to word answers more naturally" : ""}. Every number is still worked out here. Only the
                question{ai.reword ? " and the answer's wording (amounts, and any goal, debt or category names in it) are" : " is"}{" "}
                sent, never your entries or accounts. Each answer says when Gemini was used.
              </p>
              <p className="rounded-xl bg-surface-2 px-4 py-3 text-sm">
                <b>
                  {n.format(aiUsage.requests)} of {n.format(ai.limit)}
                </b>{" "}
                Gemini calls this month · {n.format(aiUsage.inputTokens)} tokens in, {n.format(aiUsage.outputTokens)} out
              </p>
            </>
          ) : (
            <p className="text-sm text-muted">
              Ask answers with its own rules on this server; nothing is sent anywhere. The server owner can let it use Google
              Gemini for questions the rules can&apos;t read (<code>ASK_AI</code> in the README).
            </p>
          )}
        </Section>

        <Section title="Backups">
          {backup ? (
            <div
              className={`rounded-xl px-4 py-3 text-sm ${backupStale ? "bg-warn-soft text-warn" : "bg-accent-soft text-accent"}`}
            >
              <p className="font-bold">
                {backup.ok ? "Last backup" : "Last backup failed"}:{" "}
                {new Intl.DateTimeFormat("en-MY", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: household.timezone,
                }).format(new Date(backup.finishedAt))}
              </p>
              {backup.ok && backup.sizeBytes !== undefined ? (
                <p>
                  {formatBytes(backup.sizeBytes)} · {backup.kept ?? 1} backup{backup.kept === 1 ? "" : "s"} kept
                </p>
              ) : null}
              {backup.message ? <p>{backup.message}</p> : null}
              {backupStale && backup.ok ? <p>No backup in the last 36 hours. Check the backup container.</p> : null}
            </div>
          ) : (
            <p className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
              No backup has run yet. The backup container runs every night; see the README to run one now.
            </p>
          )}
          <p className="text-sm text-muted">
            Backups contain the whole database and are written to the folder set as <code>BACKUP_PATH</code> on the
            server. The README explains how to restore one.
          </p>
        </Section>

        <Section title="Household">
          <HouseholdForm
            name={household.name}
            payday={household.payday}
            emergencyMonths={household.emergencyMonths}
            canEdit={user.role === "owner"}
          />
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-muted">Main currency</dt>
              <dd className="font-semibold">{household.baseCurrency}</dd>
            </div>
            <div>
              <dt className="text-muted">Time zone</dt>
              <dd className="font-semibold">{household.timezone.replace("_", " ")}</dd>
            </div>
          </dl>
        </Section>

        <Section title="Your account">
          <p className="text-sm text-muted">
            Signed in as <b className="text-ink">{user.email}</b> ({user.role})
          </p>
          <ProfileForm name={user.name} />
          <div className="border-t border-line pt-4">
            <PasswordForm />
          </div>
          <form action={logout} className="border-t border-line pt-4">
            <SubmitButton className="btn-ghost">Sign out</SubmitButton>
          </form>
        </Section>

        <p className="px-1 text-center text-xs text-muted">BudgetBudie {process.env.APP_VERSION ?? "dev"} · MIT licence</p>
      </div>
    </>
  );
}
