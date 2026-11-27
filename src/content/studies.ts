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

// ---------------------------------------------------------------------------
// Rate limiter
// The API tier serves about 50,000 requests per second at peak. Doubling for bursts gives 100,000
// limit checks per second, and each check updates one counter, so the traffic is all writes.
// ---------------------------------------------------------------------------
const LIMITER_PEAK: Workload = { rps: 100_000, readRatio: 0 };

const rateLimiter: StudyConfig = {
  id: "rate-limiter",
  title: "Rate limiter",
  starter: design(
    LIMITER_PEAK,
    [node("client-1", "client", 0, 120), node("appServer-1", "appServer", 260, 120), node("sqlDb-1", "sqlDb", 520, 120)],
    [edge("client-1", "appServer-1"), edge("appServer-1", "sqlDb-1")],
  ),
  solution: design(
    LIMITER_PEAK,
    [node("client-1", "client", 0, 120), node("cache-1", "cache", 300, 120, { replicas: 2, shards: 4 })],
    [edge("client-1", "cache-1")],
  ),
  checks: [
    {
      id: "capacity",
      type: "capacity",
      label: "Takes 100,000 counter updates per second within 10 ms",
      hint: "Every request updates a counter, so these are writes. Compare the write capacity of a disk-backed database with a store that lives in memory.",
      workload: LIMITER_PEAK,
      maxErrorRate: 0.001,
      maxP99Ms: 10,
    },
    {
      id: "headroom",
      type: "headroom",
      label: "No component is above 80% load at peak",
      hint: "A limiter that is itself overloaded either blocks good traffic or lets bad traffic through. Leave room.",
      workload: LIMITER_PEAK,
      maxUtilization: 0.8,
    },
    {
      id: "memory",
      type: "has",
      label: "Keeps the counters in an in-memory store",
      hint: "Counters change on every request and are only useful for a few seconds, which is the opposite of what a durable database is for.",
      anyOf: ["cache"],
    },
    {
      id: "shards",
      type: "shards",
      label: "Splits the counters across shards",
      hint: "One node can only take so many writes. Partition the counters, for example by user id, so each user always hits the same shard.",
      kind: "cache",
      min: 2,
    },
    {
      id: "lose-store",
      type: "survivesLoss",
      label: "Survives losing a counter node",
      hint: "If a node dies, can the rest still take the full write load? Add a copy of each shard, and check that one copy can carry it.",
      kind: "cache",
      workload: LIMITER_PEAK,
      maxErrorRate: 0.001,
    },
    {
      id: "spof",
      type: "noSpof",
      label: "No single point of failure",
      hint: "Check the design review panel. Anything you add that sits in the request path needs a second copy.",
    },
  ],
};

// ---------------------------------------------------------------------------
// Typeahead (search suggestions)
// 200M searches a day with about 5 suggestion requests each: 11,600 per second on average and
// roughly 40,000 at a 3.5x peak. 99% are reads of a prefix. Writes are query logs, aggregated offline.
// ---------------------------------------------------------------------------
const TYPEAHEAD_PEAK: Workload = { rps: 40_000, readRatio: 0.99 };

const typeahead: StudyConfig = {
  id: "typeahead",
  title: "Typeahead suggestions",
  starter: design(
    TYPEAHEAD_PEAK,
    [node("client-1", "client", 0, 140), node("appServer-1", "appServer", 260, 140), node("sqlDb-1", "sqlDb", 520, 140)],
    [edge("client-1", "appServer-1"), edge("appServer-1", "sqlDb-1")],
  ),
  solution: design(
    TYPEAHEAD_PEAK,
    [
      node("client-1", "client", 0, 140),
      node("cdn-1", "cdn", 200, 140, { replicas: 2, hitRatio: 0.6 }),
      node("loadBalancer-1", "loadBalancer", 400, 140, { replicas: 2 }),
      node("appServer-1", "appServer", 600, 140, { replicas: 28 }),
      node("cache-1", "cache", 860, 40, { replicas: 2, hitRatio: 0.9 }),
      node("queue-1", "queue", 860, 250, { replicas: 2 }),
      node("appServer-2", "appServer", 1080, 250, { replicas: 2 }),
      node("nosqlDb-1", "nosqlDb", 1300, 140, { replicas: 3, shards: 2 }),
    ],
    [
      edge("client-1", "cdn-1"),
      edge("cdn-1", "loadBalancer-1"),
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
      label: "Serves 40,000 suggestion requests per second",
      hint: "Suggestions must feel instant. Work out how many requests can be answered before they reach your servers at all.",
      workload: TYPEAHEAD_PEAK,
      maxErrorRate: 0.001,
      maxP99Ms: 250,
    },
    {
      id: "headroom",
      type: "headroom",
      label: "No component is above 80% load at peak",
      hint: "Find the busiest component in the results. It is the next thing to scale or shield.",
      workload: TYPEAHEAD_PEAK,
      maxUtilization: 0.8,
    },
    {
      id: "edge",
      type: "has",
      label: "Answers popular prefixes at the edge",
      hint: "A few prefixes, like the first letters people type, account for a huge share of requests, and the answer is the same for everyone.",
      anyOf: ["cdn"],
    },
    {
      id: "cache",
      type: "has",
      label: "Keeps hot prefixes in a cache in front of the data store",
      hint: "What is left after the edge still repeats. Keep it off the main data store, and connect it to reads only.",
      anyOf: ["cache"],
    },
    {
      id: "queue",
      type: "has",
      label: "Updates suggestions offline from a queue of query logs",
      hint: "Ranking suggestions by popularity means counting searches. That should never slow down a suggestion request.",
      anyOf: ["queue"],
    },
    {
      id: "backlog",
      type: "noBacklog",
      label: "The offline updater keeps up",
      hint: "A queue only helps if its consumer drains it. Check the results for a growing backlog.",
      workload: TYPEAHEAD_PEAK,
      maxBacklogRps: 1,
    },
    {
      id: "shards",
      type: "shards",
      label: "Partitions the prefix data",
      hint: "Prefix data grows with the vocabulary. Split it, for example by the first letters of the prefix.",
      kind: "nosqlDb",
      min: 2,
    },
    {
      id: "spof",
      type: "noSpof",
      label: "No single point of failure",
      hint: "Check the design review panel for components with only one copy.",
    },
    {
      id: "lose-app",
      type: "survivesLoss",
      label: "Survives losing an app server",
      hint: "After one server is gone, can the others still carry what reaches them?",
      kind: "appServer",
      workload: TYPEAHEAD_PEAK,
      maxErrorRate: 0.001,
    },
  ],
};

