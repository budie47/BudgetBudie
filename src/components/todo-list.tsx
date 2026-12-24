import type { LucideIcon } from "lucide-react";
import Link from "next/link";

const TONES = {
  plain: "bg-accent-soft text-accent",
  soon: "bg-warn-soft text-warn",
  urgent: "bg-bad-soft text-bad",
} as const;

export type TodoTone = keyof typeof TONES;

/** One thing to do on Home: what it is, one line of detail, and one button. */
export function TodoItem({
  icon: Icon,
  tone = "plain",
  title,
  detail,
  href,
  action,
}: {
  icon: LucideIcon;
  tone?: TodoTone;
  title: string;
  detail: React.ReactNode;
  /** Makes the title a link, when the button does something else. */
  href?: string;
  action?: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 py-3">
      <span aria-hidden="true" className={`grid size-10 shrink-0 place-items-center rounded-xl ${TONES[tone]}`}>
        <Icon size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold break-words">
          {href ? (
            <Link href={href} className="hover:underline">
              {title}
            </Link>
          ) : (
            title
          )}
        </p>
        <p className="text-sm text-muted">{detail}</p>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </li>
  );
}
