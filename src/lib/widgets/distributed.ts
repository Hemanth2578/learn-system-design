/** Pure models for the advanced lessons: consensus, transactions, conflicts, gossip, locks, multi-region. */
import { seededRandom } from "./caching";

// ---------------------------------------------------------------------------
// Consensus: quorums and leader elections
// ---------------------------------------------------------------------------
/** A strict majority of the whole cluster, counting nodes that are down. */
export const quorumSize = (clusterSize: number): number => Math.floor(clusterSize / 2) + 1;

export const faultsTolerated = (clusterSize: number): number => clusterSize - quorumSize(clusterSize);

/** `groups` are the sizes of the groups of nodes that can still talk to each other. */
export function electionOutcome(clusterSize: number, groups: readonly number[]): { size: number; canElect: boolean }[] {
  return groups.map((size) => ({ size, canElect: size >= quorumSize(clusterSize) }));
}

/**
 * Several nodes time out at once and each asks for votes. Every candidate votes for itself, and the other voters
 * are shared out between candidates. A candidate needs a majority of the whole cluster.
 */
export function voteSplit(voters: number, candidates: number, clusterSize: number): { votes: number[]; winner: number | null } {
  const spare = Math.max(0, voters - candidates);
  const votes = Array.from({ length: candidates }, (_, c) => 1 + Math.floor(spare / candidates) + (c < spare % candidates ? 1 : 0));
  const needed = quorumSize(clusterSize);
  const best = votes.findIndex((v) => v >= needed);
  return { votes, winner: best === -1 ? null : best };
}

// ---------------------------------------------------------------------------
// Distributed transactions: two-phase commit and sagas
// ---------------------------------------------------------------------------
export interface TwoPhaseInput {
  readonly votes: readonly ("yes" | "no")[];
  readonly coordinatorCrashesAfterPrepare: boolean;
}

export interface TwoPhaseResult {
  readonly decision: "commit" | "abort" | "blocked";
  readonly participants: ("committed" | "aborted" | "waiting")[];
}

export function twoPhaseCommit(i: TwoPhaseInput): TwoPhaseResult {
  const everyoneAgrees = i.votes.every((v) => v === "yes");
  if (!everyoneAgrees) return { decision: "abort", participants: i.votes.map(() => "aborted") };
  // Participants that voted yes must keep their locks until they hear the decision, however long that takes.
  if (i.coordinatorCrashesAfterPrepare) return { decision: "blocked", participants: i.votes.map(() => "waiting") };
  return { decision: "commit", participants: i.votes.map(() => "committed") };
}

export interface SagaStep {
  readonly name: string;
  readonly fails: boolean;
}

export interface SagaResult {
  readonly log: { step: string; action: "done" | "failed" | "compensated" }[];
  readonly outcome: "completed" | "rolled back";
}

/** Each step commits on its own. If one fails, the steps already done are undone in reverse order. */
export function runSaga(steps: readonly SagaStep[]): SagaResult {
  const log: SagaResult["log"] = [];
  const done: string[] = [];
  for (const step of steps) {
    if (step.fails) {
      log.push({ step: step.name, action: "failed" });
      for (const earlier of [...done].reverse()) log.push({ step: earlier, action: "compensated" });
      return { log, outcome: "rolled back" };
    }
    log.push({ step: step.name, action: "done" });
    done.push(step.name);
  }
  return { log, outcome: "completed" };
}

// ---------------------------------------------------------------------------
// Conflict resolution: vector clocks, last write wins, CRDT counters
// ---------------------------------------------------------------------------
export type Clock = Readonly<Record<string, number>>;
export type ClockOrder = "before" | "after" | "equal" | "concurrent";

export const tick = (clock: Clock, node: string): Clock => ({ ...clock, [node]: (clock[node] ?? 0) + 1 });

export function mergeClocks(a: Clock, b: Clock): Clock {
  const merged: Record<string, number> = { ...a };
  for (const [node, count] of Object.entries(b)) merged[node] = Math.max(merged[node] ?? 0, count);
  return merged;
}

/** "before" means every count in a is at most the one in b, so b saw everything a did. Neither side is ahead when concurrent. */
export function compareClocks(a: Clock, b: Clock): ClockOrder {
  const nodes = new Set([...Object.keys(a), ...Object.keys(b)]);
  let aAhead = false;
  let bAhead = false;
  for (const node of nodes) {
    const x = a[node] ?? 0;
    const y = b[node] ?? 0;
    if (x > y) aAhead = true;
    if (y > x) bAhead = true;
  }
  if (aAhead && bAhead) return "concurrent";
  if (aAhead) return "after";
  if (bAhead) return "before";
  return "equal";
}

export interface Versioned<T> {
  readonly value: T;
  readonly time: number;
  readonly node: string;
}

/** The later timestamp wins. One side's concurrent update is silently thrown away. */
export function lastWriteWins<T>(a: Versioned<T>, b: Versioned<T>): Versioned<T> {
  if (a.time !== b.time) return a.time > b.time ? a : b;
  return a.node > b.node ? a : b;
}

