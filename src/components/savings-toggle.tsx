import { Eye, EyeOff } from "lucide-react";
import { setHideSavings } from "@/app/(app)/settings/actions";

/** The eye button that shows or hides savings and asset balances. */
export function SavingsToggle({ hidden, back, compact = false }: { hidden: boolean; back: string; compact?: boolean }) {
  return (
    <form action={setHideSavings}>
      <input type="hidden" name="hide" value={hidden ? "0" : "1"} />
      <input type="hidden" name="back" value={back} />
      <button
        type="submit"
        className={compact ? "inline-flex items-center gap-1 text-sm font-semibold text-accent" : "btn-ghost px-3 py-1.5 text-sm"}
        aria-pressed={hidden}
        title={hidden ? "Show savings and assets" : "Hide savings and assets"}
      >
        {hidden ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}
        {hidden ? "Show savings" : "Hide savings"}
      </button>
    </form>
  );
}

/** Stands in for an amount while savings are hidden. */
export function HiddenAmount({ currency = "RM" }: { currency?: string }) {
  return (
    <span className="tabular text-muted">
      {currency} ••••<span className="sr-only"> (hidden)</span>
    </span>
  );
}
