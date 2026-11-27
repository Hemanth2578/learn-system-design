import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LessonFooter, PrerequisiteNotice } from "@/components/learn/LessonActions";
import { LevelBadge } from "@/components/learn/LevelBadge";
import { ENTRIES, LESSONS, findEntry } from "@/content/registry";
import { lessonHref, neighbours, type LessonSummary } from "@/lib/lessons";

// Every real lesson is prerendered by generateStaticParams. An unknown lesson renders on request,
// where notFound() runs before the response starts, so it gets a real 404 status. That means the
// route cannot also promise an instant shell for unlisted paths, so the check is switched off.
export const instant = false;

export function generateStaticParams() {
  return ENTRIES.map((e) => ({ track: e.summary.track, slug: e.summary.slug }));
}

export async function generateMetadata({ params }: PageProps<"/learn/[track]/[slug]">): Promise<Metadata> {
  const { track, slug } = await params;
  const entry = findEntry(track, slug);
  if (!entry) return {};
  return { title: entry.summary.title, description: entry.summary.summary };
}

const toLink = (l: LessonSummary | null) => (l ? { title: l.title, href: lessonHref(l) } : null);

export default async function LessonPage({ params }: PageProps<"/learn/[track]/[slug]">) {
  const { track, slug } = await params;
  const entry = findEntry(track, slug);
  if (!entry) notFound();

  const { summary, Content } = entry;
  const { prev, next } = neighbours(LESSONS, summary.id);
  return (
    <article>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
          {summary.track === "concepts" ? "Concept" : "Case study"}
        </span>
        <LevelBadge level={summary.level} />
        <span className="text-zinc-600 dark:text-zinc-400">{summary.minutes} min read</span>
      </div>
      <PrerequisiteNotice lesson={summary} all={LESSONS} />
      <Content />
      <LessonFooter id={summary.id} prev={toLink(prev)} next={toLink(next)} />
    </article>
  );
}
