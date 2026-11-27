import { describe, expect, it } from "vitest";
import { backlogSeries, burstProfile, drainSecondsAfter } from "./backlog";

describe("burstProfile", () => {
  it("raises arrivals only during the burst", () => {
    const p = burstProfile({ baseline: 100, burst: 900, burstStart: 2, burstLength: 3, seconds: 8 });
    expect(p).toEqual([100, 100, 900, 900, 900, 100, 100, 100]);
  });
});

describe("backlogSeries", () => {
  it("grows when arrivals exceed capacity and drains when they do not", () => {
    expect(backlogSeries([5, 5, 0, 0], 3)).toEqual([2, 4, 1, 0]);
  });

  it("never goes negative and starts empty", () => {
    expect(backlogSeries([0, 0, 1], 5)).toEqual([0, 0, 0]);
    expect(backlogSeries([], 5)).toEqual([]);
  });

  it("grows forever when sustained arrivals exceed capacity", () => {
    const series = backlogSeries(new Array(5).fill(10), 4);
    expect(series).toEqual([6, 12, 18, 24, 30]);
  });
});

describe("drainSecondsAfter", () => {
  it("counts whole seconds from the end of the burst until the queue is empty", () => {
    // Arrivals [5,5,0,0] at 3 per second: 4 waiting when the burst ends at t=2, empty by the end of second 3 (t=4).
    expect(drainSecondsAfter([2, 4, 1, 0], 2)).toBe(2);
  });

  it("matches the arithmetic backlog / (capacity - arrivals), rounded up", () => {
    // 10 s burst at 3000/s into 1200/s consumers with 500/s steady: 18,000 waiting, draining at 700/s.
    const arrivals = burstProfile({ baseline: 500, burst: 3000, burstStart: 10, burstLength: 10, seconds: 70 });
    expect(drainSecondsAfter(backlogSeries(arrivals, 1200), 20)).toBe(Math.ceil(18000 / 700));
  });

  it("is 0 when the queue is already empty and null when it never empties", () => {
    expect(drainSecondsAfter([0, 0, 0], 1)).toBe(0);
    expect(drainSecondsAfter([0], 0)).toBe(0);
    expect(drainSecondsAfter([1, 2, 3], 1)).toBeNull();
  });
});
