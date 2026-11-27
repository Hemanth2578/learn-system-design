"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LEVELS,
  LEVEL_TITLES,
  TRACKS,
  TRACK_TITLES,
  groupByLevel,
  lessonHref,
  lessonsByTrack,
  trackProgress,
  unmetPrerequisites,
  type LessonSummary,
} from "@/lib/lessons";
import { useProgress } from "./useProgress";

export function LessonNav({ lessons }: { lessons: readonly LessonSummary[] }) {
  const pathname = usePathname();
  const { completed } = useProgress();
  const grouped = lessonsByTrack(lessons);

  return (
    <nav
      aria-label="Lessons"
      className="max-h-72 w-full shrink-0 space-y-6 overflow-y-auto border-b border-zinc-200 bg-zinc-50/60 p-4 md:sticky md:top-0 md:h-dvh md:max-h-none md:w-72 md:border-b-0 md:border-r dark:border-zinc-800 dark:bg-zinc-950"
    >
      <Link href="/learn" className="flex items-center gap-2 text-sm font-semibold hover:underline">
        <span aria-hidden="true" className="size-5 rounded-md bg-gradient-to-br from-sky-500 to-violet-500" />
        All lessons
      </Link>
      {TRACKS.map((track) => {
        const { done, total } = trackProgress(lessons, track, completed);
        return (
          <section key={track} aria-labelledby={`nav-${track}`}>
            <h2 id={`nav-${track}`} className="mb-2 flex justify-between text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
              {TRACK_TITLES[track]}
              {total > 0 && (
                <span className="font-normal tabular-nums normal-case">
                  {done}/{total} done
                </span>
              )}
            </h2>
            {grouped[track].length === 0 ? (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">Coming soon.</p>
            ) : (
              LEVELS.filter((level) => groupByLevel(grouped[track])[level].length > 0).map((level) => (
              <div key={level} className="mt-3">
              <h3 className="mb-1 px-2 text-xs font-medium text-zinc-600 dark:text-zinc-400">{LEVEL_TITLES[level]}</h3>
              <ol className="space-y-1">
                {groupByLevel(grouped[track])[level].map((lesson) => {
                  const href = lessonHref(lesson);
                  const isDone = completed.has(lesson.id);
                  const blocked = unmetPrerequisites(lesson, completed).length > 0;
                  return (
                    <li key={lesson.id}>
                      <Link
                        href={href}
                        aria-current={pathname === href ? "page" : undefined}
                        className="flex items-start justify-between gap-2 rounded-md border-l-2 border-transparent px-2 py-1.5 text-sm transition-colors hover:bg-zinc-100 aria-[current=page]:border-sky-600 aria-[current=page]:bg-sky-100 aria-[current=page]:font-medium dark:hover:bg-zinc-900 dark:aria-[current=page]:bg-sky-950"
                      >
                        <span>{lesson.title}</span>
                        <span className="shrink-0 text-xs text-zinc-600 dark:text-zinc-400">
                          {isDone ? "Done" : blocked ? "Needs earlier lessons" : ""}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
              </div>
              ))
            )}
          </section>
        );
      })}
      <Link href="/playground" className="block text-sm text-sky-700 hover:underline dark:text-sky-400">
        Open the playground
      </Link>
    </nav>
  );
}
