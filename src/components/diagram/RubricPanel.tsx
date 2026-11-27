"use client";

import { rubricScore } from "@/sim/rubric";
import { useDesignStore } from "./store";

const button =
  "rounded border border-zinc-300 px-2 py-1 text-xs hover:border-sky-500 focus-visible:outline-2 focus-visible:outline-sky-500 dark:border-zinc-700";

export function RubricPanel() {
  const study = useDesignStore((s) => s.study);
  const rubric = useDesignStore((s) => s.rubric);
  const loadStudy = useDesignStore((s) => s.loadStudy);
  if (!study) return null;

  const { passed, total } = rubricScore(rubric);
  const done = total > 0 && passed === total;

  return (
    <section aria-labelledby="rubric-heading" className="space-y-3">
      <h2 id="rubric-heading" className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
        Design checks
      </h2>
      <p aria-live="polite" className="text-sm">
        <strong className="tabular-nums">
          {passed} of {total}
        </strong>{" "}
        checks pass.
        {done && " Every requirement is met. Now ask what you would change if traffic grew tenfold."}
      </p>
      <ul className="space-y-3 text-sm">
        {rubric.map((r) => (
          <li key={r.id}>
            <span
              className={`mr-1.5 rounded px-1.5 py-0.5 text-xs font-semibold ${
                r.passed
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                  : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300"
              }`}
            >
              {r.passed ? "Pass" : "Fix"}
            </span>
            {r.label}
            <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">{r.detail}</p>
            {!r.passed && <p className="mt-0.5 text-xs text-zinc-700 dark:text-zinc-300">Hint: {r.hint}</p>}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => loadStudy(study, "starter")}>
          Restart from the starter
        </button>
        <button type="button" className={button} onClick={() => loadStudy(study, "solution")}>
          Show a sample solution
        </button>
      </div>
      <p className="text-xs text-zinc-600 dark:text-zinc-400">Undo restores your design after either button.</p>
    </section>
  );
}