// ---------------------------------------------------------------------------
// Notification system
// 100M users, 2 notifications a day each: 2,300 per second on average. Campaigns and breaking
// news arrive in bursts, so the design target is 20,000 requests per second, 40% of them preference
// and status lookups and 60% requests to send.
// ---------------------------------------------------------------------------
const NOTIFY_PEAK: Workload = { rps: 20_000, readRatio: 0.4 };

const notificationSystem: StudyConfig = {
  id: "notification-system",
  title: "Notification system",
  starter: design(
    NOTIFY_PEAK,
    [node("client-1", "client", 0, 140), node("appServer-1", "appServer", 260, 140), node("sqlDb-1", "sqlDb", 520, 140)],
    [edge("client-1", "appServer-1"), edge("appServer-1", "sqlDb-1")],
  ),
  solution: design(
    NOTIFY_PEAK,
    [
      node("client-1", "client", 0, 140),
      node("loadBalancer-1", "loadBalancer", 220, 140, { replicas: 2 }),
      node("appServer-1", "appServer", 440, 140, { replicas: 32 }),
      node("cache-1", "cache", 700, 40, { replicas: 2, hitRatio: 0.9 }),
      node("sqlDb-1", "sqlDb", 940, 40, { replicas: 2 }),
      node("queue-1", "queue", 700, 250, { replicas: 2 }),
      node("appServer-2", "appServer", 920, 250, { replicas: 24 }),
      node("nosqlDb-1", "nosqlDb", 1160, 250, { replicas: 3, shards: 2 }),
    ],
    [
      edge("client-1", "loadBalancer-1"),
      edge("loadBalancer-1", "appServer-1"),
      edge("appServer-1", "cache-1", "read"),
      edge("cache-1", "sqlDb-1"),
      edge("appServer-1", "queue-1", "write"),
      edge("queue-1", "appServer-2"),
      edge("appServer-2", "nosqlDb-1"),
    ],
  ),
  checks: [
    {
      id: "capacity",
      type: "capacity",
      label: "Accepts 20,000 requests per second at peak",
      hint: "Accepting a request is not the same as delivering the notification. Decide which work a caller has to wait for.",
      workload: NOTIFY_PEAK,
      maxErrorRate: 0.001,
      maxP99Ms: 400,
    },
    {
      id: "headroom",
      type: "headroom",
      label: "No component is above 80% load at peak",
      hint: "Run the simulation and read off the busiest component. That includes the workers that do the sending.",
      workload: NOTIFY_PEAK,
      maxUtilization: 0.8,
    },
    {
      id: "queue",
      type: "has",
      label: "Sends through a queue, not inside the request",
      hint: "Delivery goes through slow third-party services. What lets a caller get an answer straight away while the sending happens later?",
      anyOf: ["queue"],
    },
    {
      id: "backlog",
      type: "noBacklog",
      label: "Workers keep up with the burst",
      hint: "A queue hides a slow consumer only until the backlog grows. Size the workers so it stays near zero.",
      workload: NOTIFY_PEAK,
      maxBacklogRps: 1,
    },
    {
      id: "cache",
      type: "has",
      label: "Caches user preferences",
      hint: "Every send needs to check what the user allows. Those settings rarely change and are read constantly.",
      anyOf: ["cache"],
    },
    {
      id: "shards",
      type: "shards",
      label: "Partitions the delivery log",
      hint: "Every notification adds a log entry that must never be lost. Spread that write load, for example by user id.",
      kind: "nosqlDb",
      min: 2,
    },
    {
      id: "spof",
      type: "noSpof",
      label: "No single point of failure",
      hint: "Check the design review panel for components with only one copy.",
    },
    {
      id: "lose-app",
      type: "survivesLoss",
      label: "Survives losing an app server",
      hint: "When a server fails, the others take its share. Do they have the room?",
      kind: "appServer",
      workload: NOTIFY_PEAK,
      maxErrorRate: 0.001,
    },
  ],
};

