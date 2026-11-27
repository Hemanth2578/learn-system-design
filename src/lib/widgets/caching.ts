export type Policy = "lru" | "lfu" | "fifo";
export type WorkloadKind = "uniform" | "skewed" | "scan";

export interface CacheRun {
  readonly hits: number;
  readonly misses: number;
  readonly hitRatio: number;
  /** Per access: true for a hit. */
  readonly outcomes: readonly boolean[];
  /** Keys still cached at the end. */
  readonly contents: readonly string[];
}

interface Entry {
  frequency: number;
  lastUsed: number;
  insertedAt: number;
}

/** Key to evict: LRU = oldest use, LFU = fewest uses (ties: oldest use), FIFO = oldest insertion. */
function victim(policy: Policy, entries: ReadonlyMap<string, Entry>): string {
  let best: string | null = null;
  let bestEntry: Entry | null = null;
  const worse = (a: Entry, b: Entry): boolean => {
    if (policy === "lru") return a.lastUsed < b.lastUsed;
    if (policy === "fifo") return a.insertedAt < b.insertedAt;
    return a.frequency < b.frequency || (a.frequency === b.frequency && a.lastUsed < b.lastUsed);
  };
  for (const [key, entry] of entries) {
    if (bestEntry === null || worse(entry, bestEntry)) {
      best = key;
      bestEntry = entry;
    }
  }
  return best as string;
}

export function runCache(policy: Policy, capacity: number, accesses: readonly string[]): CacheRun {
  const entries = new Map<string, Entry>();
  const outcomes: boolean[] = [];

  accesses.forEach((key, i) => {
    const existing = entries.get(key);
    if (existing) {
      existing.frequency += 1;
      existing.lastUsed = i;
      outcomes.push(true);
      return;
    }
    outcomes.push(false);
    if (capacity <= 0) return;
    if (entries.size >= capacity) entries.delete(victim(policy, entries));
    entries.set(key, { frequency: 1, lastUsed: i, insertedAt: i });
  });

  const hits = outcomes.filter(Boolean).length;
  return {
    hits,
    misses: outcomes.length - hits,
    hitRatio: outcomes.length === 0 ? 0 : hits / outcomes.length,
    outcomes,
    contents: [...entries.keys()],
  };
}

/** Small seeded PRNG (mulberry32) so a workload is the same on every render. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HOT_KEYS = 5;

/**
 * uniform: every key equally likely. skewed: a few keys get most traffic.
 * scan: a small hot set, touched repeatedly, interleaved with long one-off sweeps over everything else.
 */
export function makeWorkload(kind: WorkloadKind, length: number, keySpace: number, seed: number): string[] {
  const random = seededRandom(seed);
  const key = (n: number) => `k${n}`;
  if (kind === "uniform") return Array.from({ length }, () => key(Math.floor(random() * keySpace)));
  if (kind === "skewed") return Array.from({ length }, () => key(Math.floor(keySpace * random() ** 3)));

  const hot = Math.min(HOT_KEYS, keySpace);
  const cold = keySpace - hot;
  let sweep = 0;
  return Array.from({ length }, (_, i) => {
    // Each 20-access cycle: the hot set twice over, then a 10-key one-off sweep.
    if (i % 20 < 10 || cold === 0) return key(i % hot);
    return key(hot + (sweep++ % cold));
  });
}
