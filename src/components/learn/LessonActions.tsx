"use client";

import Link from "next/link";
import { lessonHref, nextUp, unmetPrerequisites, type LessonSummary } from "@/lib/lessons";
import { useProgress } from "./useProgress";

interface NavLink {
  readonly title: string;
  readonly href: string;
}

const link = "text-sky-700 hover:underline dark:text-sky-400";

/** Advisory only: learners can still read any lesson. */
export function PrerequisiteNotice({ lesson, all }: { lesson: LessonSummary; all: readonly LessonSummary[] }) {
  const { completed } = useProgress();
  const missing = unmetPrerequisites(lesson, completed)
    .map((id) => all.find((l) => l.id === id))
    .filter((l): l is LessonSummary => l !== undefined);
  if (missing.length === 0) return null;
  return (
    <p role="note" className="mb-6 rounded border border-amber-500 bg-amber-50 p-3 text-sm dark:bg-amber-950">
      This lesson builds on{" "}
      {missing.map((l, i) => (
        <span key={l.id}>
          {i > 0 && ", "}
          <Link href={lessonHref(l)} className="text-sky-700 underline underline-offset-2 hover:no-underline dark:text-sky-400">
            {l.title}
          </Link>
        </span>
      ))}
      . Read {missing.length === 1 ? "it" : "them"} first for the best result.
    </p>
  );
}

export function LessonFooter({ id, prev, next }: { id: string; prev: NavLink | null; next: NavLink | null }) {
  const { completed, toggle } = useProgress();
  const done = completed.has(id);
  return (
    <footer className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-zinc-200 pt-6 dark:border-zinc-800">
      <div>{prev && <Link href={prev.href} className={link}>Previous: {prev.title}</Link>}</div>
      <button
        type="button"
        aria-pressed={done}
        onClick={() => toggle(id)}
        className="rounded border border-zinc-300 px-3 py-1.5 text-sm hover:border-sky-500 focus-visible:outline-2 focus-visible:outline-sky-500 aria-pressed:border-emerald-600 aria-pressed:bg-emerald-600 aria-pressed:text-white dark:border-zinc-700"
      >
        {done ? "Completed" : "Mark as complete"}
      </button>
      <div>{next && <Link href={next.href} className={link}>Next: {next.title}</Link>}</div>
    </footer>
  );
}

export function ContinueCard({ lessons }: { lessons: readonly LessonSummary[] }) {
  const { completed } = useProgress();
  const next = nextUp(lessons, completed);
  if (lessons.length === 0) return null;
  return (
    <div className="mb-8 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      {next ? (
        <>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{completed.size === 0 ? "Start here" : "Continue where you left off"}</p>
          <Link href={lessonHref(next)} className={`${link} text-lg font-semibold`}>
            {next.title}
          </Link>
        </>
      ) : (
        <p className="text-sm">You have finished every available lesson. More are on the way.</p>
      )}
    </div>
  );
}