// ---------------------------------------------------------------------------
// Video streaming
// 5 million viewers at peak, each fetching a 4-second segment at a time: about 1.25 requests per
// viewer per second, so roughly 1,000,000 segment requests per second. New uploads are 0.1% of traffic.
// ---------------------------------------------------------------------------
const VIDEO_PEAK: Workload = { rps: 1_000_000, readRatio: 0.999 };

const videoStreaming: StudyConfig = {
  id: "video-streaming",
  title: "Video streaming",
  starter: design(
    VIDEO_PEAK,
    [node("client-1", "client", 0, 140), node("appServer-1", "appServer", 260, 140), node("objectStore-1", "objectStore", 520, 140)],
    [edge("client-1", "appServer-1"), edge("appServer-1", "objectStore-1")],
  ),
  solution: design(
    VIDEO_PEAK,
    [
      node("client-1", "client", 0, 140),
      node("cdn-1", "cdn", 200, 140, { replicas: 8, hitRatio: 0.98 }),
      node("loadBalancer-1", "loadBalancer", 400, 140, { replicas: 2 }),
      node("appServer-1", "appServer", 600, 140, { replicas: 32 }),
      node("objectStore-1", "objectStore", 1000, 140, { replicas: 3, shards: 3 }),
      node("queue-1", "queue", 800, 260, { replicas: 2 }),
      node("appServer-2", "appServer", 1000, 260, { replicas: 10 }),
    ],
    [
      edge("client-1", "cdn-1"),
      edge("cdn-1", "loadBalancer-1"),
      edge("loadBalancer-1", "appServer-1"),
      edge("appServer-1", "objectStore-1", "read"),
      edge("appServer-1", "queue-1", "write"),
      edge("queue-1", "appServer-2"),
      edge("appServer-2", "objectStore-1"),
    ],
  ),
  checks: [
    {
      id: "capacity",
      type: "capacity",
      label: "Serves 1,000,000 segment requests per second",
      hint: "No origin serves a million requests a second. Work out what fraction can be answered close to the viewer, and what is left for the origin.",
      workload: VIDEO_PEAK,
      maxErrorRate: 0.001,
      maxP99Ms: 800,
    },
    {
      id: "headroom",
      type: "headroom",
      label: "No component is above 80% load at peak",
      hint: "Find the busiest component. With a very high hit ratio the edge is still huge, and the origin storage is small but easy to overload.",
      workload: VIDEO_PEAK,
      maxUtilization: 0.8,
    },
    {
      id: "cdn",
      type: "has",
      label: "Delivers video segments from a CDN",
      hint: "Video is large, identical for every viewer, and read far more than written. That is the ideal case for caching close to users.",
      anyOf: ["cdn"],
    },
    {
      id: "storage",
      type: "has",
      label: "Stores the video files in object storage",
      hint: "Video files are large and written once. What store suits big blobs rather than rows?",
      anyOf: ["objectStore"],
    },
    {
      id: "transcode",
      type: "has",
      label: "Transcodes uploads through a queue",
      hint: "Converting a video into several qualities takes minutes. Nobody should wait for it inside the upload request.",
      anyOf: ["queue"],
    },
    {
      id: "backlog",
      type: "noBacklog",
      label: "Transcoding keeps up with uploads",
      hint: "Check the results for a growing backlog. If new videos wait longer and longer, there are too few workers.",
      workload: VIDEO_PEAK,
      maxBacklogRps: 1,
    },
    {
      id: "shards",
      type: "shards",
      label: "Partitions the storage",
      hint: "Even behind a CDN, the origin takes the misses. One storage partition can only serve so many reads.",
      kind: "objectStore",
      min: 2,
    },
    {
      id: "spof",
      type: "noSpof",
      label: "No single point of failure",
      hint: "Check the design review panel for components with only one copy.",
    },
    {
      id: "lose-app",
      type: "survivesLoss",
      label: "Survives losing an origin server",
      hint: "When one origin server fails, the rest take its share of the cache misses. Do they have the room?",
      kind: "appServer",
      workload: VIDEO_PEAK,
      maxErrorRate: 0.001,
    },
  ],
};

