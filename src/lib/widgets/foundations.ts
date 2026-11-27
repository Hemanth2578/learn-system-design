/** Pure models for the beginner lessons: estimation, request path, pagination, indexing, availability. */

const SECONDS_PER_DAY = 86_400;
const MINUTES_PER_YEAR = 525_600;

// ---------------------------------------------------------------------------
// Back-of-envelope estimation
// ---------------------------------------------------------------------------
export interface EstimateInput {
  readonly dailyUsers: number;
  readonly actionsPerUser: number;
  /** Fraction of actions that are reads, 0..1. */
  readonly readShare: number;
  readonly bytesPerWrite: number;
  /** Peak traffic as a multiple of the average. */
  readonly peakFactor: number;
  readonly years: number;
}

export interface Estimate {
  readonly avgQps: number;
  readonly peakQps: number;
  readonly peakReadQps: number;
  readonly peakWriteQps: number;
  readonly storageBytes: number;
  readonly egressBytesPerSec: number;
}

export function estimate(i: EstimateInput): Estimate {
  const actionsPerDay = i.dailyUsers * i.actionsPerUser;
  const avgQps = actionsPerDay / SECONDS_PER_DAY;
  const peakQps = avgQps * i.peakFactor;
  const writesPerDay = actionsPerDay * (1 - i.readShare);
  return {
    avgQps,
    peakQps,
    peakReadQps: peakQps * i.readShare,
    peakWriteQps: peakQps * (1 - i.readShare),
    storageBytes: writesPerDay * i.bytesPerWrite * 365 * i.years,
    egressBytesPerSec: peakQps * i.readShare * i.bytesPerWrite,
  };
}

/** 1500 becomes "1.5K", 2,340,000 becomes "2.34M". Powers of 1000, trailing zeros trimmed. */
export function formatSi(n: number): string {
  const units = ["", "K", "M", "G", "T", "P"];
  let value = n;
  let i = 0;
  while (Math.abs(value) >= 1000 && i < units.length - 1) {
    value /= 1000;
    i++;
  }
  const text = i === 0 ? String(Math.round(value)) : String(Number(value.toFixed(2)));
  return `${text}${units[i]}`;
}

// ---------------------------------------------------------------------------
// The path of one request
// ---------------------------------------------------------------------------
export interface PathOptions {
  readonly dnsCached: boolean;
  readonly useCdn: boolean;
  readonly cdnHit: boolean;
  /** An already-open, already-secured connection: no TCP or TLS handshake. */
  readonly keepAlive: boolean;
  readonly edgeRttMs: number;
  readonly originRttMs: number;
  readonly serverMs: number;
  readonly dbMs: number;
  readonly cacheHit: boolean;
}

export interface PathStep {
  readonly name: string;
  readonly ms: number;
}

const DNS_LOOKUP_MS = 30;
const EDGE_SERVE_MS = 2;
const CACHE_READ_MS = 1;

export function requestPath(o: PathOptions): { steps: PathStep[]; totalMs: number } {
  const rtt = o.useCdn ? o.edgeRttMs : o.originRttMs;
  const backend = o.serverMs + (o.cacheHit ? CACHE_READ_MS : o.dbMs);
  const steps: PathStep[] = [
    { name: "DNS lookup", ms: o.dnsCached ? 0 : DNS_LOOKUP_MS },
    { name: "TCP handshake", ms: o.keepAlive ? 0 : rtt },
    { name: "TLS handshake", ms: o.keepAlive ? 0 : rtt },
    { name: "Request and response", ms: rtt },
  ];
  if (o.useCdn && o.cdnHit) {
    steps.push({ name: "Served from the CDN edge", ms: EDGE_SERVE_MS });
  } else {
    if (o.useCdn) steps.push({ name: "CDN fetches from the origin", ms: o.originRttMs });
    steps.push({ name: o.cacheHit ? "Application and cache" : "Application and database", ms: backend });
  }
  return { steps, totalMs: steps.reduce((sum, s) => sum + s.ms, 0) };
}

// ---------------------------------------------------------------------------
// Pagination under change
// ---------------------------------------------------------------------------
export type PagingStrategy = "offset" | "cursor";

