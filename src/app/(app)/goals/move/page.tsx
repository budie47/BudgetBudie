import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { canWrite, requireUser } from "@/lib/auth";
import { todayIn } from "@/lib/dates";
import { getGoals } from "@/lib/goals";
import { parseAmount } from "@/lib/money";
import { movePotMoney } from "../actions";
import { MoveForm } from "./move-form";

export const metadata: Metadata = { title: "Move money" };

type Params = { account?: string; from?: string; to?: string; amount?: string };

export default async function MovePage({ searchParams }: { searchParams: Promise<Params> }) {
  const { user, household } = await requireUser();
  if (!canWrite(user)) redirect("/goals");
  const params = await searchParams;
  const today = todayIn(household.timezone);
  const pots = (await getGoals(household.id, user.id, today)).filter((g) => g.accountVisible);
  if (!pots.length) redirect("/goals");
  const from = pots.find((p) => p.id === params.from);
  const to = pots.find((p) => p.id === params.to);
  const accounts = [...new Map(pots.map((p) => [p.accountId, p.accountName])).entries()].map(([id, name]) => ({ id, name }));
  const accountId = from?.accountId ?? to?.accountId ?? (accounts.some((a) => a.id === params.account) ? params.account! : accounts[0].id);
  const inAccount = pots.filter((p) => p.accountId === accountId);
  const amount = params.amount ? parseAmount(params.amount) : null;
  const firstFrom = params.from === "none" ? "none" : (from?.id ?? inAccount.find((p) => p.id !== to?.id)?.id ?? "none");
  return (
    <>
      <PageHeader eyebrow="Pots" title="Move money" />
      <MoveForm
        action={movePotMoney}
        accounts={accounts}
        pots={pots.map((p) => ({ id: p.id, name: p.name, accountId: p.accountId, saved: p.saved, currency: p.currency }))}
        initial={{
          accountId,
          fromId: firstFrom,
          toId: to?.accountId === accountId ? to.id : (inAccount.find((p) => p.id !== firstFrom)?.id ?? "none"),
          amount: amount?.ok ? amount.value : "",
          occurredOn: today,
        }}
      />
    </>
  );
}
