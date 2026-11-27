import { Lock, Users } from "lucide-react";

export function VisibilityPill({ visibility }: { visibility: "private" | "household" }) {
  return visibility === "household" ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-info-soft px-2 py-0.5 text-[11px] font-bold text-info">
      <Users size={11} aria-hidden="true" /> Household
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-bold text-muted">
      <Lock size={11} aria-hidden="true" /> Only me
    </span>
  );
}
