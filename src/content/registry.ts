import type { ComponentType } from "react";
import { makeSummary, validateCatalog, type LessonSummary, type Track } from "@/lib/lessons";
import * as chatSystem from "./case-studies/chat-system.mdx";
import * as fileSync from "./case-studies/file-sync.mdx";
import * as keyValueStore from "./case-studies/key-value-store.mdx";
import * as notificationSystem from "./case-studies/notification-system.mdx";
import * as payments from "./case-studies/payments.mdx";
import * as rideSharing from "./case-studies/ride-sharing.mdx";
import * as ticketBooking from "./case-studies/ticket-booking.mdx";
import * as rateLimiter from "./case-studies/rate-limiter.mdx";
import * as typeahead from "./case-studies/typeahead.mdx";
import * as videoStreaming from "./case-studies/video-streaming.mdx";
import * as webCrawler from "./case-studies/web-crawler.mdx";
import * as newsFeed from "./case-studies/news-feed.mdx";
import * as urlShortener from "./case-studies/url-shortener.mdx";
import * as apis from "./concepts/apis.mdx";
import * as autoscaling from "./concepts/autoscaling.mdx";
import * as availability from "./concepts/availability.mdx";
import * as bloomFilters from "./concepts/bloom-filters.mdx";
import * as conflictResolution from "./concepts/conflict-resolution.mdx";
import * as consensus from "./concepts/consensus.mdx";
import * as consistentHashing from "./concepts/consistent-hashing.mdx";
import * as databases from "./concepts/databases.mdx";
import * as distributedLocks from "./concepts/distributed-locks.mdx";
import * as gossip from "./concepts/gossip.mdx";
import * as interviewFramework from "./concepts/interview-framework.mdx";
import * as loadBalancing from "./concepts/load-balancing.mdx";
import * as multiRegion from "./concepts/multi-region.mdx";
import * as observability from "./concepts/observability.mdx";
import * as pubsub from "./concepts/pubsub.mdx";
import * as rateLimiting from "./concepts/rate-limiting.mdx";
import * as requestPath from "./concepts/request-path.mdx";
import * as resilience from "./concepts/resilience.mdx";
import * as search from "./concepts/search.mdx";
import * as streamProcessing from "./concepts/stream-processing.mdx";
import * as transactions from "./concepts/transactions.mdx";
import * as uniqueIds from "./concepts/unique-ids.mdx";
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
  // Beginner
  entry("concepts", "interview-framework", interviewFramework),
  entry("concepts", "request-path", requestPath),
  entry("concepts", "apis", apis),
  entry("concepts", "databases", databases),
  entry("concepts", "availability", availability),
  // Intermediate
  entry("concepts", "load-balancing", loadBalancing),
  entry("concepts", "consistent-hashing", consistentHashing),
  entry("concepts", "rate-limiting", rateLimiting),
  entry("concepts", "pubsub", pubsub),
  entry("concepts", "resilience", resilience),
  entry("concepts", "search", search),
  entry("concepts", "unique-ids", uniqueIds),
  entry("concepts", "bloom-filters", bloomFilters),
  entry("concepts", "observability", observability),
  // Advanced
  entry("concepts", "consensus", consensus),
  entry("concepts", "transactions", transactions),
  entry("concepts", "conflict-resolution", conflictResolution),
  entry("concepts", "gossip", gossip),
  entry("concepts", "distributed-locks", distributedLocks),
  entry("concepts", "multi-region", multiRegion),
  entry("concepts", "stream-processing", streamProcessing),
  entry("concepts", "autoscaling", autoscaling),
  entry("case-studies", "url-shortener", urlShortener),
  entry("case-studies", "news-feed", newsFeed),
  entry("case-studies", "chat-system", chatSystem),
  entry("case-studies", "rate-limiter", rateLimiter),
  entry("case-studies", "typeahead", typeahead),
  entry("case-studies", "notification-system", notificationSystem),
  entry("case-studies", "video-streaming", videoStreaming),
  entry("case-studies", "web-crawler", webCrawler),
  entry("case-studies", "file-sync", fileSync),
  entry("case-studies", "ride-sharing", rideSharing),
  entry("case-studies", "payments", payments),
  entry("case-studies", "key-value-store", keyValueStore),
  entry("case-studies", "ticket-booking", ticketBooking),
];

export const LESSONS: readonly LessonSummary[] = ENTRIES.map((e) => e.summary);

// Fail the build, with a readable message, on broken prerequisites or duplicate ordering.
const problems = validateCatalog(LESSONS);
if (problems.length > 0) throw new Error(`Lesson catalog is invalid:\n- ${problems.join("\n- ")}`);

export const findEntry = (track: string, slug: string): LessonEntry | undefined =>
  ENTRIES.find((e) => e.summary.track === track && e.summary.slug === slug);
