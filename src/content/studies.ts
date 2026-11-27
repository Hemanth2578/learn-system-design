import type { NodeConfig, NodeKind, Route, Workload } from "@/sim";
import type { Check } from "@/sim/rubric";
import type { SavedDesign } from "@/sim/serialize";

export interface StudyConfig {
  /** Matches the slug of the lesson under content/case-studies. */
  readonly id: string;
  readonly title: string;
  readonly starter: SavedDesign;
  readonly solution: SavedDesign;
  readonly checks: readonly Check[];
}

const node = (id: string, kind: NodeKind, x: number, y: number, config?: NodeConfig): SavedDesign["nodes"][number] => ({
  id,
  kind,
  position: { x, y },
  ...(config && { config }),
});

const edge = (source: string, target: string, route?: Route): SavedDesign["edges"][number] => ({
  source,
  target,
  ...(route && { route }),
});

const design = (workload: Workload, nodes: SavedDesign["nodes"], edges: SavedDesign["edges"]): SavedDesign => ({
  version: 1,
  workload,
  nodes,
  edges,
});

// ---------------------------------------------------------------------------
// URL shortener
// 100M new links per month is about 40 writes per second. Reads are 100x that,
// about 4,000 per second on average and 12,000 at a 3x peak.
// ---------------------------------------------------------------------------
const URL_PEAK: Workload = { rps: 12_000, readRatio: 0.99 };

const urlShortener: StudyConfig = {
  id: "url-shortener",
  title: "URL shortener",
  starter: design(
    URL_PEAK,
    [node("client-1", "client", 0, 120), node("appServer-1", "appServer", 260, 120), node("sqlDb-1", "sqlDb", 520, 120)],
    [edge("client-1", "appServer-1"), edge("appServer-1", "sqlDb-1")],
  ),
  solution: design(
    URL_PEAK,
    [
      node("client-1", "client", 0, 120),
      node("loadBalancer-1", "loadBalancer", 230, 120, { replicas: 2 }),
      node("appServer-1", "appServer", 460, 120, { replicas: 20 }),
      node("cache-1", "cache", 690, 120, { replicas: 2, hitRatio: 0.9 }),
      node("sqlDb-1", "sqlDb", 920, 120, { replicas: 2 }),
    ],
    [edge("client-1", "loadBalancer-1"), edge("loadBalancer-1", "appServer-1"), edge("appServer-1", "cache-1"), edge("cache-1", "sqlDb-1")],
  ),
  checks: [
    {
      id: "capacity",
      type: "capacity",
      label: "Handles the peak of 12,000 requests per second",
      hint: "Divide peak traffic by what one server handles, then keep spare capacity. Slow responses count as a failure too.",
      workload: URL_PEAK,
      maxErrorRate: 0.001,
      maxP99Ms: 300,
    },
    {
      id: "headroom",
      type: "headroom",
      label: "No component is above 80% load at peak",
      hint: "Latency climbs sharply as a component nears its limit. Find the busiest one in the results and give it room.",
      workload: URL_PEAK,
      maxUtilization: 0.8,
    },
    {
      id: "cache",
      type: "has",
      label: "Absorbs repeated reads with a cache",
      hint: "Redirects are about 99% reads, and a small set of popular links gets most of them. What fits that pattern?",
      anyOf: ["cache", "cdn"],
    },
    {
      id: "spof",
      type: "noSpof",
      label: "No single point of failure",
      hint: "Look at the design review panel. Every critical component needs a second copy.",
    },
    {
      id: "lose-app",
      type: "survivesLoss",
      label: "Survives losing an app server",
      hint: "After one server is gone, can the rest still carry peak traffic? Try the Simulate failure button on a server.",
      kind: "appServer",
      workload: URL_PEAK,
      maxErrorRate: 0.001,
    },
    {
      id: "lose-db",
      type: "survivesLoss",
      label: "Survives losing a database replica",
      hint: "A database with one copy is down when that copy is. Add a replica, and make sure one copy can still serve what reaches it.",
      kind: "sqlDb",
      workload: URL_PEAK,
      maxErrorRate: 0.001,
    },
  ],
};

