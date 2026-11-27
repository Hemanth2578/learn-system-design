import type { Metadata } from "next";
import Link from "next/link";
import { LevelBadge } from "@/components/learn/LevelBadge";
import { LESSONS } from "@/content/registry";
import { LEVELS, LEVEL_TITLES, groupByLevel, lessonHref, lessonsByTrack } from "@/lib/lessons";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: { absolute: `${SITE_NAME}: learn system design by building it` },
};

const primary =
  "rounded-lg bg-sky-700 px-5 py-2.5 font-medium text-white hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500";
const secondary =
  "rounded-lg border border-zinc-300 px-5 py-2.5 font-medium hover:border-sky-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 dark:border-zinc-700";

function Diagram() {
  const box = "fill-white stroke-zinc-400 dark:fill-zinc-900 dark:stroke-zinc-600";
  const label = "fill-zinc-800 text-[11px] dark:fill-zinc-200";
  const line = "stroke-zinc-400 dark:stroke-zinc-600";
  return (
    <svg
      viewBox="0 0 640 150"
      role="img"
      aria-label="A client sends requests through a load balancer to three app servers, which read from a cache and a database."
      className="w-full"
    >
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" className="fill-zinc-400 dark:fill-zinc-600" />
        </marker>
      </defs>
      {[
        [10, 55, "Client"],
        [130, 55, "Load balancer"],
        [390, 55, "Cache"],
        [520, 55, "Database"],
      ].map(([x, y, text]) => (
        <g key={text as string}>
          <rect x={x as number} y={y as number} width="100" height="40" rx="8" className={box} />
          <text x={(x as number) + 50} y={(y as number) + 24} textAnchor="middle" className={label}>
            {text}
          </text>
        </g>
      ))}
      {[10, 55, 100].map((y) => (
        <g key={y}>
          <rect x="260" y={y} width="100" height="40" rx="8" className={box} />
          <text x="310" y={y + 24} textAnchor="middle" className={label}>
            App server
          </text>
          <line x1="230" y1="75" x2="258" y2={y + 20} className={line} markerEnd="url(#arrow)" />
          <line x1="360" y1={y + 20} x2="388" y2="75" className={line} markerEnd="url(#arrow)" />
        </g>
      ))}
      <line x1="110" y1="75" x2="128" y2="75" className={line} markerEnd="url(#arrow)" />
      <line x1="490" y1="75" x2="518" y2="75" className={line} markerEnd="url(#arrow)" />
    </svg>
  );
}

export default function Home() {
  const grouped = lessonsByTrack(LESSONS);

  return (
    <div className="hero-glow">
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-6">
      <header className="flex items-center justify-between py-5">
        <span className="flex items-center gap-2 font-semibold">
          <span aria-hidden="true" className="size-6 rounded-lg bg-gradient-to-br from-sky-500 to-violet-500" />
          {SITE_NAME}
        </span>
        <nav aria-label="Main" className="flex gap-5 text-sm font-medium">
          <Link href="/learn" className="hover:underline">
            Learn
          </Link>
          <Link href="/playground" className="hover:underline">
            Playground
          </Link>
        </nav>
      </header>

      <main id="main" tabIndex={-1} className="flex-1 py-10 outline-none">
        <section aria-labelledby="hero-heading" className="max-w-3xl">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-sky-100 px-3 py-1 text-xs font-medium text-sky-900 ring-1 ring-inset ring-sky-600/20 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-400/30">
            {grouped.concepts.length} lessons, {grouped["case-studies"].length} case studies, one simulator
          </p>
          <h1 id="hero-heading" className="text-4xl font-bold tracking-tight sm:text-6xl">
            Learn system design by building it
          </h1>
          <p className="mt-6 text-lg leading-8 text-zinc-600 dark:text-zinc-400">
            Read short lessons, then drag components onto a canvas and watch your design handle traffic, fail, and recover.
            Find the bottleneck before it finds you.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/learn" className={primary}>
              Start learning
            </Link>
            <Link href="/playground" className={secondary}>
              Open the playground
            </Link>
          </div>
        </section>

        <div className="my-14 rounded-2xl border border-zinc-200 bg-white/80 p-5 shadow-lg shadow-sky-900/5 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/60">
          <Diagram />
        </div>

        <section aria-labelledby="features-heading">
          <h2 id="features-heading" className="sr-only">
            What is inside
          </h2>
          <ul className="grid gap-4 sm:grid-cols-3">
            <li className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900/40">
              <span aria-hidden="true" className="mb-3 flex size-9 items-center justify-center rounded-lg bg-sky-700 text-white">1</span>
              <h3 className="font-semibold">{grouped.concepts.length} concept lessons</h3>
              <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                From estimation and APIs to consensus and multi-region design, in three levels. Every lesson has an
                interactive widget you can push until it breaks.
              </p>
            </li>
            <li className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900/40">
              <span aria-hidden="true" className="mb-3 flex size-9 items-center justify-center rounded-lg bg-violet-700 text-white">2</span>
              <h3 className="font-semibold">{grouped["case-studies"].length} case studies</h3>
              <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                Estimate the load, design a solution on the canvas, and get checked against real requirements: capacity,
                failures and trade-offs.
              </p>
            </li>
            <li className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900/40">
              <span aria-hidden="true" className="mb-3 flex size-9 items-center justify-center rounded-lg bg-emerald-700 text-white">3</span>
              <h3 className="font-semibold">A traffic simulator</h3>
              <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                Send load through your design, kill a component, and see utilisation, latency, errors and queue backlog
                update live.
              </p>
            </li>
          </ul>
        </section>

        <section aria-labelledby="path-heading" className="mt-14">
          <h2 id="path-heading" className="text-2xl font-semibold">
            The path
          </h2>
          <div className="mt-5 grid gap-8 sm:grid-cols-2">
            {(["concepts", "case-studies"] as const).map((track) => (
              <div key={track}>
                <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
                  {track === "concepts" ? "Concepts" : "Case studies"}
                </h3>
                {LEVELS.map((level) => {
                  const list = groupByLevel(grouped[track])[level];
                  if (list.length === 0) return null;
                  return (
                    <div key={level} className="mb-4">
                      <h4 className="mb-2"><LevelBadge level={level} /><span className="sr-only"> {LEVEL_TITLES[level]}</span></h4>
                      <ol className="space-y-1.5">
                        {list.map((lesson) => (
                          <li key={lesson.id}>
                            <Link href={lessonHref(lesson)} className="text-sky-700 underline underline-offset-2 hover:no-underline dark:text-sky-400">
                              {lesson.title}
                            </Link>
                            <span className="ml-2 text-xs text-zinc-600 dark:text-zinc-400">{lesson.minutes} min</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="mt-14 border-t border-zinc-200 py-8 text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
        <p>
          All lessons here are original. For deeper reading, try <em>Designing Data-Intensive Applications</em> by Martin
          Kleppmann and <em>Grokking the System Design Interview</em>. This site is not affiliated with either.
        </p>
        <p className="mt-2">
          The simulator uses simplified models with round numbers. It shows which part fails first, not exact benchmarks.
        </p>
      </footer>
    </div>
    </div>
  );
}