// ---------------------------------------------------------------------------
// Web crawler
// The frontier hands out about 20,000 URLs a second at peak. Roughly half are already known, so they
// need only a lookup (a read). The rest are fetched and stored (a write), about 10,000 new pages a
// second, or six billion a week. At 100 KB a page that is roughly 600 TB a week.
// ---------------------------------------------------------------------------
const CRAWL_PEAK: Workload = { rps: 20_000, readRatio: 0.5 };

const webCrawler: StudyConfig = {
  id: "web-crawler",
  title: "Web crawler",
  starter: design(
    CRAWL_PEAK,
    [node("client-1", "client", 0, 140), node("appServer-1", "appServer", 260, 140), node("objectStore-1", "objectStore", 520, 140)],
    [edge("client-1", "appServer-1"), edge("appServer-1", "objectStore-1")],
  ),
  solution: design(
    CRAWL_PEAK,
    [
      node("client-1", "client", 0, 140),
      node("queue-1", "queue", 200, 140, { replicas: 3 }),
      node("appServer-1", "appServer", 420, 140, { replicas: 28 }),
      node("cache-1", "cache", 680, 40, { replicas: 3, hitRatio: 0.95 }),
      node("nosqlDb-1", "nosqlDb", 920, 40, { replicas: 3, shards: 4 }),
      node("objectStore-1", "objectStore", 680, 250, { replicas: 3, shards: 5 }),
    ],
    [
      edge("client-1", "queue-1"),
      edge("queue-1", "appServer-1"),
      edge("appServer-1", "cache-1", "read"),
      edge("cache-1", "nosqlDb-1"),
      edge("appServer-1", "objectStore-1", "write"),
    ],
  ),
  checks: [
    {
      id: "capacity",
      type: "capacity",
      label: "Takes 20,000 URLs per second from the scheduler",
      hint: "The scheduler must never be told to wait. Decide where the URLs sit until a fetcher is free.",
      workload: CRAWL_PEAK,
      maxErrorRate: 0.001,
      maxP99Ms: 500,
    },
    {
      id: "headroom",
      type: "headroom",
      label: "No component is above 80% load at peak",
      hint: "Run the simulation and find the busiest component. Page storage is often the surprise.",
      workload: CRAWL_PEAK,
      maxUtilization: 0.8,
    },
    {
      id: "frontier",
      type: "has",
      label: "Holds the URL frontier in a queue",
      hint: "There are far more URLs waiting than fetchers to fetch them, and fetchers work at their own pace.",
      anyOf: ["queue"],
    },
    {
      id: "backlog",
      type: "noBacklog",
      label: "Fetchers and storage keep up",
      hint: "A growing backlog means the crawl falls behind the web. Check every consumer, including the one that stores pages.",
      workload: CRAWL_PEAK,
      maxBacklogRps: 1,
    },
    {
      id: "dedupe",
      type: "has",
      label: "Checks whether a URL was already seen, cheaply",
      hint: "Half the URLs are repeats. Asking a large database about each one is wasteful. What answers 'probably seen' from memory?",
      anyOf: ["cache"],
    },
    {
      id: "pages",
      type: "has",
      label: "Stores pages in object storage",
      hint: "Pages are large, written once and rarely changed. Pick a store built for blobs.",
      anyOf: ["objectStore"],
    },
    {
      id: "shards",
      type: "shards",
      label: "Partitions the page storage",
      hint: "Ten thousand page writes per second is more than a handful of storage nodes can take. Check the busiest component.",
      kind: "objectStore",
      min: 4,
    },
    {
      id: "spof",
      type: "noSpof",
      label: "No single point of failure",
      hint: "Check the design review panel for components with only one copy.",
    },
    {
      id: "lose-app",
      type: "survivesLoss",
      label: "Survives losing a fetcher",
      hint: "Fetchers fail often, because they talk to the open web. Can the rest still absorb the load?",
      kind: "appServer",
      workload: CRAWL_PEAK,
      maxErrorRate: 0.001,
    },
  ],
};

// ---------------------------------------------------------------------------
// File storage and sync
// 10M daily users, each syncing about 20 times a day: 2,300 operations per second on average, so
// roughly 10,000 at peak. 60% are reads (metadata and downloads) and 40% are block uploads.
// ---------------------------------------------------------------------------
const SYNC_PEAK: Workload = { rps: 10_000, readRatio: 0.6 };

