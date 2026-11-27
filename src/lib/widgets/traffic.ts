/** Pure models for traffic-handling lessons: balancing, consistent hashing, rate limiting, resilience, autoscaling. */
import { seededRandom } from "./caching";
import { hashKey } from "./partitioning";

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------------------
// Load balancing algorithms
// ---------------------------------------------------------------------------
export type Algorithm = "round-robin" | "random" | "least-connections" | "weighted" | "hash";

export interface BalanceInput {
  readonly algorithm: Algorithm;
  readonly weights: readonly number[];
  /** Service time of each request. One request arrives per tick. */
  readonly durations: readonly number[];
  readonly seed?: number;
}

export interface BalanceResult {
  readonly counts: number[];
  /** Total service time each server was given. */
  readonly work: number[];
  /** Busiest server's work relative to the average, after dividing by weight. 1 is perfectly even. */
  readonly imbalance: number;
}

const CLIENTS = 20;

/** Requests from one client always land on the same server. */
export const hashServer = (clientId: string, servers: number): number => hashKey(clientId) % servers;

/** Mostly cheap requests with a heavy one every `heavyEvery`. */
export function makeRequests(count: number, heavyEvery: number, light = 2, heavy = 20): number[] {
  return Array.from({ length: count }, (_, i) => ((i + 1) % heavyEvery === 0 ? heavy : light));
}

export function balance(i: BalanceInput): BalanceResult {
  const n = i.weights.length;
  const counts = new Array<number>(n).fill(0);
  const work = new Array<number>(n).fill(0);
  const finishing: number[][] = Array.from({ length: n }, () => []);
  const current = new Array<number>(n).fill(0); // smooth weighted round robin state
  const random = seededRandom(i.seed ?? 1);
  const totalWeight = sum(i.weights);

  i.durations.forEach((duration, t) => {
    for (const f of finishing) while (f.length > 0 && f[0] <= t) f.shift();

    let pick = 0;
    if (i.algorithm === "round-robin") pick = t % n;
    else if (i.algorithm === "random") pick = Math.floor(random() * n);
    else if (i.algorithm === "hash") pick = hashServer(`client-${t % CLIENTS}`, n);
    else if (i.algorithm === "least-connections") {
      pick = finishing.reduce((best, f, s) => (f.length < finishing[best].length ? s : best), 0);
    } else {
      for (let s = 0; s < n; s++) current[s] += i.weights[s];
      pick = current.reduce((best, c, s) => (c > current[best] ? s : best), 0);
      current[pick] -= totalWeight;
    }

    counts[pick]++;
    work[pick] += duration;
    finishing[pick].push(t + duration);
  });

  const normalised = work.map((w, s) => w / i.weights[s]);
  const mean = sum(normalised) / n;
  return { counts, work, imbalance: mean === 0 ? 1 : Math.max(...normalised) / mean };
}

// ---------------------------------------------------------------------------
// Consistent hashing
// ---------------------------------------------------------------------------
/** A finalizer that spreads similar keys across the whole 32-bit space. */
function scramble(value: number): number {
  let x = value >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
}

const position = (text: string): number => scramble(hashKey(text));

export interface RingPoint {
  readonly position: number;
  readonly node: string;
}

/** Each node is placed on the ring `vnodes` times, so its share of the ring is many small slices. */
export function buildRing(nodes: readonly string[], vnodes: number): RingPoint[] {
  return nodes
    .flatMap((node) => Array.from({ length: vnodes }, (_, v) => ({ position: position(`${node}#${v}`), node })))
    .sort((a, b) => a.position - b.position);
}

/** A key belongs to the first node clockwise from its position, wrapping around the end. */
export function lookupRing(ring: readonly RingPoint[], key: string): string | null {
  if (ring.length === 0) return null;
  const at = position(key);
  let lo = 0;
  let hi = ring.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ring[mid].position < at) lo = mid + 1;
    else hi = mid;
  }
  return ring[lo === ring.length ? 0 : lo].node;
}

export function ringLoads(ring: readonly RingPoint[], keys: readonly string[]): Record<string, number> {
  const loads: Record<string, number> = {};
  for (const p of ring) loads[p.node] = 0;
  for (const key of keys) {
    const node = lookupRing(ring, key);
    if (node !== null) loads[node]++;
  }
  return loads;
}

/** The naive scheme: hash modulo the number of nodes. */
export const modAssign = (nodes: readonly string[], key: string): string => nodes[position(key) % nodes.length];

export function movedFraction(keys: readonly string[], before: (key: string) => string, after: (key: string) => string): number {
  if (keys.length === 0) return 0;
  return keys.filter((k) => before(k) !== after(k)).length / keys.length;
}

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------
export type LimiterKind = "fixed-window" | "sliding-window" | "token-bucket" | "leaky-bucket";

export interface LimiterConfig {
  readonly kind: LimiterKind;
  /** Requests allowed per window, which is also the bucket size for the two bucket algorithms. */
  readonly limit: number;
  readonly windowMs: number;
}

export interface Decision {
  /** Arrival time. */
  readonly t: number;
  readonly allowed: boolean;
  /** When the request is actually let through. Later than `t` only for a leaky bucket, which queues. */
  readonly at: number;
}

