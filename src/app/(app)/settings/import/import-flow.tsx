"use client";

import { Upload } from "lucide-react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { SubmitButton } from "@/components/form-bits";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { commitImport, previewImport, type ImportState } from "./actions";

type Field = readonly [string, string];

function Working() {
  const { pending } = useFormStatus();
  return pending ? (
    <p role="status" className="text-sm font-medium text-muted">
      Working…
    </p>
  ) : null;
}

const STATUS = {
  ready: "bg-accent-soft text-accent",
  duplicate: "bg-surface-2 text-muted",
  error: "bg-bad-soft text-bad",
} as const;

export function ImportFlow({
  accounts,
  fields,
}: {
  accounts: { id: string; name: string; currency: string }[];
  fields: readonly Field[];
}) {
  const [preview, previewAction] = useActionState<ImportState, FormData>(previewImport, undefined);
  const [commit, commitAction] = useActionState<ImportState, FormData>(commitImport, undefined);
  const error = commit?.error ?? preview?.error;

  if (!preview?.csv) {
    return (
      <form action={previewAction} className="card flex flex-col gap-4 p-5">
        {error ? (
          <p role="alert" className="rounded-xl bg-bad-soft px-3.5 py-2.5 text-sm font-medium text-bad">
            {error}
          </p>
        ) : null}
        <div>
          <label htmlFor="file" className="field-label">
            CSV file
          </label>
          <input id="file" name="file" type="file" accept=".csv,text/csv,text/plain" className="input" required />
          <p className="mt-1.5 text-sm text-muted">
            A statement downloaded from your bank&apos;s website, a spreadsheet saved as CSV, or a BudgetBudie export. Nothing is
            saved until you check the preview.
          </p>
        </div>
        <div>
          <label htmlFor="defaultAccountId" className="field-label">
            Account for rows that don&apos;t name one
          </label>
          <select id="defaultAccountId" name="defaultAccountId" className="input">
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <SubmitButton pendingText="Reading…" className="btn-primary self-start">
          <Upload size={16} aria-hidden="true" /> Preview
        </SubmitButton>
      </form>
    );
  }

  const counts = preview.counts!;
  const headers = preview.headers ?? [];
  return (
    <form className="flex flex-col gap-5">
      <input type="hidden" name="csv" value={preview.csv} />
      <input type="hidden" name="fileName" value={preview.fileName ?? ""} />
      <input type="hidden" name="step" value="remap" />
      {error ? (
        <p role="alert" className="rounded-xl bg-bad-soft px-3.5 py-2.5 text-sm font-medium text-bad">
          {error}
        </p>
      ) : null}

      <section className="card flex flex-col gap-3 p-5">
        <h2 className="font-sans text-base font-bold">{preview.fileName || "Your file"}</h2>
        <p className="text-sm">
          <b className="text-accent">{counts.ready} ready</b> · {counts.duplicate} already in BudgetBudie ·{" "}
          <span className={counts.error ? "font-semibold text-bad" : ""}>{counts.error} with problems</span> · {counts.total} rows
        </p>
        <ul className="flex flex-col divide-y divide-line text-sm">
          {preview.preview!.map((r) => (
            <li key={r.line} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2">
              <span className="min-w-0">
                <span className="text-muted">Row {r.line} · </span>
                {r.date ? formatDate(r.date) : ""} {r.merchant ? `· ${r.merchant}` : ""} {r.account ? `· ${r.account}` : ""}
                {r.category ? ` · ${r.category}` : ""}
                {r.message ? <span className={`block text-xs ${r.status === "error" ? "text-bad" : "text-muted"}`}>{r.message}</span> : null}
              </span>
              <span className="flex items-center gap-2">
                {r.amount ? (
                  <span className={`tabular font-semibold ${r.type === "income" ? "text-accent" : ""}`}>
                    {r.type === "income" ? "+" : r.type === "expense" ? "−" : ""}
                    {formatMoney(r.amount, r.currency ?? "MYR")}
                  </span>
                ) : null}
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS[r.status]}`}>
                  {r.status === "ready" ? (r.type === "transfer" ? "Transfer" : "Ready") : r.status === "duplicate" ? "Skip" : "Problem"}
                </span>
              </span>
            </li>
          ))}
        </ul>
        {counts.total > preview.preview!.length ? (
          <p className="text-xs text-muted">Showing {preview.preview!.length} of {counts.total} rows, problems first.</p>
        ) : null}
      </section>

      <section className="card flex flex-col gap-3 p-5">
        <h2 className="font-sans text-base font-bold">Columns</h2>
        <p className="text-sm text-muted">
          BudgetBudie guessed which column is which. Fix any that are wrong, then update the preview. Use Amount for one column
          of plus and minus amounts, or Money out and Money in for separate columns.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map(([field, label]) => (
            <div key={field}>
              <label htmlFor={`map_${field}`} className="field-label">
                {label}
              </label>
              <select id={`map_${field}`} name={`map_${field}`} className="input py-2" defaultValue={preview.mapping?.[field as keyof typeof preview.mapping] ?? ""}>
                <option value="">Not in this file</option>
                {headers.map((h, i) => (
                  <option key={i} value={i}>
                    {h || `Column ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
        <div>
          <label htmlFor="defaultAccountId2" className="field-label">
            Account for rows that don&apos;t name one
          </label>
          <select id="defaultAccountId2" name="defaultAccountId" className="input" defaultValue={preview.defaultAccountId}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="flipSign" defaultChecked={preview.flipSign} className="mt-0.5 size-4 accent-[var(--accent)]" />
          <span>Spending is shown as positive amounts in this file</span>
        </label>
        <button type="submit" formAction={previewAction} className="btn-ghost self-start">
          Update preview
        </button>
      </section>

      <section className="card flex flex-col gap-3 p-5">
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="includeDuplicates" className="mt-0.5 size-4 accent-[var(--accent)]" />
          <span>Import rows that look like they&apos;re already in BudgetBudie too</span>
        </label>
        <p className="text-sm text-muted">
          Imported entries are added as yours, private unless their account is shared. Rows with problems are left out.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" formAction={commitAction} className="btn-primary" disabled={!counts.ready && !counts.duplicate}>
            Import {counts.ready} {counts.ready === 1 ? "entry" : "entries"}
          </button>
          <a href="/settings/import" className="btn-ghost">
            Start again
          </a>
        </div>
        <Working />
      </section>
    </form>
  );
}
