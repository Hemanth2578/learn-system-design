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

  it("sends reads and writes down different connections when routes say so", () => {
    const d: Design = {
      nodes: [node("c", "client"), node("a", "appServer", { replicas: 10 }), node("k", "cache"), node("q", "queue")],
      edges: [
        { source: "c", target: "a" },
        { source: "a", target: "k", route: "read" },
        { source: "a", target: "q", route: "write" },
      ],
    };
    const r = ok(simulate(d, { rps: 1000, readRatio: 0.9 }));
    expect(r.nodes.k.inboundRps).toBeCloseTo(900);
    expect(r.nodes.q.inboundRps).toBeCloseTo(100);
  });

  it("splits one kind of request evenly among the connections that accept it", () => {
    const d: Design = {
      nodes: [node("c", "client"), node("a", "appServer", { replicas: 10 }), node("k1", "cache"), node("k2", "cache"), node("db", "sqlDb")],
      edges: [
        { source: "c", target: "a" },
        { source: "a", target: "k1", route: "read" },
        { source: "a", target: "k2", route: "read" },
        { source: "a", target: "db", route: "write" },
      ],
    };
    const r = ok(simulate(d, { rps: 1000, readRatio: 0.8 }));
    expect(r.nodes.k1.inboundRps).toBeCloseTo(400);
    expect(r.nodes.k2.inboundRps).toBeCloseTo(400);
    expect(r.nodes.db.inboundRps).toBeCloseTo(200);
  });

  it("ends a request at a node that has no connection for it", () => {
    const d: Design = {
      nodes: [node("c", "client"), node("a", "appServer", { replicas: 2 }), node("q", "queue")],
      edges: [
        { source: "c", target: "a" },
        { source: "a", target: "q", route: "write" },
      ],
    };
    const r = ok(simulate(d, { rps: 1000, readRatio: 0.5 }));
    expect(r.errorRate).toBe(0);
    expect(r.nodes.q.inboundRps).toBeCloseTo(500);
  });

  it("a load balancer drops only the kind of request whose targets have all failed", () => {
    const d: Design = {
      nodes: [node("c", "client"), node("lb", "loadBalancer"), node("r", "appServer", { replicas: 2 }), node("w", "appServer", { replicas: 2 })],
      edges: [
        { source: "c", target: "lb" },
        { source: "lb", target: "r", route: "read" },
        { source: "lb", target: "w", route: "write" },
      ],
    };
    const r = ok(simulate(d, { rps: 1000, readRatio: 0.7 }, { failedNodeIds: ["w"] }));
    expect(r.errorRate).toBeCloseTo(0.3);
    expect(r.nodes.r.inboundRps).toBeCloseTo(700);
  });

  it("keeps user-facing and queued traffic apart at a node that receives both", () => {
    // Reads go straight to the database (user-facing). Writes go through a queue to a worker, then the same database.
    const d: Design = {
      nodes: [
        node("c", "client"),
        node("a", "appServer", { replicas: 10 }),
        node("q", "queue"),
        node("w", "appServer", { replicas: 10 }),
        node("db", "sqlDb", { replicas: 2 }),
      ],
      edges: [
        { source: "c", target: "a" },
        { source: "a", target: "db", route: "read" },
        { source: "a", target: "q", route: "write" },
        { source: "q", target: "w" },
        { source: "w", target: "db" },
      ],
    };
    const calm = ok(simulate(d, { rps: 1000, readRatio: 0.9 }));
    expect(calm.nodes.db.async).toBe(false);
    expect(calm.nodes.w.async).toBe(true);
    expect(calm.errorRate).toBe(0);
    expect(calm.backlogRps).toBe(0);

    // Heavy writes overload the database. Queued writes that cannot be applied become backlog, never user-facing errors.
    const heavy = ok(simulate(d, { rps: 6000, readRatio: 0.1 }));
    expect(heavy.nodes.db.asyncDroppedRps).toBeGreaterThan(0);
    expect(heavy.backlogRps).toBeCloseTo(heavy.nodes.db.asyncDroppedRps);
    expect(heavy.errorRate).toBeCloseTo(heavy.nodes.db.syncDroppedRps / 6000);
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
