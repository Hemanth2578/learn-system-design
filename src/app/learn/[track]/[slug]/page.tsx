import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LessonFooter, PrerequisiteNotice } from "@/components/learn/LessonActions";
import { ENTRIES, LESSONS, findEntry } from "@/content/registry";
import { lessonHref, neighbours, type LessonSummary } from "@/lib/lessons";

export function generateStaticParams() {
  return ENTRIES.map((e) => ({ track: e.summary.track, slug: e.summary.slug }));
}

export async function generateMetadata({ params }: PageProps<"/learn/[track]/[slug]">): Promise<Metadata> {
  const { track, slug } = await params;
  const entry = findEntry(track, slug);
  if (!entry) return {};
  return { title: `${entry.summary.title} | System Design Lab`, description: entry.summary.summary };
}

const toLink = (l: LessonSummary | null) => (l ? { title: l.title, href: lessonHref(l) } : null);

export default function LessonPage({ params }: PageProps<"/learn/[track]/[slug]">) {
  // Reading params inside Suspense keeps the page shell instantly navigable.
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading lesson...</p>}>
      <Lesson params={params} />
    </Suspense>
  );
}

async function Lesson({ params }: Pick<PageProps<"/learn/[track]/[slug]">, "params">) {
  const { track, slug } = await params;
  const entry = findEntry(track, slug);
  if (!entry) notFound();

  const { summary, Content } = entry;
  const { prev, next } = neighbours(LESSONS, summary.id);
  return (
    <article>
      <p className="mb-2 text-sm text-zinc-500">{summary.minutes} min read</p>
      <PrerequisiteNotice lesson={summary} all={LESSONS} />
      <Content />
      <LessonFooter id={summary.id} prev={toLink(prev)} next={toLink(next)} />
    </article>
  );
}
