/** Pure models for data-structure lessons: unique ids, Bloom filters, search, stream windows, consumer groups. */
import { hashKey } from "./partitioning";

// ---------------------------------------------------------------------------
// Snowflake-style unique ids: 41 bits of time, 10 bits of machine, 12 bits of sequence
// ---------------------------------------------------------------------------
export const SNOWFLAKE_EPOCH_MS = 1_700_000_000_000;
const MACHINE_LIMIT = 1024;
const SEQUENCE_LIMIT = 4096;
const TIME_SHIFT = MACHINE_LIMIT * SEQUENCE_LIMIT;

export interface SnowflakeParts {
  readonly timestampMs: number;
  readonly machineId: number;
  readonly sequence: number;
}

/** Ids exceed 2^53, so they are handled as decimal strings and BigInt. */
export function makeSnowflake(p: SnowflakeParts): string {
  if (!Number.isInteger(p.machineId) || p.machineId < 0 || p.machineId >= MACHINE_LIMIT) throw new RangeError("machine id needs 10 bits");
  if (!Number.isInteger(p.sequence) || p.sequence < 0 || p.sequence >= SEQUENCE_LIMIT) throw new RangeError("sequence needs 12 bits");
  const elapsed = p.timestampMs - SNOWFLAKE_EPOCH_MS;
  if (!Number.isInteger(elapsed) || elapsed < 0) throw new RangeError("timestamp is before the epoch");
  const id = BigInt(elapsed) * BigInt(TIME_SHIFT) + BigInt(p.machineId) * BigInt(SEQUENCE_LIMIT) + BigInt(p.sequence);
  return id.toString();
}

export function parseSnowflake(id: string): SnowflakeParts {
  const big = BigInt(id);
  return {
    timestampMs: Number(big / BigInt(TIME_SHIFT)) + SNOWFLAKE_EPOCH_MS,
    machineId: Number((big / BigInt(SEQUENCE_LIMIT)) % BigInt(MACHINE_LIMIT)),
    sequence: Number(big % BigInt(SEQUENCE_LIMIT)),
  };
}

