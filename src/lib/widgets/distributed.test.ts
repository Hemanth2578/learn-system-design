import { describe, expect, it } from "vitest";
import {
  RTT,
  compareClocks,
  electionOutcome,
  failoverImpact,
  faultsTolerated,
  gIncrement,
  gMerge,
  gValue,
  gossipSpread,
  lastWriteWins,
  mergeClocks,
  quorumSize,
  readLatency,
  runSaga,
  simulateLockPause,
  suspects,
  tick,
  twoPhaseCommit,
  voteSplit,
  writeLatency,
} from "./distributed";

describe("consensus and elections", () => {
  it("needs a strict majority", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(quorumSize)).toEqual([1, 2, 2, 3, 3, 4, 4]);
    expect(faultsTolerated(5)).toBe(2);
    expect(faultsTolerated(4)).toBe(1);
  });

  it("only a group holding a majority of the whole cluster can elect a leader", () => {
    expect(electionOutcome(5, [3, 2])).toEqual([
      { size: 3, canElect: true },
      { size: 2, canElect: false },
    ]);
    expect(electionOutcome(5, [2, 2]).some((g) => g.canElect)).toBe(false);
    expect(electionOutcome(5, [])).toEqual([]);
  });

  it("splits votes among simultaneous candidates", () => {
    expect(voteSplit(5, 2, 5)).toEqual({ votes: [3, 2], winner: 0 });
    expect(voteSplit(4, 2, 4)).toEqual({ votes: [2, 2], winner: null });
    expect(voteSplit(5, 3, 5)).toEqual({ votes: [2, 2, 1], winner: null });
  });

  it("a lone candidate wins if enough nodes can vote", () => {
    expect(voteSplit(3, 1, 5)).toEqual({ votes: [3], winner: 0 });
    expect(voteSplit(2, 1, 5).winner).toBeNull();
  });
});

describe("distributed transactions", () => {
  it("two-phase commit commits only if every participant votes yes", () => {
    const ok = twoPhaseCommit({ votes: ["yes", "yes", "yes"], coordinatorCrashesAfterPrepare: false });
    expect(ok).toEqual({ decision: "commit", participants: ["committed", "committed", "committed"] });
    const no = twoPhaseCommit({ votes: ["yes", "no", "yes"], coordinatorCrashesAfterPrepare: false });
    expect(no.decision).toBe("abort");
    expect(no.participants.every((p) => p === "aborted")).toBe(true);
  });

  it("a coordinator crash after the prepare phase leaves participants stuck", () => {
    const stuck = twoPhaseCommit({ votes: ["yes", "yes"], coordinatorCrashesAfterPrepare: true });
    expect(stuck.decision).toBe("blocked");
    expect(stuck.participants).toEqual(["waiting", "waiting"]);
  });

  it("a crash does not matter if the outcome was already abort", () => {
    expect(twoPhaseCommit({ votes: ["no", "yes"], coordinatorCrashesAfterPrepare: true }).decision).toBe("abort");
  });

  it("a saga that succeeds runs every step", () => {
    const r = runSaga([{ name: "reserve", fails: false }, { name: "charge", fails: false }]);
    expect(r.outcome).toBe("completed");
    expect(r.log.map((l) => l.action)).toEqual(["done", "done"]);
  });

  it("a failing saga step compensates the earlier steps in reverse", () => {
    const r = runSaga([
      { name: "reserve", fails: false },
      { name: "charge", fails: false },
      { name: "ship", fails: true },
      { name: "email", fails: false },
    ]);
    expect(r.outcome).toBe("rolled back");
    expect(r.log).toEqual([
      { step: "reserve", action: "done" },
      { step: "charge", action: "done" },
      { step: "ship", action: "failed" },
      { step: "charge", action: "compensated" },
      { step: "reserve", action: "compensated" },
    ]);
  });
});

describe("clocks and conflict resolution", () => {
  it("compares vector clocks", () => {
    expect(compareClocks({ a: 1 }, { a: 2 })).toBe("before");
    expect(compareClocks({ a: 2 }, { a: 1 })).toBe("after");
    expect(compareClocks({ a: 1, b: 1 }, { a: 1, b: 1 })).toBe("equal");
    expect(compareClocks({ a: 1 }, { b: 1 })).toBe("concurrent");
    expect(compareClocks({ a: 2, b: 0 }, { a: 1, b: 3 })).toBe("concurrent");
  });

  it("ticks without changing the original", () => {
    const c = { a: 1 };
    expect(tick(c, "a")).toEqual({ a: 2 });
    expect(tick(c, "b")).toEqual({ a: 1, b: 1 });
    expect(c).toEqual({ a: 1 });
  });

  it("merging takes the larger count per node", () => {
    expect(mergeClocks({ a: 2, b: 1 }, { a: 1, b: 3, c: 1 })).toEqual({ a: 2, b: 3, c: 1 });
  });

  it("last write wins by time, breaking ties by node name", () => {
    expect(lastWriteWins({ value: "x", time: 5, node: "a" }, { value: "y", time: 9, node: "b" }).value).toBe("y");
    expect(lastWriteWins({ value: "x", time: 5, node: "a" }, { value: "y", time: 5, node: "b" }).value).toBe("y");
  });

  it("a grow-only counter keeps every increment from every replica", () => {
    const a = gIncrement(gIncrement({}, "a"), "a");
    const b = gIncrement({}, "b", 5);
    expect(gValue(gMerge(a, b))).toBe(7);
  });

  it("counter merges are commutative, associative and idempotent", () => {
    const x = { a: 3, b: 1 };
    const y = { b: 4, c: 2 };
    const z = { a: 1, c: 9 };
    expect(gMerge(x, y)).toEqual(gMerge(y, x));
    expect(gMerge(gMerge(x, y), z)).toEqual(gMerge(x, gMerge(y, z)));
    expect(gMerge(x, x)).toEqual(x);
  });
});

