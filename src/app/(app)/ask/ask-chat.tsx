"use client";

import { AlertTriangle, CheckCircle2, Loader2, MessageCircleQuestion, PiggyBank, SendHorizontal, Sparkles, Trash2, XCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import type { AskContext } from "@/lib/ask-parse";
import type { Reply, ReplyTone } from "@/lib/ask-words";
import { ask } from "./actions";

type LangChoice = "auto" | "en" | "ms";
type Message = { id: number; role: "user"; text: string } | { id: number; role: "bot"; reply: Reply } | { id: number; role: "error"; text: string };
type Saved = { messages: Message[]; context: AskContext | null };

const TONES: Record<ReplyTone, string> = {
  good: "border-accent bg-accent-soft",
  info: "border-line bg-surface",
  warn: "border-warn bg-warn-soft",
  bad: "border-bad bg-bad-soft",
};
const ROW_TONES: Partial<Record<ReplyTone, string>> = { good: "text-accent", warn: "text-warn", bad: "text-bad" };

function ToneIcon({ tone }: { tone: ReplyTone }) {
  const cls = "mt-0.5 shrink-0";
  if (tone === "good") return <CheckCircle2 size={20} className={`${cls} text-accent`} aria-hidden="true" />;
  if (tone === "warn") return <AlertTriangle size={20} className={`${cls} text-warn`} aria-hidden="true" />;
  if (tone === "bad") return <XCircle size={20} className={`${cls} text-bad`} aria-hidden="true" />;
  return <PiggyBank size={20} className={`${cls} text-info`} aria-hidden="true" />;
}

function ReplyCard({ reply, onChip, busy }: { reply: Reply; onChip: (q: string) => void; busy: boolean }) {
  const [showPlain, setShowPlain] = useState(false);
  const lines = showPlain && reply.ai?.plain ? reply.ai.plain.lines : reply.lines;
  return (
    <div className={`flex flex-col gap-2.5 rounded-2xl rounded-tl-sm border p-4 ${TONES[reply.tone]}`}>
      {reply.understood ? <p className="text-xs text-muted">{reply.understood}</p> : null}
      <p className="flex items-start gap-2 font-bold">
        <ToneIcon tone={reply.tone} />
        {reply.title}
      </p>
      {lines.map((line, i) => (
        <p key={i} className="text-sm">
          {line}
        </p>
      ))}
      {reply.rows.length ? (
        <ul className="flex flex-col divide-y divide-line rounded-xl bg-surface/70 px-3 text-sm">
          {reply.rows.map((row, i) => (
            <li key={i} className="flex justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block font-semibold">{row.label}</span>
                {row.note ? <span className={`block ${row.tone ? ROW_TONES[row.tone] : "text-muted"}`}>{row.note}</span> : null}
              </span>
              <span className={`tabular shrink-0 font-semibold whitespace-nowrap ${row.tone ? (ROW_TONES[row.tone] ?? "") : ""}`}>{row.value}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {reply.links.length ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {reply.links.map((l) => (
            <Link key={l.href} href={l.href} className={l.primary ? "btn-primary" : "text-sm font-semibold text-accent"}>
              {l.label}
            </Link>
          ))}
        </div>
      ) : null}
      {reply.chips.length ? <Chips items={reply.chips} onPick={onChip} busy={busy} /> : null}
      {reply.ai ? (
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <Sparkles size={12} aria-hidden="true" />
          {reply.ai.note}
          {reply.ai.plain ? (
            <button type="button" onClick={() => setShowPlain((v) => !v)} aria-pressed={showPlain} className="font-semibold text-accent underline-offset-2 hover:underline">
              {reply.ai.plain.label}
            </button>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

function Chips({ items, onPick, busy }: { items: string[]; onPick: (q: string) => void; busy: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((q) => (
        <button
          key={q}
          type="button"
          disabled={busy}
          onClick={() => onPick(q)}
          className="rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-semibold text-ink transition hover:bg-surface-2 disabled:opacity-60"
        >
          {q}
        </button>
      ))}
    </div>
  );
}

export function AskChat({ userId, suggestions }: { userId: string; suggestions: { en: string[]; ms: string[] } }) {
  const storeKey = `bb-ask-${userId}`;
  const [messages, setMessages] = useState<Message[]>([]);
  const [context, setContext] = useState<AskContext | null>(null);
  const [lang, setLang] = useState<LangChoice>("auto");
  const [text, setText] = useState("");
  const [pending, startTransition] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const loaded = useRef(false);

  // The chat is kept for this tab only, so it's gone when the tab closes.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storeKey) ?? "null") as Saved | null;
      if (saved?.messages) {
        setMessages(saved.messages);
        setContext(saved.context);
      }
      const l = localStorage.getItem("bb-ask-lang");
      if (l === "en" || l === "ms" || l === "auto") setLang(l);
    } catch {
      // Storage can be unavailable (private mode); the chat still works.
    }
    loaded.current = true;
  }, [storeKey]);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      sessionStorage.setItem(storeKey, JSON.stringify({ messages: messages.slice(-40), context } satisfies Saved));
    } catch {}
  }, [messages, context, storeKey]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pending]);

  function chooseLang(l: LangChoice) {
    setLang(l);
    try {
      localStorage.setItem("bb-ask-lang", l);
    } catch {}
  }

  function send(question: string) {
    const q = question.trim();
    if (!q || pending) return;
    const id = Date.now();
    setMessages((m) => [...m, { id, role: "user", text: q }]);
    setText("");
    startTransition(async () => {
      try {
        const res = await ask(q, context, lang);
        if (res.ok) {
          setMessages((m) => [...m, { id: id + 1, role: "bot", reply: res.reply }]);
          setContext(res.context);
        } else {
          setMessages((m) => [...m, { id: id + 1, role: "error", text: res.error }]);
        }
      } catch {
        setMessages((m) => [...m, { id: id + 1, role: "error", text: "Couldn't reach BudgetBudie. Check your connection and try again." }]);
      }
    });
  }

  function clear() {
    setMessages([]);
    setContext(null);
    inputRef.current?.focus();
  }

  const starters = lang === "ms" ? suggestions.ms : suggestions.en;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <fieldset className="flex items-center gap-1 rounded-xl bg-surface-2 p-1 text-sm">
          <legend className="sr-only">Answer in</legend>
          {(
            [
              ["auto", "Auto"],
              ["en", "English"],
              ["ms", "Bahasa Melayu"],
            ] as const
          ).map(([value, label]) => (
            <label
              key={value}
              className={`cursor-pointer rounded-lg px-3 py-1.5 font-semibold has-focus-visible:outline-2 has-focus-visible:outline-accent ${lang === value ? "bg-surface text-ink shadow-sm" : "text-muted"}`}
            >
              <input type="radio" name="ask-lang" value={value} checked={lang === value} onChange={() => chooseLang(value)} className="sr-only" />
              {label}
            </label>
          ))}
        </fieldset>
        {messages.length ? (
          <button type="button" onClick={clear} className="flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink">
            <Trash2 size={15} aria-hidden="true" /> Clear chat
          </button>
        ) : null}
      </div>

      <div className="flex flex-col gap-3" aria-live="polite" aria-busy={pending}>
        {!messages.length ? (
          <div className="card flex flex-col gap-3 p-5">
            <p className="flex items-start gap-2 font-bold">
              <MessageCircleQuestion size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
              Ask about your money in English or Malay
            </p>
            <p className="text-sm text-muted">
              Answers are worked out from your own figures in BudgetBudie, the same way as Can I afford it?. Nothing is saved or sent anywhere,
              and the chat clears when you close this tab. Budgeting help only, not investment advice.
            </p>
            <Chips items={starters} onPick={send} busy={pending} />
          </div>
        ) : null}

        {messages.map((m) =>
          m.role === "user" ? (
            <p key={m.id} className="max-w-[85%] self-end rounded-2xl rounded-tr-sm bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink">
              {m.text}
            </p>
          ) : m.role === "bot" ? (
            <div key={m.id} className="max-w-[95%] self-start sm:max-w-[85%]">
              <ReplyCard reply={m.reply} onChip={send} busy={pending} />
            </div>
          ) : (
            <p key={m.id} role="alert" className="self-start rounded-2xl bg-bad-soft px-4 py-2.5 text-sm font-medium text-bad">
              {m.text}
            </p>
          ),
        )}
        {pending ? (
          <p className="flex items-center gap-2 self-start text-sm text-muted">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Working it out…
          </p>
        ) : null}
        <div ref={endRef} className="h-px scroll-mb-[150px] md:scroll-mb-24" />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10 flex gap-2 rounded-2xl border border-line bg-surface p-2 shadow-lg md:bottom-4"
      >
        <label htmlFor="ask-input" className="sr-only">
          Your question
        </label>
        <input
          id="ask-input"
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={300}
          autoComplete="off"
          enterKeyHint="send"
          placeholder='e.g. "boleh ke beli PS5 RM2.4k hujung tahun?"'
          className="min-w-0 flex-1 bg-transparent px-2 text-[15px] outline-none placeholder:text-muted"
        />
        <button type="submit" disabled={pending || !text.trim()} className="btn-primary px-3" aria-label="Ask">
          <SendHorizontal size={18} aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
