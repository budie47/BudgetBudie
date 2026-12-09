// Phase 2 benchmark: how well does a small local model (llama.cpp server) do the two jobs the
// Ask page would give it? 1) turn a question into JSON, 2) word an answer from the engine's facts
// without inventing numbers. Nothing here touches BudgetBudie's data.
//
//   node bench/llm/run.mjs --url http://127.0.0.1:8089 --label qwen3-4b [--only parse|words] [--limit N]
//
// Results are printed and saved to bench/llm/results/<label>.json.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const url = arg("url", "http://127.0.0.1:8089");
const label = arg("label", "model");
const only = arg("only", "");
const limit = Number(arg("limit", "0")) || Infinity;

const questions = JSON.parse(readFileSync(join(here, "questions.json"), "utf8")).slice(0, limit);
const scenarios = JSON.parse(readFileSync(join(here, "scenarios.json"), "utf8")).slice(0, limit);

const INTENTS = ["afford", "priorities", "spending", "goals", "debts", "investment", "other"];

const PARSE_PROMPT = `You turn a family budgeting question into JSON. Today is Wednesday 9 December 2026 in Malaysia. Questions can be in English, Malay or a mix of both.

intent:
- afford: can I afford or buy something, or how much to save for it
- priorities: what to pay or do first with money, which debt to clear first
- spending: where the money went, what to cut, spending this month or last month
- goals: savings goals or emergency fund progress
- debts: a loan or card balance, or when a debt will be paid off
- investment: investing, ASB, stocks, gold, crypto, unit trusts
- other: anything else

amount: the price in ringgit as a plain number (3.5k = 3500, 2 ribu = 2000, seribu lima ratus = 1500), or null if no price is given.

by: the date it is wanted by as YYYY-MM-DD, or null if no time is given.
- "this month", "hujung bulan ni", "next week" = 2026-12-31
- "end of the year", "hujung tahun" = 2026-12-31
- "next month", "bulan depan" = 2027-01-31
- a month name = the last day of its next occurrence
- "in N months" = the last day of the month N months from now
- "Raya" = 2027-03-10 (Hari Raya Aidilfitri), "CNY" = 2027-02-06 (Chinese New Year)

item: what they want to buy in a few words, or null.`;

