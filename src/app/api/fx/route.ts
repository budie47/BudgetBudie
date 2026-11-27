import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isValidDate } from "@/lib/dates";
import { getRate } from "@/lib/fx";

export const dynamic = "force-dynamic";

// The rate shown live in forms while you type an amount in another currency.
export async function GET(req: NextRequest) {
  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const currency = (req.nextUrl.searchParams.get("currency") ?? "").toUpperCase();
  const date = req.nextUrl.searchParams.get("date") ?? "";
  if (!/^[A-Z]{3}$/.test(currency) || !isValidDate(date)) {
    return NextResponse.json({ error: "Give a currency code and a date." }, { status: 400 });
  }
  const rate = await getRate(current.household.id, currency, current.household.baseCurrency, date);
  return NextResponse.json({ base: current.household.baseCurrency, rate }, { headers: { "Cache-Control": "private, max-age=300" } });
}
