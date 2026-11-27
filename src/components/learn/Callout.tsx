import type { ReactNode } from "react";

const STYLES = {
  note: { label: "Note", classes: "border-sky-500 bg-sky-50 dark:bg-sky-950" },
  tip: { label: "Try it", classes: "border-emerald-500 bg-emerald-50 dark:bg-emerald-950" },
  warning: { label: "Watch out", classes: "border-amber-500 bg-amber-50 dark:bg-amber-950" },
  interview: { label: "In the interview", classes: "border-violet-600 bg-violet-50 dark:bg-violet-950" },
} as const;

export function Callout({ type = "note", children }: { type?: keyof typeof STYLES; children: ReactNode }) {
  const style = STYLES[type];
  return (
    <aside className={`my-6 rounded-lg border-l-4 p-4 ${style.classes}`}>
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide">{style.label}</p>
      <div className="space-y-2 text-sm [&>p]:m-0">{children}</div>
    </aside>
  );
}