const fileSync: StudyConfig = {
  id: "file-sync",
  title: "File storage and sync",
  starter: design(
    SYNC_PEAK,
    [node("client-1", "client", 0, 140), node("appServer-1", "appServer", 260, 140), node("objectStore-1", "objectStore", 520, 140)],
    [edge("client-1", "appServer-1"), edge("appServer-1", "objectStore-1")],
  ),
  solution: design(
    SYNC_PEAK,
    [
      node("client-1", "client", 0, 140),
      node("loadBalancer-1", "loadBalancer", 220, 140, { replicas: 2 }),
      node("appServer-1", "appServer", 440, 140, { replicas: 20 }),
      node("cache-1", "cache", 700, 40, { replicas: 2, hitRatio: 0.9 }),
      node("sqlDb-1", "sqlDb", 940, 40, { replicas: 2, shards: 2 }),
      node("objectStore-1", "objectStore", 700, 250, { replicas: 3, shards: 3 }),
      node("queue-1", "queue", 940, 250, { replicas: 2 }),
      node("appServer-2", "appServer", 1160, 250, { replicas: 8 }),
    ],
    [
      edge("client-1", "loadBalancer-1"),
      edge("loadBalancer-1", "appServer-1"),
      edge("appServer-1", "cache-1", "read"),
      edge("cache-1", "sqlDb-1"),
      edge("appServer-1", "objectStore-1", "write"),
      edge("objectStore-1", "queue-1", "write"),
      edge("queue-1", "appServer-2"),
    ],
  ),
  checks: [
    {
      id: "capacity",
      type: "capacity",
      label: "Handles 10,000 sync operations per second",
      hint: "Reads and writes are different jobs. Separate the file blocks from the information about the files, and give each its own path.",
      workload: SYNC_PEAK,
      maxErrorRate: 0.001,
      maxP99Ms: 600,
    },
    {
      id: "headroom",
      type: "headroom",
      label: "No component is above 80% load at peak",
      hint: "Run the simulation and read off the busiest component. Block storage is usually it.",
      workload: SYNC_PEAK,
      maxUtilization: 0.8,
    },
    {
      id: "blocks",
      type: "has",
      label: "Stores file blocks in object storage",
      hint: "Files are split into chunks that are written once and rarely changed. What store is built for blobs?",
      anyOf: ["objectStore"],
    },
    {
      id: "metadata",
      type: "has",
      label: "Keeps file metadata in a database",
      hint: "Names, folders, versions and which chunks make up a file are small records that need to be queried and updated consistently.",
      anyOf: ["sqlDb", "nosqlDb"],
    },
    {
      id: "cache",
      type: "has",
      label: "Caches metadata reads",
      hint: "Clients ask what changed far more often than anything changes. Keep those answers off the main database.",
      anyOf: ["cache"],
    },
    {
      id: "notify",
      type: "has",
      label: "Tells other devices about changes through a queue",
      hint: "When one device saves a file, the others must hear about it, but the saver should not wait for that.",
      anyOf: ["queue"],
    },
    {
      id: "backlog",
      type: "noBacklog",
      label: "Notifications keep up with uploads",
      hint: "A growing backlog means devices learn about changes later and later. Check the consumers of the queue.",
      workload: SYNC_PEAK,
      maxBacklogRps: 1,
    },
    {
      id: "shards",
      type: "shards",
      label: "Partitions the block storage",
      hint: "Every uploaded block is a write. A single storage partition can only take so many.",
      kind: "objectStore",
      min: 2,
    },
    {
      id: "spof",
      type: "noSpof",
      label: "No single point of failure",
      hint: "Check the design review panel for components with only one copy.",
    },
    {
      id: "lose-app",
      type: "survivesLoss",
      label: "Survives losing an app server",
      hint: "When one server fails, the rest take its share. Do they have the room?",
      kind: "appServer",
      workload: SYNC_PEAK,
      maxErrorRate: 0.001,
    },
  ],
};

// ---------------------------------------------------------------------------
// Ride sharing
// 300,000 drivers online at peak, each reporting a location every 4 seconds: 75,000 location writes
// per second. Riders searching for nearby drivers add about 5,000 reads per second.
// ---------------------------------------------------------------------------
const RIDE_PEAK: Workload = { rps: 80_000, readRatio: 0.06 };

