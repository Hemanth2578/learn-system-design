import { describe, expect, it } from "vitest";
import {
  btreeDepth,
  burnRate,
  daysToExhaust,
  downtimeMinutesPerYear,
  errorBudgetMinutes,
  estimate,
  formatSi,
  nines,
  pageThrough,
  parallelAvailability,
  queryCost,
  requestPath,
  seriesAvailability,
  writeAmplification,
} from "./foundations";

describe("estimate", () => {
  const input = { dailyUsers: 10_000_000, actionsPerUser: 10, readShare: 0.9, bytesPerWrite: 1000, peakFactor: 3, years: 5 };

  it("turns daily activity into rates", () => {
    const e = estimate(input);
    expect(e.avgQps).toBeCloseTo(1157.4, 1);
    expect(e.peakQps).toBeCloseTo(3472.2, 1);
    expect(e.peakReadQps + e.peakWriteQps).toBeCloseTo(e.peakQps);
    expect(e.peakWriteQps).toBeCloseTo(347.2, 1);
  });

  it("sizes storage from writes only", () => {
    // 1e8 actions/day, 10% writes, 1 KB each, 365 days, 5 years.
    expect(estimate(input).storageBytes).toBeCloseTo(1.825e13, -9);
  });

  it("derives read bandwidth from peak reads", () => {
    expect(estimate(input).egressBytesPerSec).toBeCloseTo(3125 * 1000, -2);
  });

  it("formats large numbers with SI prefixes", () => {
    expect(formatSi(999)).toBe("999");
    expect(formatSi(1500)).toBe("1.5K");
    expect(formatSi(2_340_000)).toBe("2.34M");
    expect(formatSi(1.825e13)).toBe("18.25T");
    expect(formatSi(0)).toBe("0");
  });
});

describe("requestPath", () => {
  const base = {
    dnsCached: false,
    useCdn: false,
    cdnHit: false,
    keepAlive: false,
    edgeRttMs: 20,
    originRttMs: 100,
    serverMs: 20,
    dbMs: 10,
    cacheHit: false,
  };

  it("adds up a cold request to a far origin", () => {
    // DNS 30 + TCP 100 + TLS 100 + request 100 + server 20 + database 10
    expect(requestPath(base).totalMs).toBe(360);
  });

  it("a warm connection skips DNS and handshakes", () => {
    // Request 100 + server 20 + database 10: the 230 ms of setup is gone.
    expect(requestPath({ ...base, dnsCached: true, keepAlive: true }).totalMs).toBe(130);
  });

  it("a CDN hit is answered at the edge", () => {
    const hit = requestPath({ ...base, dnsCached: true, keepAlive: true, useCdn: true, cdnHit: true });
    expect(hit.totalMs).toBe(22);
    expect(hit.steps.map((s) => s.name)).toContain("Served from the CDN edge");
  });

  it("a CDN miss still pays the trip to the origin", () => {
    const miss = requestPath({ ...base, dnsCached: true, keepAlive: true, useCdn: true, cdnHit: false });
    expect(miss.totalMs).toBe(20 + 100 + 20 + 10);
  });

  it("a cache hit replaces the database time", () => {
    const withCache = requestPath({ ...base, cacheHit: true });
    expect(withCache.totalMs).toBe(360 - 10 + 1);
  });

  it("has steps that sum to the total", () => {
    const r = requestPath(base);
    expect(r.steps.reduce((s, x) => s + x.ms, 0)).toBe(r.totalMs);
  });
});

describe("pageThrough", () => {
  const base = { initial: 100, pageSize: 10, pages: 3, changesPerPage: 2 };

  it("reads cleanly when nothing changes", () => {
    for (const strategy of ["offset", "cursor"] as const) {
      const r = pageThrough({ ...base, strategy, mutation: "none" });
      expect(r.seen).toHaveLength(30);
      expect(r.duplicates).toBe(0);
      expect(r.missed).toBe(0);
    }
  });

  it("offset paging repeats items when new ones are inserted at the top", () => {
    const r = pageThrough({ ...base, strategy: "offset", mutation: "insert" });
    expect(r.duplicates).toBeGreaterThan(0);
    expect(r.missed).toBe(0);
  });

  it("cursor paging is unaffected by inserts", () => {
    const r = pageThrough({ ...base, strategy: "cursor", mutation: "insert" });
    expect(r.duplicates).toBe(0);
    expect(r.missed).toBe(0);
    expect(r.seen).toHaveLength(30);
  });

  it("offset paging skips items when earlier ones are deleted", () => {
    const r = pageThrough({ ...base, strategy: "offset", mutation: "delete" });
    expect(r.missed).toBeGreaterThan(0);
    expect(r.duplicates).toBe(0);
  });

  it("cursor paging skips nothing when items are deleted", () => {
    const r = pageThrough({ ...base, strategy: "cursor", mutation: "delete" });
    expect(r.missed).toBe(0);
    expect(r.duplicates).toBe(0);
  });
});

describe("indexing", () => {
  it("computes B-tree depth from the fanout", () => {
    expect(btreeDepth(1)).toBe(1);
    expect(btreeDepth(100)).toBe(1);
    expect(btreeDepth(101)).toBe(2);
    expect(btreeDepth(1_000_000)).toBe(3);
  });

  it("scans without an index and looks up with one", () => {
    const scan = queryCost({ rows: 1_000_000, matches: 1, indexed: false });
    expect(scan).toMatchObject({ strategy: "full scan", pageReads: 10_000 });
    const lookup = queryCost({ rows: 1_000_000, matches: 1, indexed: true });
    expect(lookup).toMatchObject({ strategy: "index lookup", pageReads: 4 });
  });

  it("falls back to a scan when the index would touch most of the table", () => {
    const wide = queryCost({ rows: 1_000_000, matches: 500_000, indexed: true });
    expect(wide.strategy).toBe("full scan");
    expect(wide.pageReads).toBe(10_000);
  });

  it("charges one extra write per index", () => {
    expect(writeAmplification(0)).toBe(1);
    expect(writeAmplification(3)).toBe(4);
  });
});

describe("availability", () => {
  it("multiplies availabilities for components in series", () => {
    expect(seriesAvailability([0.99, 0.99])).toBeCloseTo(0.9801);
    expect(seriesAvailability([])).toBe(1);
  });

  it("redundant components fail only when all fail", () => {
    expect(parallelAvailability([0.99, 0.99])).toBeCloseTo(0.9999);
    expect(parallelAvailability([0.9, 0.9, 0.9])).toBeCloseTo(0.999);
  });

  it("converts availability to downtime and nines", () => {
    expect(downtimeMinutesPerYear(0.999)).toBeCloseTo(525.6);
    expect(nines(0.999)).toBeCloseTo(3);
    expect(nines(1)).toBe(Infinity);
  });
});

describe("error budgets", () => {
  it("allows a fraction of the window to be bad", () => {
    expect(errorBudgetMinutes(0.999, 30)).toBeCloseTo(43.2);
  });

  it("burn rate compares the current error rate with the allowed one", () => {
    expect(burnRate(0.01, 0.999)).toBeCloseTo(10);
    expect(burnRate(0.0005, 0.999)).toBeCloseTo(0.5);
  });

  it("projects when the budget runs out", () => {
    expect(daysToExhaust(10, 30)).toBeCloseTo(3);
    expect(daysToExhaust(0, 30)).toBe(Infinity);
  });
});
