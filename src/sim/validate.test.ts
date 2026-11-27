import { describe, expect, it } from "vitest";
import { validate } from "./validate";
import { chain, node } from "./fixtures";
import type { Design } from "./types";

const codes = (d: Design, readRatio = 0.5) => validate(d, { rps: 100, readRatio }).map((i) => i.code);

describe("validate", () => {
  it("flags a missing client", () => {
    expect(codes({ nodes: [node("a", "appServer")], edges: [] })).toContain("NO_CLIENT");
  });

  it("flags a cycle", () => {
    const d = chain(node("c", "client"), node("a", "appServer"));
    expect(codes({ ...d, edges: [...d.edges, { source: "a", target: "c" }] })).toContain("CYCLE");
  });

  it("flags unknown edge endpoints", () => {
    const d = chain(node("c", "client"), node("a", "appServer"));
    expect(codes({ ...d, edges: [{ source: "c", target: "x" }] })).toContain("UNKNOWN_NODE");
  });

  it("flags unreachable nodes", () => {
    const d: Design = {
      nodes: [node("c", "client"), node("a", "appServer"), node("orphan", "cache")],
      edges: [{ source: "c", target: "a" }],
    };
    const issue = validate(d, { rps: 1, readRatio: 0.5 }).find((i) => i.code === "UNREACHABLE");
    expect(issue?.nodeId).toBe("orphan");
  });

  it("flags single points of failure on servers and databases only", () => {
    const d = chain(
      node("c", "client"),
      node("lb", "loadBalancer"),
      node("a", "appServer"),
      node("db", "sqlDb", { replicas: 2 }),
    );
    const spof = validate(d, { rps: 1, readRatio: 0.5 })
      .filter((i) => i.code === "SPOF")
      .map((i) => i.nodeId);
    expect(spof).toEqual(["lb", "a"]);
  });

  it("suggests a cache for read-heavy workloads without one", () => {
    const d = chain(node("c", "client"), node("a", "appServer", { replicas: 2 }), node("db", "sqlDb", { replicas: 2 }));
    expect(codes(d, 0.9)).toContain("NO_CACHE");
    expect(codes(d, 0.2)).not.toContain("NO_CACHE");
  });

  it("does not suggest a cache when a CDN or cache exists", () => {
    const d = chain(node("c", "client"), node("k", "cdn", { replicas: 2 }), node("a", "appServer", { replicas: 2 }));
    expect(codes(d, 0.9)).not.toContain("NO_CACHE");
  });

  it("returns no issues for a sound design", () => {
    const d = chain(
      node("c", "client"),
      node("lb", "loadBalancer", { replicas: 2 }),
      node("a", "appServer", { replicas: 3 }),
      node("k", "cache", { replicas: 2 }),
      node("db", "sqlDb", { replicas: 2 }),
    );
    expect(validate(d, { rps: 100, readRatio: 0.9 })).toEqual([]);
  });
});