// ---------------------------------------------------------------------------
// News feed
// 50M daily users open the feed 10 times a day: about 5,800 reads per second on
// average and 17,000 at peak. Posts are about 900 per second at peak.
// ---------------------------------------------------------------------------
const FEED_PEAK: Workload = { rps: 18_000, readRatio: 0.95 };

const newsFeed: StudyConfig = {
  id: "news-feed",
  title: "News feed",
  starter: design(
    FEED_PEAK,
    [node("client-1", "client", 0, 140), node("appServer-1", "appServer", 260, 140), node("nosqlDb-1", "nosqlDb", 520, 140)],
    [edge("client-1", "appServer-1"), edge("appServer-1", "nosqlDb-1")],
  ),
  solution: design(
    FEED_PEAK,
    [
      node("client-1", "client", 0, 140),
      node("loadBalancer-1", "loadBalancer", 220, 140, { replicas: 2 }),
      node("appServer-1", "appServer", 440, 140, { replicas: 30 }),
      node("cache-1", "cache", 700, 40, { replicas: 3, hitRatio: 0.95 }),
      node("queue-1", "queue", 700, 250, { replicas: 2 }),
      node("appServer-2", "appServer", 920, 250, { replicas: 6 }),
      node("nosqlDb-1", "nosqlDb", 1160, 140, { replicas: 3, shards: 2 }),
    ],
    [
      edge("client-1", "loadBalancer-1"),
      edge("loadBalancer-1", "appServer-1"),
      edge("appServer-1", "cache-1", "read"),
      edge("appServer-1", "queue-1", "write"),
      edge("queue-1", "appServer-2"),
      edge("cache-1", "nosqlDb-1"),
      edge("appServer-2", "nosqlDb-1"),
    ],
  ),
  checks: [
    {
      id: "capacity",
      type: "capacity",
      label: "Serves the peak of 18,000 requests per second",
      hint: "Reads dominate. Work out how many app servers that needs, with headroom, and what should answer most reads.",
      workload: FEED_PEAK,
      maxErrorRate: 0.001,
      maxP99Ms: 500,
    },
    {
      id: "headroom",
      type: "headroom",
      label: "No component is above 80% load at peak",
      hint: "Run the simulation and read off the busiest component. It is the next thing to scale.",
      workload: FEED_PEAK,
      maxUtilization: 0.8,
    },
    {
      id: "cache",
      type: "has",
      label: "Serves feeds from a cache",
      hint: "A feed read should not hit the main store every time. Connect the cache to reads only, using the connection's route setting.",
      anyOf: ["cache", "cdn"],
    },
    {
      id: "queue",
      type: "has",
      label: "Fans posts out asynchronously through a queue",
      hint: "Updating every follower's timeline is slow work that a user should not wait for. What decouples the post from the fan-out?",
      anyOf: ["queue"],
    },
    {
      id: "backlog",
      type: "noBacklog",
      label: "Workers keep up with new posts",
      hint: "A queue only helps if the consumers can drain it. Check for a growing backlog in the results.",
      workload: FEED_PEAK,
      maxBacklogRps: 1,
    },
    {
      id: "shards",
      type: "shards",
      label: "Partitions the timeline store",
      hint: "One partition cannot hold every user's timeline forever. Spread the data, for example by user id.",
      kind: "nosqlDb",
      min: 2,
    },
    {
      id: "spof",
      type: "noSpof",
      label: "No single point of failure",
      hint: "Check the design review panel for components that have only one copy.",
    },
    {
      id: "lose-app",
      type: "survivesLoss",
      label: "Survives losing an app server",
      hint: "When one server fails, the others take its share. Do they have the room?",
      kind: "appServer",
      workload: FEED_PEAK,
      maxErrorRate: 0.001,
    },
  ],
};