const rideSharing: StudyConfig = {
  id: "ride-sharing",
  title: "Ride sharing",
  starter: design(
    RIDE_PEAK,
    [node("client-1", "client", 0, 120), node("appServer-1", "appServer", 260, 120), node("sqlDb-1", "sqlDb", 520, 120)],
    [edge("client-1", "appServer-1"), edge("appServer-1", "sqlDb-1")],
  ),
  solution: design(
    RIDE_PEAK,
    [
      node("client-1", "client", 0, 120),
      node("loadBalancer-1", "loadBalancer", 220, 120, { replicas: 3 }),
      node("appServer-1", "appServer", 440, 120, { replicas: 110 }),
      node("cache-1", "cache", 700, 120, { replicas: 2, shards: 4 }),
    ],
    [edge("client-1", "loadBalancer-1"), edge("loadBalancer-1", "appServer-1"), edge("appServer-1", "cache-1")],
  ),
  checks: [
    {
      id: "capacity",
      type: "capacity",
      label: "Takes 80,000 location updates and searches per second",
      hint: "About 94% of this traffic is writes of a position that is stale a few seconds later. Think about where such data should live.",
      workload: RIDE_PEAK,
      maxErrorRate: 0.001,
      maxP99Ms: 400,
    },
    {
      id: "headroom",
      type: "headroom",
      label: "No component is above 80% load at peak",
      hint: "Find the busiest component. Connection servers and the location index each have limits.",
      workload: RIDE_PEAK,
      maxUtilization: 0.8,
    },
    {
      id: "balancer",
      type: "has",
      label: "Spreads connections with a load balancer",
      hint: "Hundreds of servers hold the drivers' connections. Something must share new connections among them.",
      anyOf: ["loadBalancer"],
    },
    {
      id: "index",
      type: "has",
      label: "Keeps live locations in an in-memory index",
      hint: "A driver's position is only useful for seconds. A durable database makes every update pay for permanence it does not need.",
      anyOf: ["cache"],
    },
    {
      id: "shards",
      type: "shards",
      label: "Partitions the index, for example by area",
      hint: "Riders only look for drivers nearby, so the data can be split by geography. One node cannot take every update in the world.",
      kind: "cache",
      min: 4,
    },
    {
      id: "lose-index",
      type: "survivesLoss",
      label: "Survives losing an index node",
      hint: "Drivers report again in a few seconds, so a lost copy heals itself, but only if the remaining copy can carry the load meanwhile.",
      kind: "cache",
      workload: RIDE_PEAK,
      maxErrorRate: 0.001,
    },
    {
      id: "lose-app",
      type: "survivesLoss",
      label: "Survives losing a connection server",
      hint: "Drivers reconnect elsewhere when a server fails. Can the others absorb them?",
      kind: "appServer",
      workload: RIDE_PEAK,
      maxErrorRate: 0.001,
    },
    {
      id: "spof",
      type: "noSpof",
      label: "No single point of failure",
      hint: "Check the design review panel for components with only one copy.",
    },
  ],
};

// ---------------------------------------------------------------------------
// Payments
// 5,000 requests per second at peak: half payment attempts (writes), half status lookups (reads).
// Correctness matters more than raw throughput: every write is a ledger change.
// ---------------------------------------------------------------------------
const PAY_PEAK: Workload = { rps: 5_000, readRatio: 0.5 };

const payments: StudyConfig = {
  id: "payments",
  title: "Payments",
  starter: design(
    PAY_PEAK,
    [node("client-1", "client", 0, 140), node("appServer-1", "appServer", 260, 140), node("sqlDb-1", "sqlDb", 520, 140)],
    [edge("client-1", "appServer-1"), edge("appServer-1", "sqlDb-1")],
  ),
  solution: design(
    PAY_PEAK,
    [
      node("client-1", "client", 0, 140),
      node("loadBalancer-1", "loadBalancer", 200, 140, { replicas: 2 }),
      node("appServer-1", "appServer", 400, 140, { replicas: 16 }),
      node("cache-1", "cache", 620, 40, { replicas: 2, hitRatio: 0.8 }),
      node("sqlDb-1", "sqlDb", 820, 140, { replicas: 2, shards: 4 }),
      node("queue-1", "queue", 1020, 140, { replicas: 2 }),
      node("appServer-2", "appServer", 1220, 140, { replicas: 6 }),
      node("nosqlDb-1", "nosqlDb", 1420, 140, { replicas: 3 }),
    ],
    [
      edge("client-1", "loadBalancer-1"),
      edge("loadBalancer-1", "appServer-1"),
      edge("appServer-1", "cache-1", "read"),
      edge("cache-1", "sqlDb-1"),
      edge("appServer-1", "sqlDb-1", "write"),
      edge("sqlDb-1", "queue-1", "write"),
      edge("queue-1", "appServer-2"),
      edge("appServer-2", "nosqlDb-1"),
    ],
  ),
  checks: [
    {
      id: "capacity",
      type: "capacity",
      label: "Handles 5,000 requests per second",
      hint: "Half of these change the ledger. Check how much write capacity a single-leader database has, and what raises it.",
      workload: PAY_PEAK,
      maxErrorRate: 0.001,
      maxP99Ms: 500,
    },
    {
      id: "headroom",
      type: "headroom",
      label: "No component is above 80% load at peak",
      hint: "Run the simulation and find the busiest component. The ledger database is the one to watch.",
      workload: PAY_PEAK,
      maxUtilization: 0.8,
    },
    {
      id: "ledger",
      type: "has",
      label: "Records payments in a transactional SQL database",
      hint: "Money needs atomic, consistent updates: a transfer either debits and credits, or does neither. What offers that?",
      anyOf: ["sqlDb"],
    },
    {
      id: "shards",
      type: "shards",
      label: "Partitions the ledger",
      hint: "Replicas copy a single-leader database but do not raise its write capacity. What does?",
      kind: "sqlDb",
      min: 2,
    },
    {
      id: "status",
      type: "has",
      label: "Serves status lookups from a cache",
      hint: "People refresh a payment's status constantly. That should not load the ledger.",
      anyOf: ["cache"],
    },
    {
      id: "outbox",
      type: "has",
      label: "Passes committed payments to side effects through a queue",
      hint: "After the ledger commits, other systems must hear about it: the payment provider, receipts, fraud checks. A crash must not lose that message.",
      anyOf: ["queue"],
    },
    {
      id: "backlog",
      type: "noBacklog",
      label: "Downstream workers keep up",
      hint: "A growing backlog means customers wait longer for receipts and payouts. Check the workers.",
      workload: PAY_PEAK,
      maxBacklogRps: 1,
    },
    {
      id: "spof",
      type: "noSpof",
      label: "No single point of failure",
      hint: "Check the design review panel. A payment system that goes down loses money and trust.",
    },
    {
      id: "lose-db",
      type: "survivesLoss",
      label: "Survives losing a ledger replica",
      hint: "A database with one copy is down when that copy is. Add a replica.",
      kind: "sqlDb",
      workload: PAY_PEAK,
      maxErrorRate: 0.001,
    },
    {
      id: "lose-app",
      type: "survivesLoss",
      label: "Survives losing an app server",
      hint: "When one server fails, the others take its share. Do they have the room?",
      kind: "appServer",
      workload: PAY_PEAK,
      maxErrorRate: 0.001,
    },
  ],
};