/** A grow-only counter CRDT: each replica counts its own increments, and merging takes the maximum per replica. */
export type GCounter = Clock;
export const gIncrement = (counter: GCounter, node: string, by = 1): GCounter => ({ ...counter, [node]: (counter[node] ?? 0) + by });
export const gMerge = (a: GCounter, b: GCounter): GCounter => mergeClocks(a, b);
export const gValue = (counter: GCounter): number => Object.values(counter).reduce((s, n) => s + n, 0);

// ---------------------------------------------------------------------------
// Gossip and failure detection
// ---------------------------------------------------------------------------
/** Number of informed nodes after each round, starting with one node that knows. */
export function gossipSpread(nodes: number, fanout: number, seed = 1, maxRounds = 200): number[] {
  const random = seededRandom(seed);
  let informed = new Set<number>([0]);
  const counts = [1];
  while (informed.size < nodes && counts.length <= maxRounds) {
    const next = new Set(informed);
    for (const node of informed) {
      for (let f = 0; f < fanout; f++) {
        let peer = Math.floor(random() * (nodes - 1));
        if (peer >= node) peer++; // never pick yourself
        next.add(peer);
      }
    }
    informed = next;
    counts.push(informed.size);
  }
  return counts;
}

/** Nodes not heard from within the timeout. */
export function suspects(lastSeen: Readonly<Record<string, number>>, now: number, timeoutMs: number): string[] {
  return Object.entries(lastSeen)
    .filter(([, seen]) => now - seen > timeoutMs)
    .map(([node]) => node)
    .sort();
}

// ---------------------------------------------------------------------------
// Distributed locks: leases and fencing tokens
// ---------------------------------------------------------------------------
export interface LockInput {
  readonly ttlMs: number;
  /** How long client A freezes (a long pause or network stall) after taking the lock. */
  readonly pauseMs: number;
  readonly fencing: boolean;
}

export interface LockEvent {
  readonly t: number;
  readonly who: "A" | "B" | "lock" | "storage";
  readonly text: string;
}

export function simulateLockPause(i: LockInput): { events: LockEvent[]; corrupted: boolean } {
  const events: LockEvent[] = [
    { t: 0, who: "A", text: "takes the lock with fencing token 1" },
    { t: 0, who: "A", text: `freezes for ${i.pauseMs} ms` },
  ];
  const expired = i.pauseMs > i.ttlMs;

  if (expired) {
    events.push(
      { t: i.ttlMs, who: "lock", text: "lease expires" },
      { t: i.ttlMs, who: "B", text: "takes the lock with fencing token 2" },
      { t: i.ttlMs, who: "storage", text: "write from B (token 2) accepted" },
      { t: i.pauseMs, who: "A", text: "wakes up and still believes it holds the lock" },
    );
    events.push(
      i.fencing
        ? { t: i.pauseMs, who: "storage", text: "write from A (token 1) rejected: a newer token was already seen" }
        : { t: i.pauseMs, who: "storage", text: "write from A accepted, overwriting B's work" },
    );
  } else {
    events.push(
      { t: i.pauseMs, who: "A", text: "wakes up inside its lease and writes" },
      { t: i.pauseMs, who: "storage", text: "write from A (token 1) accepted" },
      { t: i.ttlMs, who: "lock", text: "lease expires, nobody else was holding it" },
    );
  }
  const ordered = events.map((e, order) => ({ e, order })).sort((x, y) => x.e.t - y.e.t || x.order - y.order).map((x) => x.e);
  return { events: ordered, corrupted: expired && !i.fencing };
}

// ---------------------------------------------------------------------------
// Multi-region
// ---------------------------------------------------------------------------
export const REGIONS = ["US East", "Europe", "Asia"] as const;

/** Illustrative round-trip times in milliseconds. Real values depend on routes and providers. */
export const RTT: readonly (readonly number[])[] = [
  [0, 80, 200],
  [80, 0, 130],
  [200, 130, 0],
];

export type Topology = "single-leader" | "quorum" | "active-active";

/** Time for a user in `origin` to see a write acknowledged. */
export function writeLatency(topology: Topology, origin: number, leader: number, localMs: number): number {
  if (topology === "active-active") return localMs;
  if (topology === "single-leader") return localMs + RTT[origin][leader];
  // Majority quorum: the write must reach the closest other region as well.
  const others = RTT[origin].filter((_, region) => region !== origin);
  return localMs + Math.min(...others);
}

export function readLatency(mode: "local" | "leader", origin: number, leader: number, localMs: number): number {
  return mode === "local" ? localMs : localMs + RTT[origin][leader];
}

/** RPO is how much recent data is lost, RTO is how long the service is down. */
export function failoverImpact(i: {
  replicationLagMs: number;
  detectionMs: number;
  promotionMs: number;
  synchronous: boolean;
}): { rpoMs: number; rtoMs: number } {
  return { rpoMs: i.synchronous ? 0 : i.replicationLagMs, rtoMs: i.detectionMs + i.promotionMs };
}