export interface PagingInput {
  readonly initial: number;
  readonly pageSize: number;
  readonly pages: number;
  readonly strategy: PagingStrategy;
  readonly mutation: "none" | "insert" | "delete";
  /** How many items are inserted or deleted at the top between page fetches. */
  readonly changesPerPage: number;
}

export interface PagingResult {
  readonly seen: number[];
  /** Items returned more than once. */
  readonly duplicates: number;
  /** Items that should have been returned but never were. */
  readonly missed: number;
}

/** A feed ordered newest first, with ids that grow over time. The client reads several pages while it changes. */
export function pageThrough(i: PagingInput): PagingResult {
  let items = Array.from({ length: i.initial }, (_, k) => i.initial - k);
  const original = new Set(items);
  const deleted = new Set<number>();
  let nextId = i.initial + 1;
  const seen: number[] = [];

  for (let page = 0; page < i.pages; page++) {
    const batch =
      i.strategy === "offset"
        ? items.slice(page * i.pageSize, (page + 1) * i.pageSize)
        : (page === 0 ? items : items.filter((id) => id < seen[seen.length - 1])).slice(0, i.pageSize);
    seen.push(...batch);

    if (i.mutation === "insert") {
      const added = Array.from({ length: i.changesPerPage }, () => nextId++).reverse();
      items = [...added, ...items];
    } else if (i.mutation === "delete") {
      for (const id of items.slice(0, i.changesPerPage)) deleted.add(id);
      items = items.slice(i.changesPerPage);
    }
  }

  const unique = new Set(seen);
  const lowest = Math.min(...seen);
  const expected = [...original].filter((id) => id >= lowest && !deleted.has(id));
  return {
    seen,
    duplicates: seen.length - unique.size,
    missed: expected.filter((id) => !unique.has(id)).length,
  };
}

// ---------------------------------------------------------------------------
// Database indexes
// ---------------------------------------------------------------------------
/** Levels in a B-tree that can hold `rows` entries at the given fanout. */
export function btreeDepth(rows: number, fanout = 100): number {
  let depth = 1;
  let capacity = fanout;
  while (capacity < rows) {
    capacity *= fanout;
    depth++;
  }
  return depth;
}

export interface QueryCostInput {
  readonly rows: number;
  /** Rows the query actually returns. */
  readonly matches: number;
  readonly indexed: boolean;
  readonly rowsPerPage?: number;
  readonly fanout?: number;
}

export function queryCost(i: QueryCostInput): { strategy: "full scan" | "index lookup"; pageReads: number } {
  const scan = Math.ceil(i.rows / (i.rowsPerPage ?? 100));
  if (!i.indexed) return { strategy: "full scan", pageReads: scan };
  // Walk the tree once, then fetch each matching row with a random read.
  const lookup = btreeDepth(i.rows, i.fanout) + i.matches;
  return lookup < scan ? { strategy: "index lookup", pageReads: lookup } : { strategy: "full scan", pageReads: scan };
}

/** Every insert also updates each index. */
export const writeAmplification = (indexes: number): number => 1 + indexes;

// ---------------------------------------------------------------------------
// Availability and error budgets
// ---------------------------------------------------------------------------
export const seriesAvailability = (parts: readonly number[]): number => parts.reduce((p, a) => p * a, 1);

export const parallelAvailability = (parts: readonly number[]): number => 1 - parts.reduce((p, a) => p * (1 - a), 1);

export const downtimeMinutesPerYear = (availability: number): number => (1 - availability) * MINUTES_PER_YEAR;

/** "Number of nines": 0.999 is 3. */
export const nines = (availability: number): number => (availability >= 1 ? Infinity : -Math.log10(1 - availability));

export const errorBudgetMinutes = (slo: number, windowDays: number): number => (1 - slo) * windowDays * 1440;

/** 1 means the budget lasts exactly the window. Above 1 it runs out early. */
export const burnRate = (badFraction: number, slo: number): number => badFraction / (1 - slo);

export const daysToExhaust = (burn: number, windowDays: number): number => (burn <= 0 ? Infinity : windowDays / burn);