// ---------------------------------------------------------------------------
// Distributed key-value store
// A shared store for many services: 200,000 operations per second at peak, 80% reads. Clients route
// requests themselves, so there is no application tier, only a hot-key cache in front of the nodes.
// ---------------------------------------------------------------------------
const KV_PEAK: Workload = { rps: 200_000, readRatio: 0.8 };

const keyValueStore: StudyConfig = {
  id: "key-value-store",
  title: "Distributed key-value store",
  starter: design(
    KV_PEAK,
    [node("client-1", "client", 0, 140), node("appServer-1", "appServer", 260, 140), node("sqlDb-1", "sqlDb", 520, 140)],
    [edge("client-1", "appServer-1"), edge("appServer-1", "sqlDb-1")],
  ),
  solution: design(
    KV_PEAK,
    [
      node("client-1", "client", 0, 140),
      node("cache-1", "cache", 260, 140, { replicas: 3, shards: 4, hitRatio: 0.7 }),
      node("nosqlDb-1", "nosqlDb", 540, 140, { replicas: 3, shards: 6 }),
    ],
    [edge("client-1", "cache-1"), edge("cache-1", "nosqlDb-1")],
  ),
  checks: [
    {
      id: "capacity",
      type: "capacity",
      label: "Handles 200,000 operations per second within 50 ms",
      hint: "Neither a relational database nor a layer of application servers is built for this rate. What scales reads and writes by adding nodes?",
      workload: KV_PEAK,
      maxErrorRate: 0.001,
      maxP99Ms: 50,
    },
    {
      id: "headroom",
      type: "headroom",
      label: "No component is above 80% load at peak",
      hint: "Find the busiest component. Reads and writes both count towards it.",
      workload: KV_PEAK,
      maxUtilization: 0.8,
    },
    {
      id: "store",
      type: "has",
      label: "Stores data in a scalable NoSQL store",
      hint: "A key-value workload has no joins, and needs to grow by adding machines.",
      anyOf: ["nosqlDb"],
    },
    {
      id: "shards",
      type: "shards",
      label: "Partitions the keys across at least four shards",
      hint: "Hash each key to a partition, ideally with consistent hashing so adding a node moves little data.",
      kind: "nosqlDb",
      min: 4,
    },
    {
      id: "hot",
      type: "has",
      label: "Shields the nodes from hot keys with a cache",
      hint: "A few keys get far more traffic than the rest. A cache absorbs them so one node is not overwhelmed.",
      anyOf: ["cache"],
    },
    {
      id: "lose-node",
      type: "survivesLoss",
      label: "Survives losing a storage replica",
      hint: "Every key must live on several nodes. After one is lost, can the others carry the load?",
      kind: "nosqlDb",
      workload: KV_PEAK,
      maxErrorRate: 0.001,
    },
    {
      id: "lose-cache",
      type: "survivesLoss",
      label: "Survives losing a cache node",
      hint: "If the cache layer loses a node, can the rest carry it, and can the store cope with the extra misses?",
      kind: "cache",
      workload: KV_PEAK,
      maxErrorRate: 0.001,
    },
    {
      id: "spof",
      type: "noSpof",
      label: "No single point of failure",
      hint: "Check the design review panel for components with only one copy.",
    },
  ],
};

// ---------------------------------------------------------------------------
// Ticket booking
// A popular on-sale: 30,000 requests per second at peak, 85% of them people browsing seat availability
// and 15% trying to hold or book a seat. Seats must never be sold twice.
// ---------------------------------------------------------------------------
const TICKET_PEAK: Workload = { rps: 30_000, readRatio: 0.85 };

