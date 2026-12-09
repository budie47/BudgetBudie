import type { Metadata } from "next";
import { AffordAnswer, HowWorkedOut, PriorityList } from "@/components/advice";
import { PageHeader } from "@/components/page-header";
import { getAdvice } from "@/lib/advisor";
import { checkAffordability } from "@/lib/advisor-math";
import { canWrite, requireUser } from "@/lib/auth";
import { isValidDate, todayIn } from "@/lib/dates";
import { currencySymbol, parseAmount } from "@/lib/money";

export const metadata: Metadata = { title: "Can I afford it?" };

type Params = { what?: string; price?: string; by?: string };

export default async function AffordPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { user, household } = await requireUser();
  const params = await searchParams;
  const today = todayIn(household.timezone);
  const cur = household.baseCurrency;
  const what = (params.what ?? "").trim().slice(0, 60);
  const priceText = (params.price ?? "").trim();
  const byText = (params.by ?? "").trim();

  const errors: Record<string, string> = {};
  const parsed = priceText ? parseAmount(priceText) : null;
  if (parsed && !parsed.ok) errors.price = parsed.error;
  if (byText && !isValidDate(byText)) errors.by = "Choose a valid date, or leave it empty.";
  else if (byText && byText <= today) errors.by = "Choose a date after today.";
  const asked = !!parsed?.ok && !errors.by;

  const advice = await getAdvice({ user, household, today });
  const result = asked ? checkAffordability(advice.snapshot, Number(parsed.value), byText || null) : null;

  return (
    <>
      <PageHeader eyebrow="Plan" title="Can I afford it?" />
      <div className="flex flex-col gap-5">
        <form method="get" className="card flex flex-col gap-4 p-5">
          <div>
            <label htmlFor="what" className="field-label">
              What is it? <span className="font-normal text-muted">(optional)</span>
            </label>
            <input id="what" name="what" className="input" defaultValue={what} placeholder="e.g. New laptop" maxLength={60} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="price" className="field-label">
                Price ({currencySymbol(cur)})
              </label>
              <input
                id="price"
                name="price"
                inputMode="decimal"
                className="input tabular"
                defaultValue={priceText}
                placeholder="0.00"
                required
                aria-invalid={errors.price ? true : undefined}
                aria-describedby={errors.price ? "price-error" : undefined}
              />
              {errors.price ? (
                <p id="price-error" className="mt-1.5 text-sm font-medium text-bad">
                  {errors.price}
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor="by" className="field-label">
                Buy it by <span className="font-normal text-muted">(optional)</span>
              </label>
              <input
                id="by"
                name="by"
                type="date"
                className="input"
                defaultValue={byText}
                min={today}
                aria-invalid={errors.by ? true : undefined}
                aria-describedby={errors.by ? "by-error" : undefined}
              />
              {errors.by ? (
                <p id="by-error" className="mt-1.5 text-sm font-medium text-bad">
                  {errors.by}
                </p>
              ) : null}
            </div>
          </div>
          <button type="submit" className="btn-primary self-start">
            Check
          </button>
          <p className="text-sm text-muted">
            Worked out from what you can see in BudgetBudie: your income, spending, bills, debts and goals. Nothing is
            saved or sent anywhere. This is budgeting help, not investment advice.
          </p>
        </form>

        {result ? (
          <AffordAnswer
            result={result}
            snapshot={advice.snapshot}
            steps={advice.priorities}
            currency={cur}
            what={what}
            canAddGoal={canWrite(user)}
            hideSavings={user.hideSavings}
          />
        ) : null}

        <section className="card p-5" aria-labelledby="priorities-heading" id="priorities">
          <h2 id="priorities-heading" className="text-lg font-bold">
            Your priorities
          </h2>
          <p className="text-sm text-muted">Where spare money should go, in this order.</p>
          <PriorityList steps={advice.priorities} snapshot={advice.snapshot} currency={cur} hideSavings={user.hideSavings} />
        </section>

        <details className="card p-5">
          <summary className="cursor-pointer text-lg font-bold">How this is worked out</summary>
          <div className="mt-3">
            <HowWorkedOut snapshot={advice.snapshot} inputs={advice.inputs} currency={cur} />
          </div>
        </details>
      </div>
    </>
  );
}
