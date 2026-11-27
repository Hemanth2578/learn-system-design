import type { Metadata } from "next";
import Link from "next/link";
import { ContinueCard } from "@/components/learn/LessonActions";
import { LevelBadge } from "@/components/learn/LevelBadge";
import { LESSONS } from "@/content/registry";
import { LEVELS, LEVEL_TITLES, TRACKS, TRACK_TITLES, groupByLevel, lessonHref, lessonsByTrack } from "@/lib/lessons";

export const metadata: Metadata = {
  title: "Learn",
  description: "Concept lessons and case studies on system design, with a playground to test your ideas.",
};

export default function LearnPage() {
  const grouped = lessonsByTrack(LESSONS);
  return (
    <>
      <h1 className="mb-3 text-4xl font-bold tracking-tight">Learn system design</h1>
      <p className="mb-8 text-zinc-600 dark:text-zinc-400">
        Start with the concepts, then apply them to case studies. Test every idea in the{" "}
        <Link href="/playground" className="text-sky-700 underline hover:no-underline dark:text-sky-400">
          playground
        </Link>
        .
      </p>
      <ContinueCard lessons={LESSONS} />
      {TRACKS.map((track) => (
        <section key={track} aria-labelledby={`track-${track}`} className="mb-10">
          <h2 id={`track-${track}`} className="mb-3 text-xl font-semibold">
            {TRACK_TITLES[track]}
          </h2>
          {grouped[track].length === 0 ? (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Coming soon.</p>
          ) : (
            LEVELS.map((level) => {
              const list = groupByLevel(grouped[track])[level];
              if (list.length === 0) return null;
              return (
                <div key={level} className="mb-6">
                  <h3 className="mb-3 text-sm font-semibold">
                    <LevelBadge level={level} />
                    <span className="sr-only"> {LEVEL_TITLES[level]} lessons</span>
                  </h3>
                  <ul className="grid gap-3 sm:grid-cols-2">
                    {list.map((lesson) => (
                      <li
                        key={lesson.id}
                        className="group relative rounded-xl border border-zinc-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-sky-400 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900/40 dark:hover:border-sky-600"
                      >
                        <Link
                          href={lessonHref(lesson)}
                          className="font-semibold text-sky-700 after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 dark:text-sky-400"
                        >
                          {lesson.title}
                        </Link>
                        <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">{lesson.summary}</p>
                        <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">{lesson.minutes} min read</p>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })
          )}
        </section>
      ))}
    </>
  );
}