export function runLimiter(cfg: LimiterConfig, arrivals: readonly number[]): Decision[] {
  const rate = cfg.limit / cfg.windowMs; // tokens per millisecond
  const interval = cfg.windowMs / cfg.limit;
  const counts = new Map<number, number>();
  let log: number[] = [];
  let tokens = cfg.limit;
  let last = arrivals[0] ?? 0;
  let lastDeparture = -Infinity;

  return arrivals.map((t) => {
    let allowed = false;
    let at = t;
    switch (cfg.kind) {
      case "fixed-window": {
        const window = Math.floor(t / cfg.windowMs);
        const used = counts.get(window) ?? 0;
        allowed = used < cfg.limit;
        if (allowed) counts.set(window, used + 1);
        break;
      }
      case "sliding-window": {
        log = log.filter((x) => x > t - cfg.windowMs);
        allowed = log.length < cfg.limit;
        if (allowed) log.push(t);
        break;
      }
      case "token-bucket": {
        tokens = Math.min(cfg.limit, tokens + (t - last) * rate);
        last = t;
        allowed = tokens >= 1;
        if (allowed) tokens -= 1;
        break;
      }
      case "leaky-bucket": {
        // Accepted requests leave at one per interval. Waiting longer than a window means the bucket is full.
        const departure = Math.max(t, lastDeparture + interval);
        allowed = departure - t < cfg.windowMs;
        if (allowed) {
          lastDeparture = departure;
          at = departure;
        }
        break;
      }
    }
    return { t, allowed, at };
  });
}

// ---------------------------------------------------------------------------
// Retries, backoff and circuit breakers
// ---------------------------------------------------------------------------
export function backoffDelays(attempts: number, baseMs: number, capMs: number, jitter: "none" | "full", seed = 1): number[] {
  const random = seededRandom(seed);
  return Array.from({ length: attempts }, (_, i) => {
    const exponential = Math.min(capMs, baseMs * 2 ** i);
    return jitter === "full" ? Math.floor(random() * exponential) : exponential;
  });
}

/** Expected requests sent per original request when each attempt fails with probability `f` and up to `r` retries are made. */
export function retryAmplification(failureRate: number, maxRetries: number): number {
  if (failureRate >= 1) return maxRetries + 1;
  return (1 - failureRate ** (maxRetries + 1)) / (1 - failureRate);
}

export type BreakerState = "closed" | "open" | "half-open";

export interface BreakerConfig {
  readonly failureThreshold: number;
  /** Calls rejected outright while the breaker is open, before it lets one probe through. */
  readonly cooldownCalls: number;
}

export interface BreakerCall {
  readonly state: BreakerState;
  readonly outcome: "ok" | "failed" | "rejected";
}

/** `backendOk[i]` says whether the dependency would have answered call i. */
export function simulateBreaker(backendOk: readonly boolean[], cfg: BreakerConfig): BreakerCall[] {
  let state: BreakerState = "closed";
  let failures = 0;
  let cooldown = 0;
  const open = () => {
    state = "open";
    cooldown = Math.max(1, cfg.cooldownCalls);
  };

  return backendOk.map((ok) => {
    if (state === "open") {
      cooldown--;
      const call: BreakerCall = { state: "open", outcome: "rejected" };
      if (cooldown === 0) state = "half-open";
      return call;
    }
    const call: BreakerCall = { state, outcome: ok ? "ok" : "failed" };
    if (state === "half-open") {
      if (ok) {
        state = "closed";
        failures = 0;
      } else open();
    } else if (ok) {
      failures = 0;
    } else if (++failures >= cfg.failureThreshold) {
      open();
    }
    return call;
  });
}

// ---------------------------------------------------------------------------
// Autoscaling and load shedding
// ---------------------------------------------------------------------------
export interface AutoscaleInput {
  /** Requests per tick. */
  readonly load: readonly number[];
  readonly capacityPerServer: number;
  readonly minServers: number;
  readonly maxServers: number;
  readonly targetUtilization: number;
  /** Ticks between asking for a server and it taking traffic. */
  readonly provisionDelay: number;
  /** Reject excess load early instead of letting every request slow down. */
  readonly shedLoad: boolean;
}

export interface AutoscaleTick {
  readonly load: number;
  readonly servers: number;
  readonly served: number;
  readonly dropped: number;
}

export function simulateAutoscale(i: AutoscaleInput): AutoscaleTick[] {
  let ready = i.minServers;
  const pending: { readyAt: number; count: number }[] = [];

  return i.load.map((load, t) => {
    for (const p of pending) if (p.readyAt === t) ready += p.count;
    const capacity = ready * i.capacityPerServer;
    // Past capacity, a server that tries to serve everyone serves almost no one in time.
    const served = load <= capacity || i.shedLoad ? Math.min(load, capacity) : (capacity * capacity) / load;

    const wanted = Math.min(i.maxServers, Math.max(i.minServers, Math.ceil(load / (i.capacityPerServer * i.targetUtilization))));
    const coming = sum(pending.filter((p) => p.readyAt > t).map((p) => p.count));
    if (wanted > ready + coming) pending.push({ readyAt: t + i.provisionDelay, count: wanted - ready - coming });
    else if (wanted < ready) ready = wanted;

    return { load, servers: ready, served, dropped: load - served };
  });
}
