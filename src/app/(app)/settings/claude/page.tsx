import type { Metadata } from "next";
import { headers } from "next/headers";
import { SubmitButton } from "@/components/form-bits";
import { PageHeader } from "@/components/page-header";
import { getApiTokens } from "@/lib/api-tokens";
import { requireUser } from "@/lib/auth";
import { revokeAccessToken } from "./actions";
import { TokenForm } from "./token-form";

export const metadata: Metadata = { title: "Claude access" };

/** The address this page was opened on, so the command works from the same network. */
async function endpoint() {
  if (process.env.APP_URL) return `${process.env.APP_URL.replace(/\/$/, "")}/api/mcp`;
  const h = await headers();
  const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() ?? "http";
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return `${proto}://${host}/api/mcp`;
}

export default async function ClaudeAccessPage() {
  const { user, household } = await requireUser();
  const [tokens, url] = await Promise.all([getApiTokens(user.id), endpoint()]);
  const when = (d: Date) => new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeZone: household.timezone }).format(d);

  return (
    <>
      <PageHeader eyebrow="Settings" title="Claude access" />
      <div className="flex flex-col gap-5">
        <section className="card flex flex-col gap-3 p-5 text-sm">
          <p>
            Let Claude, or another AI assistant that supports MCP, read your BudgetBudie data, so you can ask things like
            &ldquo;how much did we spend on food last month?&rdquo; or &ldquo;which debts are unpaid?&rdquo;.
          </p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-muted">
            <li>
              <b className="text-ink">Read-only.</b> It can&apos;t add, change or delete anything.
            </li>
            <li>
              <b className="text-ink">Only what you can see.</b> Family members&apos; private accounts stay private
              {user.hideSavings ? ", and your savings stay hidden" : ""}.
            </li>
            <li>
              <b className="text-ink">Your data goes to the assistant.</b> What it reads becomes part of your chat with
              it, like anything you paste in.
            </li>
            <li>
              Works from a computer on your home network or Tailscale, for example with Claude Code. Revoke a token
              any time; changing your password revokes them all.
            </li>
          </ul>
          <p className="text-muted">
            Server address: <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs break-all text-ink">{url}</code>
          </p>
        </section>

        <section className="card flex flex-col gap-4 p-5">
          <h2 className="text-lg font-bold">New access token</h2>
          <TokenForm endpoint={url} />
        </section>

        <section className="card flex flex-col gap-1 p-5">
          <h2 className="mb-2 text-lg font-bold">Your tokens</h2>
          {tokens.length ? (
            <ul className="flex flex-col divide-y divide-line">
              {tokens.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{t.name}</span>
                    <span className="block text-sm text-muted">
                      Created {when(t.createdAt)} · {t.lastUsedAt ? `last used ${when(t.lastUsedAt)}` : "never used"}
                    </span>
                  </span>
                  <form action={revokeAccessToken}>
                    <input type="hidden" name="id" value={t.id} />
                    <SubmitButton className="btn-danger" pendingText="Revoking…">
                      Revoke
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No tokens yet.</p>
          )}
        </section>
      </div>
    </>
  );
}
