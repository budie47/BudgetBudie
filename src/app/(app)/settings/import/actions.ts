"use server";

import { and, eq, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { accounts, categories, transactions } from "@/db/schema";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { parseCsv } from "@/lib/csv";
import { analyseImport, guessMapping, IMPORT_FIELDS, type ImportRow, type Mapping } from "@/lib/import";

// Server actions accept up to 1 MB, so CSV files are capped just under that.
const MAX_BYTES = 900_000;
const MAX_ROWS = 5000;

export type ImportState =
  | {
      error?: string;
      csv?: string;
      fileName?: string;
      headers?: string[];
      mapping?: Mapping;
      defaultAccountId?: string;
      flipSign?: boolean;
      counts?: { ready: number; duplicate: number; error: number; total: number };
      preview?: Omit<ImportRow, "values">[];
    }
  | undefined;

async function readInput({ user, household }: CurrentUser, formData: FormData, remap: boolean) {
  const file = formData.get("file");
  let csv = String(formData.get("csv") ?? "");
  let fileName = String(formData.get("fileName") ?? "");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_BYTES) return { error: "That file is too big. Import up to about 5,000 rows at a time." };
    csv = await file.text();
    fileName = file.name;
  }
  if (!csv.trim()) return { error: "Choose a CSV file." };

  const writable = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.householdId, household.id), or(eq(accounts.ownerId, user.id), eq(accounts.visibility, "household"))));
  const cats = await db
    .select({ id: categories.id, name: categories.name, kind: categories.kind })
    .from(categories)
    .where(and(eq(categories.householdId, household.id), eq(categories.archived, false)));

  // A new file gets its columns guessed; after that the person's choices are used.
  let mapping: Mapping;
  const firstLine = csv.replace(/^﻿/, "").split(/\r?\n/, 1)[0];
  if (remap) {
    mapping = {};
    for (const [field] of IMPORT_FIELDS) {
      const v = String(formData.get(`map_${field}`) ?? "");
      if (v !== "") mapping[field] = Number(v);
    }
  } else {
    mapping = guessMapping(parseCsv(firstLine)[0] ?? [], household.baseCurrency);
  }
  const defaultAccountId = String(formData.get("defaultAccountId") ?? "") || writable.find((a) => a.type !== "loan")?.id || "";
  const flipSign = formData.get("flipSign") === "on";
  const { headers, rows } = await analyseImport({
    csv,
    options: { mapping, defaultAccountId, flipSign },
    householdId: household.id,
    userId: user.id,
    base: household.baseCurrency,
    accounts: writable,
    categories: cats,
  });
  if (rows.length > MAX_ROWS) return { error: `That file has ${rows.length} rows. Import up to ${MAX_ROWS} at a time.` };
  return { csv, fileName, headers, rows, mapping, defaultAccountId, flipSign };
}

export async function previewImport(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const current = await requireUser();
  if (current.user.role === "viewer") return { error: "Viewers can't import entries." };
  const remap = formData.get("step") === "remap";
  const result = await readInput(current, formData, remap);
  if ("error" in result) return { error: result.error };
  const { rows, ...rest } = result;
  const count = (s: ImportRow["status"]) => rows.filter((r) => r.status === s).length;
  return {
    ...rest,
    counts: { ready: count("ready"), duplicate: count("duplicate"), error: count("error"), total: rows.length },
    // Problems first, then the start of the file.
    preview: [...rows.filter((r) => r.status === "error"), ...rows.filter((r) => r.status !== "error")]
      .slice(0, 25)
      .map(({ values: _values, ...r }) => r),
  };
}

export async function commitImport(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const current = await requireUser();
  if (current.user.role === "viewer") return { error: "Viewers can't import entries." };
  const result = await readInput(current, formData, true);
  if ("error" in result) return { error: result.error };
  const includeDuplicates = formData.get("includeDuplicates") === "on";
  const toSave = result.rows.filter((r) => r.values && (r.status === "ready" || (includeDuplicates && r.status === "duplicate")));
  if (!toSave.length) return { error: "There's nothing to import." };
  await db.transaction(async (tx) => {
    for (let i = 0; i < toSave.length; i += 500) {
      await tx.insert(transactions).values(toSave.slice(i, i + 500).map((r) => r.values!));
    }
  });
  revalidatePath("/", "layout");
  redirect(`/settings/import?done=${toSave.length}`);
}
