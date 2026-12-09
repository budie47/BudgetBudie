import { AlertTriangle, CheckCircle2, CircleDashed, CircleDot, MessageCircleQuestion, PiggyBank, XCircle } from "lucide-react";
import Link from "next/link";
import type { Affordability, AdvisorInputs, PriorityStep, Snapshot } from "@/lib/advisor-math";
import { formatDate, formatDayMonth, formatMonth } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

/** Formats an estimate (a float) as money. */
export function moneyOf(currency: string) {
  return (n: number, whole = false) => formatMoney((whole ? Math.round(n) : Math.round(n * 100) / 100).toFixed(2), currency);
}

const ORDINAL = (d: number) => (d === 31 ? "last day" : `${d}${d % 10 === 1 && d !== 11 ? "st" : d % 10 === 2 && d !== 12 ? "nd" : d % 10 === 3 && d !== 13 ? "rd" : "th"}`);

export function paydayText(p: Snapshot["payday"]) {
  const source =
    p.source === "setting" ? "set in Settings" : p.source === "salary" ? "from your repeating salary" : "no payday set, so the month end is used";
  return `${ORDINAL(p.day)} of the month (${source})`;
}

/** How sure the numbers are, in a sentence. */
export function basisText(s: Snapshot) {
  switch (s.basis) {
    case "history":
      return `Based on your last ${s.monthsOfHistory} full months, ignoring the highest and lowest once there are five or more.`;
    case "recent":
      return `There ${s.monthsOfHistory === 1 ? "is 1 full month" : `are ${s.monthsOfHistory} full months`} of entries so far, so this uses your repeating bills plus your day-to-day spending over the last ${s.observedDays} days. It gets more accurate after 3 full months.`;
    case "bills":
      return "There are too few entries yet, so this uses only your repeating bills and income. Day-to-day spending isn't counted, so treat it as optimistic.";
    default:
      return "There isn't enough to work from yet.";
  }
}

const STEP_TITLES: Record<PriorityStep["key"], (s: Snapshot) => string> = {
  overdue: () => "Pay what's overdue",
  starter_fund: () => "Starter emergency fund: one month of essentials",
  cards: () => "Clear credit card balances",
  full_fund: (s) => `Full emergency fund: ${s.emergency.months} months of essentials`,
  goals: () => "Catch up on goals behind schedule",
  rest: () => "Extra loan payments, new goals and the things you want",
};

function StepIcon({ status, current }: { status: PriorityStep["status"]; current: boolean }) {
  if (status === "done") return <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />;
  if (status === "unknown") return <CircleDashed size={20} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />;
  return <CircleDot size={20} className={`mt-0.5 shrink-0 ${current ? "text-warn" : "text-muted"}`} aria-hidden="true" />;
}

function stepDetail(step: PriorityStep, s: Snapshot, money: ReturnType<typeof moneyOf>, hideSavings: boolean): React.ReactNode {
  const fundSource =
    s.emergency.source === "goal"
      ? ` in ${s.emergency.name}`
      : s.emergency.source === "savings"
        ? " in your savings accounts (no goal is marked as the emergency fund)"
        : "";
  switch (step.key) {
    case "overdue":
      return step.status === "done" ? "Nothing overdue." : `${money(step.amount ?? 0)} overdue.`;
    case "starter_fund":
    case "full_fund":
      if (step.status === "unknown") {
        if (!step.target) return "Not enough entries yet to size it.";
        return (
          <>
            Target {money(step.target, true)}. {hideSavings ? "Your savings are hidden, so set " : "Set "}
            <Link
              href={`/goals/new?${new URLSearchParams({ name: "Emergency fund", target: Math.round(s.emergency.fullTarget).toFixed(2), emergency: "1" })}`}
              className="font-semibold text-accent"
            >
              up an emergency fund goal
            </Link>
            , or tick &ldquo;This is my emergency fund&rdquo; on an existing goal, to track it.
          </>
        );
      }
      return step.status === "done"
        ? `${money(s.emergency.saved ?? 0, true)} saved${fundSource}, target ${money(step.target ?? 0, true)}.`
        : `${money(step.amount ?? 0, true)} to go: ${money(s.emergency.saved ?? 0, true)} of ${money(step.target ?? 0, true)} saved${fundSource}.`;
    case "cards":
      return step.status === "done"
        ? "No card balances."
        : `${money(step.amount ?? 0)} owed. Pay above the minimum, highest interest first. If you already pay in full every month, keep doing that.`;
    case "goals":
      return step.status === "done" ? "All goals are on track." : "These need more each month to reach their date.";
    case "rest":
      return "Once the steps above are done, spare money can go here.";
  }
}