export function compareIds(a: string, b: string): -1 | 0 | 1 {
  const x = BigInt(a);
  const y = BigInt(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

export interface IdRequest {
  readonly timestampMs: number;
  /** The 10-bit machine id written into the id. */
  readonly machineId: number;
  /** The physical machine making the request. Defaults to the machine id. Two nodes sharing an id can collide. */
  readonly node?: number;
}

/** Each machine counts up within a millisecond. If it runs out, it borrows the next millisecond. */
export function generateSnowflakes(requests: readonly IdRequest[]): { id: string; parts: SnowflakeParts }[] {
  const state = new Map<number, { timestampMs: number; sequence: number }>();
  return requests.map((r) => {
    const key = r.node ?? r.machineId;
    const previous = state.get(key);
    let timestampMs = Math.max(r.timestampMs, previous?.timestampMs ?? 0);
    let sequence = previous && previous.timestampMs === timestampMs ? previous.sequence + 1 : 0;
    if (sequence >= SEQUENCE_LIMIT) {
      timestampMs += 1;
      sequence = 0;
    }
    state.set(key, { timestampMs, sequence });
    const parts = { timestampMs, machineId: r.machineId, sequence };
    return { id: makeSnowflake(parts), parts };
  });
}

/** Birthday bound: the chance that at least two of `n` random `bits`-bit ids are equal. */
export function collisionProbability(bits: number, n: number): number {
  if (n < 2) return 0;
  return -Math.expm1((-n * (n - 1)) / (2 * 2 ** bits));
}

// ---------------------------------------------------------------------------
// Bloom filters
// ---------------------------------------------------------------------------
export interface BloomFilter {
  readonly bits: readonly boolean[];
  readonly hashes: number;
}

function mix(value: number): number {
  let x = value >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
}

/** Double hashing: two hashes give as many bit positions as needed. */
function positions(item: string, m: number, k: number): number[] {
  const hash = hashKey(item);
  const h1 = hash % m;
  // Both operands stay unsigned and non-negative, and the step is never 0, so positions never collapse.
  const h2 = m > 1 ? (mix(hash) % (m - 1)) + 1 : 0;
  return Array.from({ length: k }, (_, i) => (h1 + i * h2) % m);
}

export const createBloom = (bits: number, hashes: number): BloomFilter => ({ bits: new Array<boolean>(bits).fill(false), hashes });

export function bloomAdd(filter: BloomFilter, item: string): BloomFilter {
  const bits = [...filter.bits];
  for (const p of positions(item, bits.length, filter.hashes)) bits[p] = true;
  return { bits, hashes: filter.hashes };
}

/** False means definitely absent. True means probably present. */
export const bloomHas = (filter: BloomFilter, item: string): boolean =>
  positions(item, filter.bits.length, filter.hashes).every((p) => filter.bits[p]);

export const bloomFill = (filter: BloomFilter): number => filter.bits.filter(Boolean).length / filter.bits.length;

/** Expected false positive rate for m bits, n items and k hash functions. */
export const bloomFalsePositiveRate = (m: number, n: number, k: number): number => (1 - Math.exp((-k * n) / m)) ** k;

export const optimalHashCount = (m: number, n: number): number => Math.max(1, Math.round((m / n) * Math.LN2));

// ---------------------------------------------------------------------------
// Search with an inverted index
// ---------------------------------------------------------------------------
const STOP_WORDS = new Set(["the", "a", "an", "and", "or", "of", "to", "in", "is", "it", "for", "on", "with", "are", "as", "at"]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 0 && !STOP_WORDS.has(w));
}

export interface SearchIndex {
  /** term -> (document id -> how many times it appears) */
  readonly postings: ReadonlyMap<string, ReadonlyMap<number, number>>;
  readonly documents: number;
}

export function buildIndex(docs: readonly string[]): SearchIndex {
  const postings = new Map<string, Map<number, number>>();
  docs.forEach((text, doc) => {
    for (const term of tokenize(text)) {
      const entry = postings.get(term) ?? new Map<number, number>();
      entry.set(doc, (entry.get(doc) ?? 0) + 1);
      postings.set(term, entry);
    }
  });
  return { postings, documents: docs.length };
}

export const postingList = (index: SearchIndex, term: string): number[] => [...(index.postings.get(term)?.keys() ?? [])].sort((a, b) => a - b);

export interface Hit {
  readonly doc: number;
  readonly score: number;
}

/** Documents containing every query term, ranked by TF-IDF: frequent in the document, rare overall. */
export function search(index: SearchIndex, query: string): Hit[] {
  const terms = [...new Set(tokenize(query))];
  if (terms.length === 0) return [];
  const lists = terms.map((t) => index.postings.get(t));
  if (lists.some((l) => l === undefined)) return [];

  const [first, ...rest] = lists as ReadonlyMap<number, number>[];
  const hits: Hit[] = [];
  for (const doc of first.keys()) {
    if (!rest.every((l) => l.has(doc))) continue;
    const score = terms.reduce((total, term, i) => {
      const entry = (lists[i] as ReadonlyMap<number, number>);
      const idf = Math.log(1 + index.documents / entry.size);
      return total + (entry.get(doc) as number) * idf;
    }, 0);
    hits.push({ doc, score });
  }
  return hits.sort((a, b) => b.score - a.score || a.doc - b.doc);
}

// ---------------------------------------------------------------------------
// Stream processing windows
// ---------------------------------------------------------------------------
export interface StreamEvent {
  /** When it happened. */
  readonly eventTime: number;
  /** When the processor saw it. Events are given in arrival order. */
  readonly arrivalTime: number;
  readonly value: number;
}

export interface WindowResult {
  readonly start: number;
  readonly end: number;
  readonly count: number;
  readonly sum: number;
}

/**
 * Fixed, non-overlapping windows by event time. The watermark trails the newest event time by `allowedLateness`.
 * An event that arrives after the watermark has passed the end of its window is late and is dropped.
 */
export function tumblingWindows(
  events: readonly StreamEvent[],
  size: number,
  allowedLateness: number,
): { windows: WindowResult[]; late: StreamEvent[] } {
  const windows = new Map<number, { count: number; sum: number }>();
  const late: StreamEvent[] = [];
  let newest = -Infinity;

  for (const e of events) {
    const start = Math.floor(e.eventTime / size) * size;
    const watermark = newest - allowedLateness;
    if (start + size <= watermark) {
      late.push(e);
    } else {
      const w = windows.get(start) ?? { count: 0, sum: 0 };
      windows.set(start, { count: w.count + 1, sum: w.sum + e.value });
    }
    newest = Math.max(newest, e.eventTime);
  }

  return {
    windows: [...windows.entries()].sort((a, b) => a[0] - b[0]).map(([start, w]) => ({ start, end: start + size, ...w })),
    late,
  };
}

/** Overlapping windows: a window of `size` that starts every `slide`. An event can fall in several. */
export function slidingCounts(events: readonly StreamEvent[], size: number, slide: number): WindowResult[] {
  if (events.length === 0) return [];
  const last = Math.max(...events.map((e) => e.eventTime));
  const result: WindowResult[] = [];
  for (let start = 0; start <= last; start += slide) {
    const inside = events.filter((e) => e.eventTime >= start && e.eventTime < start + size);
    result.push({ start, end: start + size, count: inside.length, sum: inside.reduce((s, e) => s + e.value, 0) });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Consumer groups on a partitioned log
// ---------------------------------------------------------------------------
/** Partition p goes to consumer p mod N. Simple and even, though it moves many partitions when N changes. */
export function assignPartitions(partitions: number, consumers: number): number[][] {
  if (consumers <= 0) return [];
  const assignment: number[][] = Array.from({ length: consumers }, () => []);
  for (let p = 0; p < partitions; p++) assignment[p % consumers].push(p);
  return assignment;
}

export const idleConsumers = (assignment: readonly number[][]): number => assignment.filter((a) => a.length === 0).length;

export function rebalanceMoves(before: readonly number[][], after: readonly number[][]): number {
  const owner = (assignment: readonly number[][]) => {
    const map = new Map<number, number>();
    assignment.forEach((parts, consumer) => parts.forEach((p) => map.set(p, consumer)));
    return map;
  };
  const was = owner(before);
  let moved = 0;
  for (const [partition, consumer] of owner(after)) if (was.get(partition) !== consumer) moved++;
  return moved;
}

export interface LagInput {
  readonly partitions: number;
  readonly consumers: number;
  readonly producePerPartition: number;
  /** Messages per second one consumer can process, shared across its partitions. */
  readonly consumePerConsumer: number;
  readonly seconds: number;
}

/** Messages waiting on each partition after `seconds`. */
export function consumerLag(i: LagInput): number[] {
  const assignment = assignPartitions(i.partitions, i.consumers);
  const share = new Array<number>(i.partitions).fill(0);
  for (const parts of assignment) for (const p of parts) share[p] = i.consumePerConsumer / parts.length;

  const lag = new Array<number>(i.partitions).fill(0);
  for (let s = 0; s < i.seconds; s++) {
    for (let p = 0; p < i.partitions; p++) lag[p] = Math.max(0, lag[p] + i.producePerPartition - share[p]);
  }
  return lag;
}
