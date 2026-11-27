import { describe, expect, it } from "vitest";
import { makeWorkload, runCache } from "./caching";

const seq = (s: string) => s.split("");

describe("runCache", () => {
  it("LRU evicts the least recently used key", () => {
    const r = runCache("lru", 2, seq("abacb"));
    expect(r.outcomes).toEqual([false, false, true, false, false]);
    expect(r.hits).toBe(1);
    expect(r.misses).toBe(4);
    expect([...r.contents].sort()).toEqual(["b", "c"]);
  });

  it("FIFO evicts the oldest inserted key even if it was just used", () => {
    const r = runCache("fifo", 2, seq("abacb"));
    expect(r.outcomes).toEqual([false, false, true, false, true]);
    expect([...r.contents].sort()).toEqual(["b", "c"]);
  });

  it("LFU evicts the least frequently used key", () => {
    const r = runCache("lfu", 2, seq("abacb"));
    expect(r.outcomes).toEqual([false, false, true, false, false]);
    expect([...r.contents].sort()).toEqual(["a", "b"]);
  });

  it("LFU breaks frequency ties by evicting the least recently used", () => {
    const r = runCache("lfu", 2, seq("abcb"));
    // a(1) b(1) -> c evicts a (older tie) -> b hits.
    expect(r.outcomes).toEqual([false, false, false, true]);
  });

  it("never stores anything with zero capacity", () => {
    const r = runCache("lru", 0, seq("aaa"));
    expect(r.hits).toBe(0);
    expect(r.contents).toEqual([]);
  });

  it("has a hit ratio of 0, not NaN, for no accesses", () => {
    expect(runCache("lru", 3, []).hitRatio).toBe(0);
  });

  it("reports hit ratio as hits over accesses", () => {
    expect(runCache("lru", 2, seq("aaaa")).hitRatio).toBe(0.75);
  });

  it("never exceeds its capacity", () => {
    const r = runCache("lfu", 3, makeWorkload("uniform", 200, 50, 1));
    expect(r.contents.length).toBeLessThanOrEqual(3);
  });
});

describe("makeWorkload", () => {
  it("is deterministic for a seed and differs across seeds", () => {
    expect(makeWorkload("skewed", 50, 20, 7)).toEqual(makeWorkload("skewed", 50, 20, 7));
    expect(makeWorkload("skewed", 50, 20, 7)).not.toEqual(makeWorkload("skewed", 50, 20, 8));
  });

  it("produces the requested length with keys inside the key space", () => {
    for (const kind of ["uniform", "skewed", "scan"] as const) {
      const w = makeWorkload(kind, 120, 30, 3);
      expect(w).toHaveLength(120);
      expect(w.every((k) => Number(k.slice(1)) < 30)).toBe(true);
    }
  });

  it("skewed traffic is far more cacheable than uniform traffic", () => {
    const skewed = runCache("lru", 10, makeWorkload("skewed", 1000, 100, 5)).hitRatio;
    const uniform = runCache("lru", 10, makeWorkload("uniform", 1000, 100, 5)).hitRatio;
    expect(skewed).toBeGreaterThan(uniform + 0.2);
  });

  it("scans pollute LRU but LFU keeps the hot keys", () => {
    const w = makeWorkload("scan", 600, 100, 1);
    const lru = runCache("lru", 8, w).hitRatio;
    const lfu = runCache("lfu", 8, w).hitRatio;
    expect(lfu).toBeGreaterThan(lru);
  });

  it("copes with a key space no larger than the hot set", () => {
    expect(makeWorkload("scan", 20, 3, 1)).toHaveLength(20);
  });
});
