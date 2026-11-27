import type { ReactNode } from "react";

const STYLES = {
  note: {
    label: "Note",
    icon: "i",
    box: "border-sky-200 bg-sky-50 dark:border-sky-900 dark:bg-sky-950/60",
    badge: "bg-sky-700 text-white",
  },
  tip: {
    label: "Try it",
    icon: "▶",
    box: "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/60",
    badge: "bg-emerald-700 text-white",
  },
  warning: {
    label: "Watch out",
    icon: "!",
    box: "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/60",
    badge: "bg-amber-700 text-white",
  },
  interview: {
    label: "In the interview",
    icon: "“",
    box: "border-violet-200 bg-violet-50 dark:border-violet-900 dark:bg-violet-950/60",
    badge: "bg-violet-700 text-white",
  },
} as const;

export function Callout({ type = "note", children }: { type?: keyof typeof STYLES; children: ReactNode }) {
  const style = STYLES[type];
  return (
    <aside className={`my-8 rounded-xl border p-5 shadow-sm ${style.box}`}>
      <div className="mb-2 flex items-center gap-2">
        <span
          aria-hidden="true"
          className={`flex size-6 items-center justify-center rounded-full text-xs font-bold ${style.badge}`}
        >
          {style.icon}
        </span>
        <p className="text-xs font-semibold uppercase tracking-wide">{style.label}</p>
      </div>
      <div className={`space-y-2 text-sm leading-6 [&>p]:m-0 ${type === "interview" ? "italic" : ""}`}>{children}</div>
    </aside>
  );
}
