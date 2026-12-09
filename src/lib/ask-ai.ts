import "server-only";
import { ApiError, GoogleGenAI, ThinkingLevel } from "@google/genai";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiUsage } from "@/db/schema";
import { checkRead, checkWording, READ_SCHEMA, readInstructions, WORD_SCHEMA, wordInput, wordInstructions, wordSource, type WordRow } from "./ask-ai-check";
import type { AskContext, Lang, Parsed } from "./ask-parse";

// Lets Ask use Google Gemini, when the server owner turns it on, for the two
// jobs in ask-ai-check.ts. Off by default. If it's off, out of calls for the
// month, slow or failing, Ask quietly answers with the plain rules instead.

export type AiSettings = {
  provider: "gemini";
  model: string;
  reword: boolean;
  limit: number;
  thinking: ThinkingLevel | null;
};

const THINKING: Record<string, ThinkingLevel> = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
};

/** The server's AI settings, or null when it's off. The API key itself never leaves this file. */
export function aiSettings(): AiSettings | null {
  if (process.env.ASK_AI?.trim().toLowerCase() !== "gemini" || !process.env.GEMINI_API_KEY?.trim()) return null;
  const limit = Number.parseInt(process.env.ASK_AI_MONTHLY_LIMIT ?? "", 10);
  return {
    provider: "gemini",
    model: process.env.ASK_AI_MODEL?.trim() || "gemini-3.5-flash-lite",
    reword: process.env.ASK_AI_REWORD?.trim().toLowerCase() === "on",
    limit: Number.isFinite(limit) && limit >= 0 ? limit : 1000,
    thinking: THINKING[process.env.ASK_AI_THINKING?.trim().toLowerCase() ?? ""] ?? null,
  };
}

let client: GoogleGenAI | null = null;
function gemini(): GoogleGenAI {
  client ??= new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY!.trim(),
    httpOptions: {
      timeout: 12_000,
      retryOptions: { attempts: 2 },
      // Only for tests against a stand-in server.
      ...(process.env.ASK_AI_BASE_URL ? { baseUrl: process.env.ASK_AI_BASE_URL } : {}),
    },
  });
  return client;
}

/** Counts one call against the month, unless the limit is reached. */
async function reserve(month: string, limit: number): Promise<boolean> {
  if (limit <= 0) return false;
  const rows = await db
    .insert(aiUsage)
    .values({ month, requests: 1 })
    .onConflictDoUpdate({
      target: aiUsage.month,
      set: { requests: sql`${aiUsage.requests} + 1`, updatedAt: new Date() },
      setWhere: sql`${aiUsage.requests} < ${limit}`,
    })
    .returning({ requests: aiUsage.requests });
  return rows.length > 0;
}

async function callJson(s: AiSettings, month: string, system: string, input: string, schema: object, maxTokens: number): Promise<unknown> {
  if (!(await reserve(month, s.limit))) return null;
  try {
    const res = await gemini().models.generateContent({
      model: s.model,
      contents: input,
      config: {
        systemInstruction: system,
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        maxOutputTokens: maxTokens,
        abortSignal: AbortSignal.timeout(15_000),
        ...(s.thinking ? { thinkingConfig: { thinkingLevel: s.thinking } } : {}),
      },
    });
    const u = res.usageMetadata;
    await db
      .update(aiUsage)
      .set({
        inputTokens: sql`${aiUsage.inputTokens} + ${u?.promptTokenCount ?? 0}`,
        outputTokens: sql`${aiUsage.outputTokens} + ${(u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0)}`,
      })
      .where(eq(aiUsage.month, month));
    const text = res.text;
    return text ? JSON.parse(text) : null;
  } catch (e) {
    // Only the kind of failure is logged: never the key, the question or the answer.
    const why = e instanceof ApiError ? `HTTP ${e.status}` : e instanceof Error ? e.name : "unknown error";
    console.warn(`Ask: Gemini call failed (${why}); answered without it.`);
    return null;
  }
}

/** Reads a question the rules couldn't. Only the question (and the last reading, for follow-ups) is sent. */
export async function aiRead(
  s: AiSettings,
  o: { question: string; today: string; currency: string; prev: AskContext | null },
): Promise<Parsed | null> {
  const raw = await callJson(s, o.today.slice(0, 7), readInstructions(o), o.question, READ_SCHEMA, 1024);
  return raw === null ? null : checkRead(raw, o);
}

/** Rewords an answer into a reply. Sends the question and the answer's title, lines and detail rows. */
export async function aiWord(
  s: AiSettings,
  o: { question: string; today: string; title: string; lines: string[]; rows: WordRow[]; lang: Lang },
): Promise<string[] | null> {
  const raw = await callJson(s, o.today.slice(0, 7), wordInstructions(o.lang), wordInput(o), WORD_SCHEMA, 2048);
  if (raw === null) return null;
  const checked = checkWording(raw, { source: wordSource(o), lang: o.lang, maxLines: 3 });
  if ("reason" in checked) {
    console.warn(`Ask: Gemini wording not used (${checked.reason}); showed the plain answer.`);
    return null;
  }
  return checked.lines;
}

/** This month's calls, for the Settings page. */
export async function aiUsageFor(month: string) {
  const [row] = await db.select().from(aiUsage).where(eq(aiUsage.month, month));
  return { requests: row?.requests ?? 0, inputTokens: row?.inputTokens ?? 0, outputTokens: row?.outputTokens ?? 0 };
}
