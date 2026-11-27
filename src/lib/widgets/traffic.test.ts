import { describe, expect, it } from "vitest";
import { imbalance } from "./partitioning";
import {
  backoffDelays,
  balance,
  buildRing,
  hashServer,
  lookupRing,
  makeRequests,
  modAssign,
  movedFraction,
  retryAmplification,
  ringLoads,
  runLimiter,
  simulateAutoscale,
  simulateBreaker,
} from "./traffic";

describe("load balancing", () => {
  const even = makeRequests(30, 1000); // no heavy requests
  const spiky = makeRequests(60, 3); // every third request is heavy

  it("round robin deals requests out in turn", () => {
    expect(balance({ algorithm: "round-robin", weights: [1, 1, 1], durations: even }).counts).toEqual([10, 10, 10]);
  });

  it("round robin sends every heavy request to the same server when the pattern lines up", () => {
    const r = balance({ algorithm: "round-robin", weights: [1, 1, 1], durations: spiky });
    expect(r.imbalance).toBeGreaterThan(1.8);
  });

  it("least connections evens out the work when request cost varies", () => {
    const rr = balance({ algorithm: "round-robin", weights: [1, 1, 1], durations: spiky });
    const lc = balance({ algorithm: "least-connections", weights: [1, 1, 1], durations: spiky });
    expect(lc.imbalance).toBeLessThan(rr.imbalance);
    expect(lc.imbalance).toBeLessThan(1.4);
  });

  it("weighted balancing shares requests in proportion to weight", () => {
    const r = balance({ algorithm: "weighted", weights: [3, 1], durations: makeRequests(40, 1000) });
    expect(r.counts).toEqual([30, 10]);
    expect(r.imbalance).toBeCloseTo(1);
  });

  it("random balancing is repeatable for a seed", () => {
    const a = balance({ algorithm: "random", weights: [1, 1, 1], durations: even, seed: 5 });
    const b = balance({ algorithm: "random", weights: [1, 1, 1], durations: even, seed: 5 });
    expect(a).toEqual(b);
    expect(a.counts.reduce((x, y) => x + y, 0)).toBe(30);
  });

  it("hashing a client always picks the same server", () => {
    expect(hashServer("client-7", 4)).toBe(hashServer("client-7", 4));
    expect(hashServer("client-7", 4)).toBeLessThan(4);
  });

  it("counts total work per server", () => {
    const r = balance({ algorithm: "round-robin", weights: [1, 1], durations: [5, 5, 5, 5] });
    expect(r.work).toEqual([10, 10]);
  });
});

describe("consistent hashing", () => {
  const keys = Array.from({ length: 4000 }, (_, i) => `key-${i}`);
  const four = ["a", "b", "c", "d"];
  const five = [...four, "e"];

  it("returns null for an empty ring and a real node otherwise", () => {
    expect(lookupRing([], "x")).toBeNull();
    const ring = buildRing(four, 50);
    expect(four).toContain(lookupRing(ring, "anything"));
  });

  it("is deterministic and sorted around the ring", () => {
    const ring = buildRing(four, 10);
    expect(ring).toEqual(buildRing(four, 10));
    expect(ring.map((p) => p.position)).toEqual([...ring.map((p) => p.position)].sort((x, y) => x - y));
    expect(ring).toHaveLength(40);
  });

  it("adding a node only takes keys for itself", () => {
    const before = buildRing(four, 100);
    const after = buildRing(five, 100);
    for (const key of keys) {
      const was = lookupRing(before, key);
      const now = lookupRing(after, key);
      if (was !== now) expect(now).toBe("e");
    }
  });

  it("moves far fewer keys than mod-N hashing when a node is added", () => {
    const ring = movedFraction(keys, (k) => lookupRing(buildRing(four, 100), k) as string, (k) => lookupRing(buildRing(five, 100), k) as string);
    const mod = movedFraction(keys, (k) => modAssign(four, k), (k) => modAssign(five, k));
    expect(ring).toBeLessThan(0.35);
    expect(mod).toBeGreaterThan(0.6);
  });

  it("virtual nodes even out the load", () => {
    const few = imbalance(Object.values(ringLoads(buildRing(five, 1), keys)));
    const many = imbalance(Object.values(ringLoads(buildRing(five, 200), keys)));
    expect(many).toBeLessThan(few);
    expect(many).toBeLessThan(1.25);
  });

  it("reports zero movement for an unchanged assignment", () => {
    expect(movedFraction(keys, () => "a", () => "a")).toBe(0);
    expect(movedFraction([], () => "a", () => "b")).toBe(0);
  });
});