/** The priority list, with the current step highlighted. */
export function PriorityList({
  steps,
  snapshot,
  currency,
  hideSavings,
}: {
  steps: PriorityStep[];
  snapshot: Snapshot;
  currency: string;
  hideSavings: boolean;
}) {
  const money = moneyOf(currency);
  const current = steps.find((s) => s.status !== "done")?.key;
  return (
    <ol className="flex flex-col divide-y divide-line">
      {steps.map((step, i) => (
        <li key={step.key} className={`flex gap-3 py-3 ${step.key === current ? "" : step.status === "done" ? "opacity-75" : ""}`}>
          <StepIcon status={step.status} current={step.key === current} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              <span className="sr-only">
                Step {i + 1}, {step.status === "done" ? "done" : step.status === "unknown" ? "needs information" : "to do"}:{" "}
              </span>
              {STEP_TITLES[step.key](snapshot)}
              {step.key === current ? (
                <span className="ml-2 rounded-full bg-warn-soft px-2 py-0.5 align-middle text-xs font-bold text-warn">Now</span>
              ) : null}
            </p>
            <p className="text-sm text-muted">{stepDetail(step, snapshot, money, hideSavings)}</p>
            {step.items.length && step.status !== "done" ? (
              <ul className="mt-1.5 flex flex-col gap-1 text-sm">
                {step.items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate">
                      {item.name}
                      {item.note ? <span className="text-muted"> · {item.note}</span> : null}
                    </span>
                    <span className="tabular shrink-0 font-semibold whitespace-nowrap">
                      {formatMoney((Math.round(item.amount * 100) / 100).toFixed(2), item.currency ?? currency)}
                      {step.key === "goals" ? <span className="font-normal text-muted"> a month</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The figures behind the answer, so nothing is a black box. */
export function HowWorkedOut({ snapshot: s, inputs, currency }: { snapshot: Snapshot; inputs: AdvisorInputs; currency: string }) {
  const money = moneyOf(currency);
  const row = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-3 py-1.5 ${strong ? "font-bold" : ""}`}>
      <dt className={strong ? "" : "text-muted"}>{label}</dt>
      <dd className="tabular shrink-0 whitespace-nowrap">{value}</dd>
    </div>
  );
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="text-muted">{basisText(s)}</p>
      <div>
        <h3 className="mb-1 font-sans text-xs font-bold tracking-wider text-muted uppercase">A typical month</h3>
        <dl className="divide-y divide-line">
          {row("Income", money(s.income))}
          {row("Spending (yearly bills spread out)", `− ${money(s.spending)}`)}
          {s.loanPayments ? row("Loan instalments", `− ${money(s.loanPayments)}`) : null}
          {s.regularSaving ? row("Regular saving", `− ${money(s.regularSaving)}`) : null}
          {row("Free each month", money(s.free), true)}
        </dl>
      </div>
      <div>
        <h3 className="mb-1 font-sans text-xs font-bold tracking-wider text-muted uppercase">
          Until payday ({formatDayMonth(s.payday.next)}, {s.daysToPayday} day{s.daysToPayday === 1 ? "" : "s"})
        </h3>
        <dl className="divide-y divide-line">
          {row("Bank, cash and e-wallets", money(s.everyday))}
          {row("Bills and payments due before payday", `− ${money(s.dueBeforePayday)}`)}
          {row("Day-to-day spending until payday", `− ${money(s.livingToPayday)}`)}
          {row("Free to spend now", money(s.availableNow), true)}
        </dl>
        {inputs.dueBeforePayday.length ? (
          <details className="mt-1">
            <summary className="cursor-pointer text-muted">What&apos;s due before payday</summary>
            <ul className="mt-1 flex flex-col gap-0.5">
              {inputs.dueBeforePayday.map((d, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">
                    {formatDayMonth(d.date)} · {d.name}
                  </span>
                  <span className="tabular shrink-0 whitespace-nowrap">{money(d.amount)}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
      <p className="text-muted">
        Payday: {paydayText(s.payday)}. Essentials (essential categories, bills and loan instalments) come to about{" "}
        {money(s.essentials, true)} a month.{" "}
        <Link href="/settings" className="font-semibold text-accent">
          Payday and emergency fund settings
        </Link>{" "}
        ·{" "}
        <Link href="/settings/categories" className="font-semibold text-accent">
          Essential categories
        </Link>
      </p>
    </div>
  );
}

type Tone = "good" | "info" | "warn" | "bad";
const TONES: Record<Tone, string> = {
  good: "border-accent bg-accent-soft",
  info: "border-info bg-info-soft",
  warn: "border-warn bg-warn-soft",
  bad: "border-bad bg-bad-soft",
};

/** The answer to "Can I afford it?". */
export function AffordAnswer({
  result: r,
  snapshot: s,
  steps,
  currency,
  what,
  canAddGoal,
  hideSavings,
}: {
  result: Affordability;
  snapshot: Snapshot;
  steps: PriorityStep[];
  currency: string;
  what: string;
  canAddGoal: boolean;
  hideSavings: boolean;
}) {
  const money = moneyOf(currency);
  const free = money(Math.max(0, s.free), true);
  const payday = formatDayMonth(s.payday.next);
  const by = r.byDate ? formatDate(r.byDate) : "";
  const label = what || money(r.price);

  let tone: Tone = "info";
  let headline = "";
  let body: React.ReactNode = null;
  switch (r.verdict) {
    case "yes_now":
      tone = "good";
      headline = "Yes, you can buy it now";
      body = `After paying ${money(r.price)}, you'd still have about ${money(r.leftAfter ?? 0, true)} once your bills and day-to-day spending until payday (${payday}) are covered.`;
      break;
    case "yes_savings":
      tone = "good";
      headline = "Yes, using some savings";
      body = `About ${money(r.fromSavings ?? 0, true)} would come from savings. Your savings would still cover your emergency fund of ${money(s.emergency.fullTarget, true)}.`;
      break;
    case "save_up":
      headline = `Save ${money(r.perMonth ?? 0, true)} a month for ${r.months} month${r.months === 1 ? "" : "s"}`;
      body = `Put ${money(r.perMonth ?? 0, true)} aside from each salary and you'll have it in ${formatMonth(r.readyMonth!)}. You have about ${free} free each month.`;
      break;
    case "save_by_date":
      tone = "good";
      headline = `Yes, by ${by}: save ${money(r.perMonth ?? 0, true)} a month`;
      body = `That's ${r.paydaysLeft} payday${r.paydaysLeft === 1 ? "" : "s"}. You have about ${free} free each month, so it fits.`;
      break;
    case "short_by_date":
      tone = "warn";
      headline = `Not by ${by} at your current pace`;
      body =
        r.paydaysLeft === 0
          ? `Your next payday (${payday}) is after that date, and your everyday money only covers about ${money(Math.max(0, s.availableNow), true)} of it.`
          : `You'd need ${money(r.perMonth ?? 0, true)} a month, but about ${free} is free each month: ${money(r.extraPerMonth ?? 0, true)} a month short.`;
      break;
    case "not_realistic":
      tone = "bad";
      headline = "Not realistic right now";
      body =
        s.free <= 0
          ? `Your typical spending, loan instalments and regular saving use all of your income (${money(s.free, true)} a month left), so there's nothing to save from yet.`
          : `At about ${free} a month it would take ${r.earliest?.months} months, over two years.`;
      break;
    case "no_data":
      headline = "Not enough to go on yet";
      body = "Add your income and spending, or set up your salary and bills as repeating bills, and this can be worked out.";
      break;
  }

  const overdue = steps.find((x) => x.key === "overdue" && x.status === "todo");
  const cards = steps.find((x) => x.key === "cards" && x.status === "todo");
  const fundGap = steps.find((x) => x.key === "starter_fund" && x.status === "todo");
  const saving = ["save_up", "save_by_date", "short_by_date"].includes(r.verdict);
  const goalDate = r.byDate ?? (r.readyMonth ? `${r.readyMonth}-28` : r.earliest ? `${r.earliest.readyMonth}-28` : "");
  const goalHref = `/goals/new?${new URLSearchParams({ name: what || "Saving up", target: r.price.toFixed(2), ...(goalDate ? { date: goalDate } : {}) })}`;

  return (
    <section className={`flex flex-col gap-3 rounded-2xl border p-5 ${TONES[tone]}`} aria-live="polite">
      <p className="text-sm text-muted">{label}</p>
      <h2 className="flex items-start gap-2 text-xl font-bold">
        {tone === "good" ? (
          <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
        ) : tone === "bad" ? (
          <XCircle size={22} className="mt-0.5 shrink-0 text-bad" aria-hidden="true" />
        ) : tone === "warn" ? (
          <AlertTriangle size={22} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" />
        ) : (
          <PiggyBank size={22} className="mt-0.5 shrink-0 text-info" aria-hidden="true" />
        )}
        {headline}
      </h2>
      <p className="text-sm">{body}</p>

      {r.verdict === "short_by_date" && r.earliest ? (
        <p className="text-sm">
          Putting all your free money towards it, you could buy it in <b>{formatMonth(r.earliest.readyMonth)}</b> ({r.earliest.months} month
          {r.earliest.months === 1 ? "" : "s"}).
        </p>
      ) : null}

      {r.savingsOption && !hideSavings ? (
        <p className="text-sm">
          You could pay {money(r.savingsOption.fromSavings, true)} from savings, but that would leave{" "}
          {money(r.savingsOption.savingsAfter, true)}, below your emergency fund target of {money(r.savingsOption.emergencyTarget, true)}.
        </p>
      ) : null}

      {r.cuts.length ? (
        <div className="rounded-xl bg-surface/70 p-3 text-sm">
          <p className="mb-1 font-semibold">Where you could cut</p>
          <ul className="flex flex-col gap-0.5">
            {r.cuts.map((c) => (
              <li key={c.id} className="flex justify-between gap-3">
                <span>
                  {c.name} <span className="text-muted">(about {money(c.monthly, true)} a month)</span>
                </span>
                <span className="tabular shrink-0 font-semibold whitespace-nowrap">− {money(c.cut, true)}</span>
              </li>
            ))}
          </ul>
          {r.withCuts ? (
            <p className="mt-1.5 text-muted">
              {r.withCuts.reachesDate
                ? `With these cuts you'd reach ${by}.`
                : r.withCuts.months && r.withCuts.months <= 24
                  ? `With these cuts: about ${r.withCuts.months} month${r.withCuts.months === 1 ? "" : "s"} (${formatMonth(r.withCuts.readyMonth!)}).`
                  : "These cuts alone wouldn't be enough."}
            </p>
          ) : null}
        </div>
      ) : null}

      {overdue || cards || fundGap ? (
        <p className="text-sm">
          <b>Before buying:</b>{" "}
          {[
            overdue ? "you have overdue payments" : null,
            fundGap ? "your emergency fund is below one month of essentials" : null,
            cards ? "your credit cards have balances" : null,
          ]
            .filter(Boolean)
            .join(", ")}
          . Those come first; see your priorities below.
        </p>
      ) : null}
      {cards && r.verdict !== "no_data" ? (
        <p className="text-sm text-muted">Don&apos;t put this on a credit card that already has a balance.</p>
      ) : null}

      {saving && canAddGoal ? (
        <Link href={goalHref} className="btn-primary self-start">
          Make this a savings goal
        </Link>
      ) : null}
    </section>
  );
}

/** The next few steps, for Home. */
export function PrioritiesCard({ steps, snapshot, currency, hideSavings }: { steps: PriorityStep[]; snapshot: Snapshot; currency: string; hideSavings: boolean }) {
  const money = moneyOf(currency);
  const open = steps.filter((s) => s.status !== "done" && s.key !== "rest").slice(0, 3);
  const shown = open.length ? open : steps.filter((s) => s.key === "rest");
  return (
    <section className="card mb-5 p-5" aria-labelledby="priorities-heading">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h2 id="priorities-heading" className="text-lg font-bold">
          Your priorities
        </h2>
        <Link href="/afford#priorities" className="text-sm font-semibold text-accent">
          All steps
        </Link>
      </div>
      {snapshot.basis === "none" ? (
        <p className="text-sm text-muted">Add your income and spending, or your salary and bills as repeating bills, to get advice here.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-line">
          {shown.map((step, i) => (
            <li key={step.key} className="flex gap-3 py-2.5">
              <StepIcon status={step.status} current={i === 0} />
              <div className="min-w-0">
                <p className="font-semibold">{STEP_TITLES[step.key](snapshot)}</p>
                <p className="text-sm text-muted">{stepDetail(step, snapshot, money, hideSavings)}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href="/afford" className="btn-ghost">
          <PiggyBank size={16} aria-hidden="true" /> Can I afford it?
        </Link>
        <Link href="/ask" className="btn-ghost">
          <MessageCircleQuestion size={16} aria-hidden="true" /> Ask a question
        </Link>
      </div>
    </section>
  );
}
