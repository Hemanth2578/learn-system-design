import { describe, expect, it } from "vitest";
import { commitDelayMs, visibleVersion, writeAckMs } from "./replication";

describe("visibleVersion", () => {
  it("is 0 before any write has arrived", () => {
    expect(visibleVersion([], 100, 1000)).toBe(0);
    expect(visibleVersion([{ t: 100, version: 1 }], 50, 149)).toBe(0);
  });

  it("shows a write exactly when its lag has elapsed", () => {
    expect(visibleVersion([{ t: 100, version: 1 }], 50, 150)).toBe(1);
  });

  it("shows the newest write that has arrived, regardless of input order", () => {
    const writes = [
      { t: 300, version: 3 },
      { t: 100, version: 1 },
      { t: 200, version: 2 },
    ];
    expect(visibleVersion(writes, 100, 250)).toBe(1);
    expect(visibleVersion(writes, 100, 350)).toBe(2);
    expect(visibleVersion(writes, 100, 400)).toBe(3);
  });
});

describe("commit delay and write latency", () => {
  const lags = [100, 400];

  it("async commits immediately on the leader", () => {
    expect(commitDelayMs("async", lags)).toBe(0);
    expect(writeAckMs("async", 2, lags)).toBe(2);
  });

  it("semi-sync waits for the fastest follower, sync for the slowest", () => {
    expect(commitDelayMs("semi-sync", lags)).toBe(100);
    expect(commitDelayMs("sync", lags)).toBe(400);
    expect(writeAckMs("sync", 2, lags)).toBe(402);
  });

  it("has no extra wait when there are no followers", () => {
    expect(commitDelayMs("sync", [])).toBe(0);
    expect(commitDelayMs("semi-sync", [])).toBe(0);
  });
});