describe("rate limiters", () => {
  const cfg = (kind: "fixed-window" | "sliding-window" | "token-bucket" | "leaky-bucket") => ({ kind, limit: 5, windowMs: 1000 });
  const allowed = (kind: Parameters<typeof cfg>[0], arrivals: number[]) => runLimiter(cfg(kind), arrivals).filter((d) => d.allowed).length;

  // Five requests just before the window boundary, five just after.
  const boundaryBurst = [900, 920, 940, 960, 980, 1000, 1020, 1040, 1060, 1080];

  it("a fixed window lets a double burst through at the boundary", () => {
    expect(allowed("fixed-window", boundaryBurst)).toBe(10);
  });

  it("a sliding window holds the limit across the boundary", () => {
    expect(allowed("sliding-window", boundaryBurst)).toBe(5);
  });

  it("a sliding window allows requests again once old ones age out", () => {
    expect(allowed("sliding-window", [0, 10, 20, 30, 40, 50, 1100])).toBe(6);
  });

  it("a token bucket allows a burst up to its capacity, then the steady rate", () => {
    const burst = Array.from({ length: 10 }, () => 0);
    expect(allowed("token-bucket", burst)).toBe(5);
    expect(allowed("token-bucket", [...burst, 200])).toBe(6); // one token has refilled by t = 200
  });

  it("a leaky bucket spaces accepted requests evenly", () => {
    const decisions = runLimiter(cfg("leaky-bucket"), Array.from({ length: 8 }, () => 0));
    const accepted = decisions.filter((d) => d.allowed);
    expect(accepted).toHaveLength(5);
    expect(accepted.map((d) => d.at)).toEqual([0, 200, 400, 600, 800]);
  });

  it("returns one decision per arrival in order", () => {
    const d = runLimiter(cfg("token-bucket"), [0, 5, 10]);
    expect(d.map((x) => x.t)).toEqual([0, 5, 10]);
  });
});

describe("resilience", () => {
  it("doubles the delay each attempt up to a cap", () => {
    expect(backoffDelays(4, 100, 10_000, "none")).toEqual([100, 200, 400, 800]);
    expect(backoffDelays(5, 100, 500, "none")).toEqual([100, 200, 400, 500, 500]);
  });

  it("full jitter stays within the exponential delay and is repeatable", () => {
    const delays = backoffDelays(6, 100, 10_000, "full", 3);
    const caps = backoffDelays(6, 100, 10_000, "none");
    delays.forEach((d, i) => {
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThanOrEqual(caps[i]);
    });
    expect(delays).toEqual(backoffDelays(6, 100, 10_000, "full", 3));
  });

  it("retries multiply the load on a struggling service", () => {
    expect(retryAmplification(0, 3)).toBe(1);
    expect(retryAmplification(0.5, 3)).toBeCloseTo(1.875);
    expect(retryAmplification(1, 3)).toBe(4);
  });

  it("a circuit breaker opens after repeated failures, rejects, then probes", () => {
    const calls = simulateBreaker([false, false, false, true, true, true, true], { failureThreshold: 3, cooldownCalls: 2 });
    expect(calls.map((c) => c.outcome)).toEqual(["failed", "failed", "failed", "rejected", "rejected", "ok", "ok"]);
    expect(calls.map((c) => c.state)).toEqual(["closed", "closed", "closed", "open", "open", "half-open", "closed"]);
  });

  it("a failed probe reopens the breaker", () => {
    const calls = simulateBreaker([false, false, false, true, true, false, true, true], { failureThreshold: 3, cooldownCalls: 2 });
    expect(calls[5]).toEqual({ state: "half-open", outcome: "failed" });
    expect(calls[6].outcome).toBe("rejected");
  });

  it("a success resets the failure count while closed", () => {
    const calls = simulateBreaker([false, false, true, false, false, true], { failureThreshold: 3, cooldownCalls: 2 });
    expect(calls.every((c) => c.state === "closed")).toBe(true);
  });
});

describe("autoscaling and load shedding", () => {
  const base = { capacityPerServer: 1000, minServers: 2, maxServers: 50, targetUtilization: 0.5, provisionDelay: 3, shedLoad: true };
  const spike = [...Array(5).fill(1000), ...Array(15).fill(5000)];

  it("stays at the minimum under light load without dropping anything", () => {
    const ticks = simulateAutoscale({ ...base, load: Array(10).fill(800) });
    expect(ticks.every((t) => t.servers === 2 && t.dropped === 0)).toBe(true);
  });

  it("drops traffic while new servers are still starting, then catches up", () => {
    const ticks = simulateAutoscale({ ...base, load: spike });
    expect(ticks[5].dropped).toBeGreaterThan(0);
    expect(ticks[7].dropped).toBeGreaterThan(0);
    expect(ticks[8].dropped).toBe(0);
    expect(ticks[8].servers).toBe(10);
  });

  it("a longer start-up delay drops more traffic", () => {
    const drops = (delay: number) => simulateAutoscale({ ...base, provisionDelay: delay, load: spike }).reduce((s, t) => s + t.dropped, 0);
    expect(drops(6)).toBeGreaterThan(drops(1));
  });

  it("shedding keeps useful work flowing, while an unprotected overload collapses throughput", () => {
    const served = (shed: boolean) => simulateAutoscale({ ...base, shedLoad: shed, load: spike }).reduce((s, t) => s + t.served, 0);
    expect(served(true)).toBeGreaterThan(served(false));
  });

  it("never exceeds the maximum number of servers", () => {
    const ticks = simulateAutoscale({ ...base, maxServers: 4, load: spike });
    expect(Math.max(...ticks.map((t) => t.servers))).toBe(4);
  });

  it("scales back in when load falls", () => {
    const ticks = simulateAutoscale({ ...base, load: [...spike, ...Array(5).fill(500)] });
    expect(ticks[ticks.length - 1].servers).toBe(2);
  });
});