const ticketBooking: StudyConfig = {
  id: "ticket-booking",
  title: "Ticket booking",
  starter: design(
    TICKET_PEAK,
    [node("client-1", "client", 0, 140), node("appServer-1", "appServer", 260, 140), node("sqlDb-1", "sqlDb", 520, 140)],
    [edge("client-1", "appServer-1"), edge("appServer-1", "sqlDb-1")],
  ),
  solution: design(
    TICKET_PEAK,
    [
      node("client-1", "client", 0, 140),
      node("cdn-1", "cdn", 200, 140, { replicas: 2, hitRatio: 0.8 }),
      node("loadBalancer-1", "loadBalancer", 400, 140, { replicas: 2 }),
      node("appServer-1", "appServer", 600, 140, { replicas: 20 }),
      node("cache-1", "cache", 860, 40, { replicas: 2, hitRatio: 0.9 }),
      node("queue-1", "queue", 860, 250, { replicas: 2 }),
      node("appServer-2", "appServer", 1080, 250, { replicas: 8 }),
      node("sqlDb-1", "sqlDb", 1320, 140, { replicas: 2, shards: 8 }),
    ],
    [
      edge("client-1", "cdn-1"),
      edge("cdn-1", "loadBalancer-1"),
      edge("loadBalancer-1", "appServer-1"),
      edge("appServer-1", "cache-1", "read"),
      edge("cache-1", "sqlDb-1"),
      edge("appServer-1", "queue-1", "write"),
      edge("queue-1", "appServer-2"),
      edge("appServer-2", "sqlDb-1"),
    ],
  ),
  checks: [
    {
      id: "capacity",
      type: "capacity",
      label: "Survives the on-sale rush of 30,000 requests per second",
      hint: "Most people are only looking. Decide what can be answered without touching the database that guards the seats.",
      workload: TICKET_PEAK,
      maxErrorRate: 0.001,
      maxP99Ms: 400,
    },
    {
      id: "headroom",
      type: "headroom",
      label: "No component is above 80% load at peak",
      hint: "Find the busiest component. The database that guards the seats is the scarce one.",
      workload: TICKET_PEAK,
      maxUtilization: 0.8,
    },
    {
      id: "edge",
      type: "has",
      label: "Serves event pages from a CDN",
      hint: "The page describing the event is the same for everyone and does not change during the sale.",
      anyOf: ["cdn"],
    },
    {
      id: "cache",
      type: "has",
      label: "Serves seat availability from a cache",
      hint: "Browsing needs to be quick, and a slightly stale 'seats left' is fine. The booking itself is where exactness matters.",
      anyOf: ["cache"],
    },
    {
      id: "queue",
      type: "has",
      label: "Queues booking attempts into the database",
      hint: "Only so many bookings per second can be safely checked against the seat inventory. What absorbs the rush and meters it in?",
      anyOf: ["queue"],
    },
    {
      id: "backlog",
      type: "noBacklog",
      label: "Bookings are processed as fast as they arrive",
      hint: "A queue that keeps growing means people wait ever longer for a yes or no. Check the workers and the database behind them.",
      workload: TICKET_PEAK,
      maxBacklogRps: 1,
    },
    {
      id: "inventory",
      type: "has",
      label: "Keeps seat inventory in a transactional SQL database",
      hint: "Two people must never get the same seat. Which store can check and reserve in one atomic step?",
      anyOf: ["sqlDb"],
    },
    {
      id: "shards",
      type: "shards",
      label: "Partitions the inventory, for example by event",
      hint: "Replicas do not raise the write capacity of a single-leader database. Shards do.",
      kind: "sqlDb",
      min: 4,
    },
    {
      id: "spof",
      type: "noSpof",
      label: "No single point of failure",
      hint: "Check the design review panel for components with only one copy.",
    },
    {
      id: "lose-app",
      type: "survivesLoss",
      label: "Survives losing an app server",
      hint: "When one server fails, the rest take its share. Do they have the room?",
      kind: "appServer",
      workload: TICKET_PEAK,
      maxErrorRate: 0.001,
    },
    {
      id: "lose-db",
      type: "survivesLoss",
      label: "Survives losing an inventory replica",
      hint: "A database with one copy is down when that copy is. Add a replica.",
      kind: "sqlDb",
      workload: TICKET_PEAK,
      maxErrorRate: 0.001,
    },
  ],
};

export const STUDIES: readonly StudyConfig[] = [
  urlShortener,
  rateLimiter,
  newsFeed,
  typeahead,
  notificationSystem,
  fileSync,
  chatSystem,
  videoStreaming,
  webCrawler,
  rideSharing,
  payments,
  keyValueStore,
  ticketBooking,
];

export const findStudy = (id: string): StudyConfig | undefined => STUDIES.find((s) => s.id === id);
