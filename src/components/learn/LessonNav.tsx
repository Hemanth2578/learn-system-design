"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  TRACKS,
  TRACK_TITLES,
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
      className="max-h-72 w-full shrink-0 space-y-6 overflow-y-auto border-b border-zinc-200 p-4 md:max-h-none md:w-64 md:border-b-0 md:border-r dark:border-zinc-800"
    >
      <Link href="/learn" className="block text-sm font-semibold hover:underline">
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
              <ol className="space-y-1">
                {grouped[track].map((lesson) => {
                  const href = lessonHref(lesson);
                  const isDone = completed.has(lesson.id);
                  const blocked = unmetPrerequisites(lesson, completed).length > 0;
                  return (
                    <li key={lesson.id}>
                      <Link
                        href={href}
                        aria-current={pathname === href ? "page" : undefined}
                        className="flex items-start justify-between gap-2 rounded px-2 py-1 text-sm hover:bg-zinc-100 aria-[current=page]:bg-sky-100 aria-[current=page]:font-medium dark:hover:bg-zinc-900 dark:aria-[current=page]:bg-sky-950"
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
