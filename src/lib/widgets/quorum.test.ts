import { describe, expect, it } from "vitest";
import { analyzeQuorum, worstCaseRead } from "./quorum";

describe("analyzeQuorum", () => {
  it("is strongly consistent exactly when reads and writes must overlap (R + W > N)", () => {
    expect(analyzeQuorum(3, 2, 2).strong).toBe(true);
    expect(analyzeQuorum(3, 1, 1).strong).toBe(false);
    expect(analyzeQuorum(3, 2, 1).strong).toBe(false);
    expect(analyzeQuorum(5, 3, 3).strong).toBe(true);
    expect(analyzeQuorum(5, 3, 2).strong).toBe(false);
  });

  it("counts overlapping replicas and tolerated failures", () => {
    expect(analyzeQuorum(5, 4, 3)).toMatchObject({ overlap: 2, writeFailuresTolerated: 1, readFailuresTolerated: 2 });
    expect(analyzeQuorum(3, 1, 1)).toMatchObject({ overlap: 0, writeFailuresTolerated: 2, readFailuresTolerated: 2 });
  });

  it("rejects impossible settings", () => {
    expect(() => analyzeQuorum(3, 4, 1)).toThrow(RangeError);
    expect(() => analyzeQuorum(3, 0, 1)).toThrow(RangeError);
    expect(() => analyzeQuorum(0, 1, 1)).toThrow(RangeError);
    expect(() => analyzeQuorum(3, 1.5, 1)).toThrow(RangeError);
  });
});

describe("worstCaseRead", () => {
  it("returns a stale value when the read set can miss every written replica", () => {
    const r = worstCaseRead(3, 1, 1);
    expect(r.writeSet).toEqual([0]);
    expect(r.readSet).toEqual([2]);
    expect(r.returnsStale).toBe(true);
  });

  it("always includes a replica with the latest write when quorums overlap", () => {
    const r = worstCaseRead(3, 2, 2);
    expect(r.writeSet).toEqual([0, 1]);
    expect(r.readSet).toEqual([1, 2]);
    expect(r.returnsStale).toBe(false);
  });

  it("agrees with analyzeQuorum for every valid setting up to 7 replicas", () => {
    for (let n = 1; n <= 7; n++)
      for (let w = 1; w <= n; w++)
        for (let r = 1; r <= n; r++) {
          expect(worstCaseRead(n, w, r).returnsStale).toBe(!analyzeQuorum(n, w, r).strong);
        }
  });
});
