"use server";

import { z } from "zod";
import { answer } from "@/lib/ask";
import type { AskContext } from "@/lib/ask-parse";
import type { Reply } from "@/lib/ask-words";
import { requireUser } from "@/lib/auth";
import { isValidDate, isValidMonth, todayIn } from "@/lib/dates";

const contextSchema = z
  .object({
    intent: z.enum(["afford", "free", "priorities", "spending", "goals", "debts", "investment", "other"]),
    amount: z.number().positive().max(1e10).nullable(),
    by: z.string().refine((v) => isValidDate(v)).nullable(),
    item: z.string().max(40).nullable(),
    month: z.string().refine((v) => isValidMonth(v)).nullable(),
    debt: z.enum(["card", "car", "house", "ptptn", "personal", "loan"]).nullable(),
  })
  .nullable();

export type AskResult = { ok: true; reply: Reply; context: AskContext } | { ok: false; error: string };

/** Answers one question. The conversation lives only in the browser tab. */
export async function ask(text: string, prev: unknown, lang: unknown): Promise<AskResult> {
  const { user, household } = await requireUser();
  const question = String(text ?? "").trim();
  if (!question) return { ok: false, error: "Type a question first." };
  if (question.length > 300) return { ok: false, error: "Keep the question under 300 characters." };
  const context = contextSchema.safeParse(prev);
  const choice = lang === "en" || lang === "ms" ? lang : "auto";
  const today = todayIn(household.timezone);
  const result = await answer({ user, household, today }, question, context.success ? context.data : null, choice);
  return { ok: true, ...result };
}
