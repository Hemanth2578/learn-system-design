import type { ComponentType } from "react";
import { makeSummary, validateCatalog, type LessonSummary, type Track } from "@/lib/lessons";
import * as chatSystem from "./case-studies/chat-system.mdx";
import * as newsFeed from "./case-studies/news-feed.mdx";
import * as urlShortener from "./case-studies/url-shortener.mdx";
import * as caching from "./concepts/caching.mdx";
import * as consistency from "./concepts/consistency.mdx";
import * as partitioning from "./concepts/partitioning.mdx";
import * as queues from "./concepts/queues.mdx";
import * as replication from "./concepts/replication.mdx";
import * as scalability from "./concepts/scalability.mdx";

export interface LessonEntry {
  readonly summary: LessonSummary;
  readonly Content: ComponentType;
}

/** An MDX module exports its component as `default` and its metadata as `lesson`. */
interface LessonModule {
  readonly default: ComponentType;
  readonly lesson: unknown;
}

function entry(track: Track, slug: string, module: unknown): LessonEntry {
  const m = module as LessonModule;
  return { summary: makeSummary(track, slug, m.lesson), Content: m.default };
}

// To add a lesson: create the .mdx file, export `lesson`, then list it here.
export const ENTRIES: readonly LessonEntry[] = [
  entry("concepts", "scalability", scalability),
  entry("concepts", "replication", replication),
  entry("concepts", "partitioning", partitioning),
  entry("concepts", "caching", caching),
  entry("concepts", "consistency", consistency),
  entry("concepts", "queues", queues),
  entry("case-studies", "url-shortener", urlShortener),
  entry("case-studies", "news-feed", newsFeed),
  entry("case-studies", "chat-system", chatSystem),
];

export const LESSONS: readonly LessonSummary[] = ENTRIES.map((e) => e.summary);

// Fail the build, with a readable message, on broken prerequisites or duplicate ordering.
const problems = validateCatalog(LESSONS);
if (problems.length > 0) throw new Error(`Lesson catalog is invalid:\n- ${problems.join("\n- ")}`);

export const findEntry = (track: string, slug: string): LessonEntry | undefined =>
  ENTRIES.find((e) => e.summary.track === track && e.summary.slug === slug);