// ---------------------------------------------------------------------------
// Chat system
// 10M daily users send 40 messages a day: about 4,600 per second on average and
// roughly 12,000 requests per second at peak, mostly sends.
// ---------------------------------------------------------------------------
const CHAT_PEAK: Workload = { rps: 12_000, readRatio: 0.25 };

const chatSystem: StudyConfig = {
  id: "chat-system",
  title: "Chat system",
  starter: design(
    CHAT_PEAK,
    [node("client-1", "client", 0, 140), node("appServer-1", "appServer", 260, 140), node("nosqlDb-1", "nosqlDb", 520, 140)],
    [edge("client-1", "appServer-1"), edge("appServer-1", "nosqlDb-1")],
  ),
  solution: design(
    CHAT_PEAK,
    [
      node("client-1", "client", 0, 140),
      node("loadBalancer-1", "loadBalancer", 220, 140, { replicas: 2 }),
      node("appServer-1", "appServer", 440, 140, { replicas: 20 }),
      node("cache-1", "cache", 700, 40, { replicas: 2, hitRatio: 0.7 }),
      node("queue-1", "queue", 700, 250, { replicas: 2 }),
      node("appServer-2", "appServer", 920, 250, { replicas: 16 }),
      node("nosqlDb-1", "nosqlDb", 1160, 140, { replicas: 3, shards: 4 }),
    ],
    [
      edge("client-1", "loadBalancer-1"),
      edge("loadBalancer-1", "appServer-1"),
      edge("appServer-1", "cache-1", "read"),
      edge("appServer-1", "queue-1", "write"),
      edge("queue-1", "appServer-2"),
      edge("cache-1", "nosqlDb-1"),
      edge("appServer-2", "nosqlDb-1"),
    ],
  ),
  checks: [
    {
      id: "capacity",
      type: "capacity",
      label: "Handles the peak of 12,000 requests per second",
      hint: "Most requests are sends. Size the connection servers for the peak, and remember that users feel anything slow.",
      workload: CHAT_PEAK,
      maxErrorRate: 0.001,
      maxP99Ms: 300,
    },
    {
      id: "headroom",
      type: "headroom",
      label: "No component is above 80% load at peak",
      hint: "Every tier needs room, including the workers that write messages to storage.",
      workload: CHAT_PEAK,
      maxUtilization: 0.8,
    },
    {
      id: "queue",
      type: "has",
      label: "Persists messages through a queue",
      hint: "Delivery should not depend on the database being fast at every instant. What absorbs a burst of writes?",
      anyOf: ["queue"],
    },
    {
      id: "backlog",
      type: "noBacklog",
      label: "Storage keeps up with the message rate",
      hint: "A queue hides a slow consumer only until the backlog grows. Check that it stays near zero at peak.",
      workload: CHAT_PEAK,
      maxBacklogRps: 1,
    },
    {
      id: "cache",
      type: "has",
      label: "Caches recent conversations",
      hint: "When a user opens a chat, the last few messages are read again and again. Where should they live?",
      anyOf: ["cache", "cdn"],
    },
    {
      id: "shards",
      type: "shards",
      label: "Partitions messages across shards",
      hint: "Messages are written constantly and forever. Spread them, for example by conversation id, so one conversation stays together.",
      kind: "nosqlDb",
      min: 2,
    },
    {
      id: "spof",
      type: "noSpof",
      label: "No single point of failure",
      hint: "Check the design review panel for components that have only one copy.",
    },
    {
      id: "lose-app",
      type: "survivesLoss",
      label: "Survives losing an app server",
      hint: "Connections on a failed server drop and reconnect elsewhere. Can the remaining servers take them?",
      kind: "appServer",
      workload: CHAT_PEAK,
      maxErrorRate: 0.001,
    },
  ],
};

export const STUDIES: readonly StudyConfig[] = [urlShortener, newsFeed, chatSystem];

export const findStudy = (id: string): StudyConfig | undefined => STUDIES.find((s) => s.id === id);
