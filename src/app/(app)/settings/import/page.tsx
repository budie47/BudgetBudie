import { and, eq, or } from "drizzle-orm";
import { Download } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { canWrite, requireUser } from "@/lib/auth";
import { IMPORT_FIELDS } from "@/lib/import";
import { ImportFlow } from "./import-flow";

export const metadata: Metadata = { title: "Import and export" };

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const { user, household } = await requireUser();
  const { done } = await searchParams;
  const rows = await db
    .select({ id: accounts.id, name: accounts.name, currency: accounts.currency, type: accounts.type })
    .from(accounts)
    .where(
      and(eq(accounts.householdId, household.id), eq(accounts.archived, false), or(eq(accounts.ownerId, user.id), eq(accounts.visibility, "household"))),
    );
  if (!rows.length && canWrite(user)) redirect("/accounts/new");

  return (
    <>
      <PageHeader eyebrow="Settings" title="Import and export" />
      <section className="card mb-6 flex flex-col gap-3 p-5">
        <h2 className="font-sans text-base font-bold">Export</h2>
        <p className="text-sm text-muted">
          Download every entry you can see as a CSV file for Excel, Google Sheets or your own records. The file can be imported
          back into BudgetBudie.
        </p>
        <a href="/api/export" className="btn-ghost self-start" download>
          <Download size={16} aria-hidden="true" /> Download all entries
        </a>
      </section>
      {canWrite(user) ? (
        <section>
          <h2 className="mb-3 px-1 text-lg font-bold">Import</h2>
          {done ? (
            <p role="status" className="mb-4 rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent">
              Imported {done} {done === "1" ? "entry" : "entries"}. They&apos;re in Activity now.
            </p>
          ) : null}
          <ImportFlow
            accounts={rows.filter((a) => a.type !== "loan").map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
            fields={IMPORT_FIELDS}
          />
        </section>
      ) : null}
    </>
  );
}
