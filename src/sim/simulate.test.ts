import { describe, expect, it } from "vitest";
import { simulate } from "./simulate";
import { chain, node } from "./fixtures";
import type { Design, SimResult } from "./types";

const ok = (r: SimResult) => {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r;
};

const load = { rps: 500, readRatio: 1 };

const lbDesign: Design = {
  nodes: [node("c", "client"), node("lb", "loadBalancer"), node("a1", "appServer"), node("a2", "appServer")],
  edges: [
    { source: "c", target: "lb" },
    { source: "lb", target: "a1" },
    { source: "lb", target: "a2" },
  ],
};

describe("simulate", () => {
  it("is deterministic", () => {
    const d = chain(node("c", "client"), node("a", "appServer"), node("db", "sqlDb"));
    expect(simulate(d, load)).toEqual(simulate(d, load));
  });

  it("reports low utilisation and no errors under light load", () => {
    const d = chain(node("c", "client"), node("a", "appServer", { replicas: 2 }), node("db", "sqlDb"));
    const r = ok(simulate(d, load));
    expect(r.errorRate).toBe(0);
    expect(r.nodes.a.utilization).toBeCloseTo(0.25);
    expect(r.bottleneckId).toBeNull();
    expect(r.throughputRps).toBeCloseTo(500);
  });

  it("sheds load and names the bottleneck when overloaded", () => {
    const d = chain(node("c", "client"), node("a", "appServer"));
    const r = ok(simulate(d, { rps: 2000, readRatio: 1 }));
    expect(r.nodes.a.utilization).toBeCloseTo(2);
    expect(r.errorRate).toBeCloseTo(0.5);
    expect(r.bottleneckId).toBe("a");
  });

  it("scales capacity with replicas", () => {
    const d = chain(node("c", "client"), node("a", "appServer", { replicas: 4 }));
    const r = ok(simulate(d, { rps: 2000, readRatio: 1 }));
    expect(r.errorRate).toBe(0);
    expect(r.nodes.a.utilization).toBeCloseTo(0.5);
  });

  it("latency rises as utilisation approaches capacity", () => {
    const d = chain(node("c", "client"), node("a", "appServer"));
    const light = ok(simulate(d, { rps: 100, readRatio: 1 }));
    const heavy = ok(simulate(d, { rps: 900, readRatio: 1 }));
    expect(heavy.p50Ms).toBeGreaterThan(light.p50Ms * 3);
    expect(heavy.p99Ms).toBeGreaterThan(heavy.p50Ms);
  });

  it("a cache absorbs reads and protects the database", () => {
    const base = chain(node("c", "client"), node("a", "appServer", { replicas: 20 }), node("db", "sqlDb"));
    const cached = chain(
      node("c", "client"),
      node("a", "appServer", { replicas: 20 }),
      node("k", "cache", { hitRatio: 0.9 }),
      node("db", "sqlDb"),
    );
    const w = { rps: 10000, readRatio: 1 };
    const without = ok(simulate(base, w));
    const withCache = ok(simulate(cached, w));
    expect(without.nodes.db.utilization).toBeCloseTo(2);
    expect(withCache.nodes.db.utilization).toBeCloseTo(0.2);
    expect(withCache.errorRate).toBe(0);
    expect(withCache.errorRate).toBeLessThan(without.errorRate);
  });

  it("writes bypass the cache", () => {
    const d = chain(node("c", "client"), node("k", "cache", { hitRatio: 1 }), node("db", "sqlDb"));
    const r = ok(simulate(d, { rps: 500, readRatio: 0 }));
    expect(r.nodes.db.inboundRps).toBeCloseTo(500);
  });

  it("read replicas help reads but not SQL writes", () => {
    const mk = (readRatio: number) =>
      ok(simulate(chain(node("c", "client"), node("db", "sqlDb", { replicas: 5 })), { rps: 4000, readRatio }));
    expect(mk(1).errorRate).toBe(0);
    expect(mk(0).errorRate).toBeGreaterThan(0.5);
  });

  it("sharding scales SQL writes", () => {
    const d = chain(node("c", "client"), node("db", "sqlDb", { shards: 4 }));
    expect(ok(simulate(d, { rps: 3000, readRatio: 0 })).errorRate).toBe(0);
  });

  it("a load balancer splits traffic across its targets", () => {
    const r = ok(simulate(lbDesign, { rps: 1000, readRatio: 1 }));
    expect(r.nodes.a1.inboundRps).toBeCloseTo(500);
    expect(r.nodes.a2.inboundRps).toBeCloseTo(500);
  });

  it("a load balancer routes around a failed target", () => {
    const r = ok(simulate(lbDesign, { rps: 800, readRatio: 1 }, { failedNodeIds: ["a1"] }));
    expect(r.nodes.a1.failed).toBe(true);
    expect(r.nodes.a2.inboundRps).toBeCloseTo(800);
    expect(r.errorRate).toBe(0);
  });

  it("a failed single point of failure drops everything", () => {
    const d = chain(node("c", "client"), node("a", "appServer"), node("db", "sqlDb"));
    const r = ok(simulate(d, load, { failedNodeIds: ["db"] }));
    expect(r.errorRate).toBeCloseTo(1);
    expect(r.throughputRps).toBe(0);
    expect(r.p50Ms).toBe(0);
  });

  it("drops everything when every load balancer target has failed", () => {
    const d = chain(node("c", "client"), node("lb", "loadBalancer"), node("a", "appServer"));
    expect(ok(simulate(d, load, { failedNodeIds: ["a"] })).errorRate).toBeCloseTo(1);
  });

  it("work behind a queue is off the user path and builds backlog instead of errors", () => {
    const w = { rps: 3000, readRatio: 0 };
    const r = ok(simulate(chain(node("c", "client"), node("q", "queue"), node("w", "appServer")), w));
    expect(r.errorRate).toBe(0);
    expect(r.nodes.w.async).toBe(true);
    expect(r.backlogRps).toBeCloseTo(2000);
    const queueOnly = ok(simulate(chain(node("c", "client"), node("q", "queue")), w));
    expect(r.p50Ms).toBeCloseTo(queueOnly.p50Ms);
  });

  it("splits workload across multiple clients", () => {
    const d: Design = {
      nodes: [node("c1", "client"), node("c2", "client"), node("a", "appServer", { replicas: 4 })],
      edges: [
        { source: "c1", target: "a" },
        { source: "c2", target: "a" },
      ],
    };
    expect(ok(simulate(d, { rps: 1000, readRatio: 1 })).nodes.a.inboundRps).toBeCloseTo(1000);
  });

  it("rejects bad input", () => {
    const d = chain(node("c", "client"), node("a", "appServer"));
    expect(simulate({ nodes: [node("a", "appServer")], edges: [] }, load)).toEqual({ ok: false, error: "NO_CLIENT" });
    expect(simulate({ ...d, edges: [...d.edges, { source: "a", target: "c" }] }, load)).toEqual({
      ok: false,
      error: "CYCLE",
    });
    expect(simulate({ ...d, edges: [{ source: "c", target: "zzz" }] }, load)).toEqual({
      ok: false,
      error: "UNKNOWN_NODE",
    });
    expect(simulate(d, { rps: -1, readRatio: 1 })).toEqual({ ok: false, error: "INVALID_WORKLOAD" });
    expect(simulate(d, { rps: 10, readRatio: 2 })).toEqual({ ok: false, error: "INVALID_WORKLOAD" });
  });
});
