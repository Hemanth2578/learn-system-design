import { describe, expect, it } from "vitest";
import { evaluateRubric, rubricScore, type Check } from "./rubric";
import { chain, node } from "./fixtures";
import type { Design } from "./types";

const meta = { label: "label", hint: "hint" };
const peak = { rps: 2000, readRatio: 0.9 };

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

const evaluateOne = (design: Design, check: DistributiveOmit<Check, "id" | "label" | "hint">) =>
  evaluateRubric(design, [{ id: "c", ...meta, ...check } as Check])[0];

const weak = chain(node("c", "client"), node("a", "appServer"), node("db", "sqlDb"));
const strong = chain(
  node("c", "client"),
  node("lb", "loadBalancer", { replicas: 2 }),
  node("a", "appServer", { replicas: 6 }),
  node("k", "cache", { replicas: 2 }),
  node("db", "sqlDb", { replicas: 2 }),
);

describe("capacity", () => {
  const check = { type: "capacity", workload: peak, maxErrorRate: 0.001, maxP99Ms: 400 } as const;

  it("fails a design that sheds load and passes one that copes", () => {
    const bad = evaluateOne(weak, check);
    expect(bad.passed).toBe(false);
    expect(bad.detail).toMatch(/errors/i);
    expect(evaluateOne(strong, check).passed).toBe(true);
  });

  it("fails when latency is over the limit even without errors", () => {
    const slow = evaluateOne(strong, { ...check, maxP99Ms: 5 });
    expect(slow.passed).toBe(false);
    expect(slow.detail).toMatch(/p99/i);
  });

  it("explains when the design cannot be simulated yet", () => {
    const result = evaluateOne({ nodes: [node("a", "appServer")], edges: [] }, check);
    expect(result.passed).toBe(false);
    expect(result.detail).toMatch(/client/i);
  });
});

describe("headroom", () => {
  it("requires every component to stay under the utilisation limit", () => {
    const check = { type: "headroom", workload: peak, maxUtilization: 0.8 } as const;
    expect(evaluateOne(weak, check).passed).toBe(false);
    expect(evaluateOne(strong, check).passed).toBe(true);
    expect(evaluateOne(strong, { ...check, maxUtilization: 0.01 }).detail).toMatch(/%/);
  });
});

describe("required components", () => {
  it("passes when any listed kind is present", () => {
    const check = { type: "has", anyOf: ["cache", "cdn"] } as const;
    expect(evaluateOne(weak, check).passed).toBe(false);
    expect(evaluateOne(strong, check).passed).toBe(true);
  });

  it("checks shard counts", () => {
    const check = { type: "shards", kind: "sqlDb", min: 2 } as const;
    expect(evaluateOne(strong, check).passed).toBe(false);
    const sharded = chain(node("c", "client"), node("db", "sqlDb", { shards: 4 }));
    expect(evaluateOne(sharded, check).passed).toBe(true);
    expect(evaluateOne(weak, { type: "shards", kind: "cache", min: 2 }).passed).toBe(false);
  });
});

describe("single points of failure", () => {
  it("names the components that have no replica", () => {
    const result = evaluateOne(weak, { type: "noSpof" });
    expect(result.passed).toBe(false);
    expect(result.detail).toContain("a");
    expect(result.detail).toContain("db");
    expect(evaluateOne(strong, { type: "noSpof" }).passed).toBe(true);
  });

  it("fails when the design is structurally invalid", () => {
    expect(evaluateOne({ nodes: [node("a", "appServer")], edges: [] }, { type: "noSpof" }).passed).toBe(false);
  });
});

describe("surviving a loss", () => {
  const check = { type: "survivesLoss", kind: "appServer", workload: peak, maxErrorRate: 0.001 } as const;

  it("fails when the only instance is lost", () => {
    expect(evaluateOne(weak, check).passed).toBe(false);
  });

  it("fails when the remaining replicas cannot carry the load", () => {
    const tight = chain(node("c", "client"), node("a", "appServer", { replicas: 2 }));
    expect(evaluateOne(tight, check).passed).toBe(false);
  });

  it("passes when the remaining replicas can carry the load", () => {
    expect(evaluateOne(strong, check).passed).toBe(true);
  });

  it("fails when the design has no such component", () => {
    const result = evaluateOne(strong, { ...check, kind: "nosqlDb" });
    expect(result.passed).toBe(false);
    expect(result.detail).toMatch(/no /i);
  });
});

describe("backlog", () => {
  it("fails when queued work builds up", () => {
    const d = chain(node("c", "client"), node("q", "queue"), node("w", "appServer"));
    const check = { type: "noBacklog", workload: { rps: 3000, readRatio: 0 }, maxBacklogRps: 1 } as const;
    expect(evaluateOne(d, check).passed).toBe(false);
    const fixed = chain(node("c", "client"), node("q", "queue"), node("w", "appServer", { replicas: 6 }));
    expect(evaluateOne(fixed, check).passed).toBe(true);
  });
});

describe("rubricScore", () => {
  it("counts passes", () => {
    const results = evaluateRubric(weak, [
      { id: "a", ...meta, type: "has", anyOf: ["appServer"] },
      { id: "b", ...meta, type: "has", anyOf: ["cache"] },
    ]);
    expect(rubricScore(results)).toEqual({ passed: 1, total: 2 });
    expect(rubricScore([])).toEqual({ passed: 0, total: 0 });
  });
});