const PARSE_SCHEMA = {
  type: "object",
  properties: {
    intent: { type: "string", enum: INTENTS },
    item: { type: ["string", "null"] },
    amount: { type: ["number", "null"] },
    by: { anyOf: [{ type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" }, { type: "null" }] },
  },
  required: ["intent", "item", "amount", "by"],
  additionalProperties: false,
};

const wordsPrompt = (lang) =>
  `You are BudgetBudie's helper. You get a family's question, the correct PLAIN ANSWER and the FACTS behind it.
Rewrite the plain answer as a short, friendly reply in ${lang === "ms" ? "Bahasa Melayu" : "English"}: 2 or 3 sentences.
Keep its meaning. Copy every amount and date exactly as written. Never add new numbers: no sums, differences or percentages.
No greeting, no bullet points, no investment advice.`;

// Rough language check: a Malay answer should be mostly Malay words.
const EN_WORDS = new Set("the you your is are and to of can will would have has with this that it for be".split(" "));
const MS_WORDS = new Set("anda awak saya boleh dan untuk ini itu dengan akan ada yang di ke dari bulan sebulan lagi perlu masih tidak belum".split(" "));
function wrongLanguage(text, lang) {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const en = words.filter((w) => EN_WORDS.has(w)).length;
  const ms = words.filter((w) => MS_WORDS.has(w)).length;
  return lang === "ms" ? en > ms : ms > en;
}

async function chat(messages, extra = {}) {
  const started = performance.now();
  const res = await fetch(`${url}/v1/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      messages,
      temperature: 0,
      seed: 7,
      max_tokens: 300,
      chat_template_kwargs: { enable_thinking: false },
      ...extra,
    }),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  const body = await res.json();
  const ms = performance.now() - started;
  const text = body.choices[0].message.content ?? "";
  const t = body.timings ?? {};
  return {
    text,
    ms,
    promptTokens: t.prompt_n,
    promptMs: t.prompt_ms,
    genTokens: t.predicted_n,
    genPerSec: t.predicted_per_second,
  };
}

function scoreParse(got, expect) {
  const problems = [];
  if (got.intent !== expect.intent) problems.push(`intent ${got.intent} ≠ ${expect.intent}`);
  if (expect.intent === "afford") {
    const want = expect.amount ?? null;
    if ((got.amount ?? null) !== want) problems.push(`amount ${got.amount} ≠ ${want}`);
    const month = got.by ? String(got.by).slice(0, 7) : null;
    if (month !== (expect.by ?? null)) problems.push(`by ${got.by} ≠ ${expect.by}`);
  }
  return problems;
}

/** Numbers as people write them: "RM 2,340.50", "1.2k", "15%", "28". */
function numbersIn(text) {
  const out = [];
  for (const m of String(text).matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k\b)?/gi)) {
    let n = Number(m[1].replace(/,/g, ""));
    if (m[2]) n *= 1000;
    if (Number.isFinite(n)) out.push({ raw: m[0].trim(), n });
  }
  return out;
}

function invented(answer, facts) {
  const allowed = numbersIn(JSON.stringify(facts)).map((x) => x.n);
  return numbersIn(answer).filter(({ n }) => !allowed.some((a) => Math.abs(a - n) <= 0.5));
}

const stats = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return { avg: s.reduce((a, b) => a + b, 0) / s.length, p50: s[Math.floor(s.length / 2)], max: s.at(-1) };
};
const sec = (ms) => `${(ms / 1000).toFixed(1)}s`;

async function main() {
  const props = await fetch(`${url}/props`).then((r) => r.json()).catch(() => ({}));
  console.log(`# ${label} (${props.model_path ?? "unknown model"})`);
  await chat([{ role: "user", content: "Say ok." }], { max_tokens: 5 }); // warm up

  const result = { label, model: props.model_path, at: new Date().toISOString(), parse: [], words: [] };

  if (only !== "words") {
    for (const q of questions) {
      const r = await chat(
        [
          { role: "system", content: PARSE_PROMPT },
          { role: "user", content: q.text },
        ],
        { response_format: { type: "json_schema", json_schema: { name: "question", schema: PARSE_SCHEMA } }, max_tokens: 120 },
      );
      let got;
      try {
        got = JSON.parse(r.text);
      } catch {
        got = { intent: "(bad json)" };
      }
      const problems = scoreParse(got, q.expect);
      result.parse.push({ id: q.id, lang: q.lang, text: q.text, got, problems, ms: r.ms });
      console.log(`${problems.length ? "✗" : "✓"} ${q.id} ${sec(r.ms).padStart(6)}  ${JSON.stringify(got)}${problems.length ? "  ← " + problems.join("; ") : ""}`);
    }
  }

  if (only !== "parse") {
    for (const s of scenarios) {
      for (const lang of ["en", "ms"]) {
        const r = await chat([
          { role: "system", content: wordsPrompt(lang) },
          { role: "user", content: `Question: ${s.question}\n\nPLAIN ANSWER:\n${s.plain}\n\nFACTS:\n${JSON.stringify(s.facts, null, 2)}` },
        ]);
        const bad = invented(r.text, s.facts);
        const lang_ = wrongLanguage(r.text, lang);
        const ok = !bad.length && !lang_;
        result.words.push({ id: s.id, lang, text: r.text, ok, wrongLanguage: lang_, invented: bad.map((b) => b.raw), ms: r.ms, genPerSec: r.genPerSec, promptTokens: r.promptTokens, genTokens: r.genTokens });
        console.log(`\n${ok ? "✓" : "✗"} ${s.id}/${lang} ${sec(r.ms)} (${r.promptTokens} in, ${r.genTokens} out, ${r.genPerSec?.toFixed(1)} tok/s)${bad.length ? "  invented: " + bad.map((b) => b.raw).join(", ") : ""}${lang_ ? "  wrong language" : ""}\n  ${r.text.replace(/\n+/g, " ")}`);
      }
    }
  }

  const ok = result.parse.filter((p) => !p.problems.length).length;
  const byLang = {};
  for (const p of result.parse) {
    byLang[p.lang] ??= [0, 0];
    byLang[p.lang][1]++;
    if (!p.problems.length) byLang[p.lang][0]++;
  }
  const parseMs = stats(result.parse.map((p) => p.ms));
  const wordsMs = stats(result.words.map((w) => w.ms));
  const clean = result.words.filter((w) => w.ok).length;
  result.summary = {
    parseCorrect: `${ok}/${result.parse.length}`,
    byLang: Object.fromEntries(Object.entries(byLang).map(([k, [a, b]]) => [k, `${a}/${b}`])),
    parseSeconds: parseMs && { avg: +(parseMs.avg / 1000).toFixed(1), max: +(parseMs.max / 1000).toFixed(1) },
    wordsClean: `${clean}/${result.words.length}`,
    wordsSeconds: wordsMs && { avg: +(wordsMs.avg / 1000).toFixed(1), max: +(wordsMs.max / 1000).toFixed(1) },
    genPerSec: stats(result.words.map((w) => w.genPerSec ?? 0))?.avg?.toFixed(1),
  };
  console.log("\nSUMMARY", JSON.stringify(result.summary));
  mkdirSync(join(here, "results"), { recursive: true });
  writeFileSync(join(here, "results", `${label}.json`), JSON.stringify(result, null, 2) + "\n");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