describe("gossip and failure detection", () => {
  it("spreads a rumour to everyone in about log(n) rounds", () => {
    const rounds = gossipSpread(100, 2, 1);
    expect(rounds[0]).toBe(1);
    expect(rounds[rounds.length - 1]).toBe(100);
    expect(rounds.length).toBeLessThan(20);
    expect(rounds.every((c, i) => i === 0 || c >= rounds[i - 1])).toBe(true);
  });

  it("a larger fanout finishes sooner", () => {
    expect(gossipSpread(200, 4, 2).length).toBeLessThan(gossipSpread(200, 1, 2).length);
  });

  it("is repeatable for a seed and handles a single node", () => {
    expect(gossipSpread(50, 2, 7)).toEqual(gossipSpread(50, 2, 7));
    expect(gossipSpread(1, 2, 1)).toEqual([1]);
  });

  it("suspects nodes that have been silent longer than the timeout", () => {
    // a was silent for exactly 500 ms (not over the limit); b for 1100 ms and c for 550 ms.
    expect(suspects({ a: 1000, b: 400, c: 950 }, 1500, 500)).toEqual(["b", "c"]);
    expect(suspects({}, 1500, 500)).toEqual([]);
  });
});

describe("distributed locks", () => {
  it("is safe when the holder finishes within its lease", () => {
    const r = simulateLockPause({ ttlMs: 1000, pauseMs: 400, fencing: false });
    expect(r.corrupted).toBe(false);
    expect(r.events.filter((e) => e.text.includes("accepted"))).toHaveLength(1);
  });

  it("corrupts data when a paused holder wakes up after its lease expired", () => {
    const r = simulateLockPause({ ttlMs: 1000, pauseMs: 2500, fencing: false });
    expect(r.corrupted).toBe(true);
    expect(r.events.filter((e) => e.text.includes("accepted"))).toHaveLength(2);
  });

  it("fencing tokens make the storage reject the stale write", () => {
    const r = simulateLockPause({ ttlMs: 1000, pauseMs: 2500, fencing: true });
    expect(r.corrupted).toBe(false);
    expect(r.events.some((e) => e.text.includes("rejected"))).toBe(true);
  });

  it("lists events in time order", () => {
    const r = simulateLockPause({ ttlMs: 1000, pauseMs: 2500, fencing: true });
    expect(r.events.map((e) => e.t)).toEqual([...r.events.map((e) => e.t)].sort((a, b) => a - b));
  });
});

describe("multi-region", () => {
  it("has a symmetric round-trip matrix with zeros on the diagonal", () => {
    RTT.forEach((row, i) => row.forEach((ms, j) => expect(ms).toBe(RTT[j][i])));
    RTT.forEach((row, i) => expect(row[i]).toBe(0));
  });

  it("a single leader makes distant writers pay the round trip", () => {
    expect(writeLatency("single-leader", 0, 0, 5)).toBe(5);
    expect(writeLatency("single-leader", 2, 0, 5)).toBe(205);
  });

  it("a majority quorum waits for the nearest other region", () => {
    expect(writeLatency("quorum", 0, 0, 5)).toBe(5 + 80);
    expect(writeLatency("quorum", 2, 0, 5)).toBe(5 + 130);
  });

  it("active-active acknowledges locally", () => {
    expect(writeLatency("active-active", 2, 0, 5)).toBe(5);
  });

  it("reads are local from a replica and remote from the leader", () => {
    expect(readLatency("local", 2, 0, 5)).toBe(5);
    expect(readLatency("leader", 2, 0, 5)).toBe(205);
  });

  it("failover loses the replication lag unless replication was synchronous", () => {
    expect(failoverImpact({ replicationLagMs: 800, detectionMs: 3000, promotionMs: 2000, synchronous: false })).toEqual({
      rpoMs: 800,
      rtoMs: 5000,
    });
    expect(failoverImpact({ replicationLagMs: 800, detectionMs: 3000, promotionMs: 2000, synchronous: true }).rpoMs).toBe(0);
  });
});
