import { describe, expect, it } from "vitest";
import { parseDesign, serializeDesign, type SavedDesign } from "./serialize";

const valid: SavedDesign = {
  version: 1,
  workload: { rps: 1000, readRatio: 0.9 },
  nodes: [
    { id: "client-1", kind: "client", position: { x: 0, y: 0 } },
    { id: "app-1", kind: "appServer", config: { replicas: 3 }, position: { x: 200, y: 0 } },
  ],
  edges: [{ source: "client-1", target: "app-1" }],
};

const withChange = (patch: Record<string, unknown>) => JSON.stringify({ ...valid, ...patch });

describe("design serialization", () => {
  it("round-trips a valid design", () => {
    const result = parseDesign(serializeDesign(valid));
    expect(result).toEqual({ ok: true, value: valid });
  });

  it("keeps connection routes and rejects unknown ones", () => {
    const routed: SavedDesign = { ...valid, edges: [{ source: "client-1", target: "app-1", route: "write" }] };
    expect(parseDesign(serializeDesign(routed))).toEqual({ ok: true, value: routed });
    expect(parseDesign(withChange({ edges: [{ source: "client-1", target: "app-1", route: "sideways" }] })).ok).toBe(false);
  });

  it("rejects text that is not JSON", () => {
    expect(parseDesign("{nope")).toEqual({ ok: false, error: "The file is not valid JSON." });
  });

  it("rejects oversized input", () => {
    const result = parseDesign(" ".repeat(1_000_001));
    expect(result.ok).toBe(false);
  });

  it("rejects an unknown version", () => {
    expect(parseDesign(withChange({ version: 2 })).ok).toBe(false);
  });

  it("rejects an unknown component kind", () => {
    const nodes = [{ id: "x", kind: "mainframe", position: { x: 0, y: 0 } }];
    expect(parseDesign(withChange({ nodes, edges: [] })).ok).toBe(false);
  });

  it("rejects duplicate node ids", () => {
    const nodes = [valid.nodes[0], valid.nodes[0]];
    const result = parseDesign(withChange({ nodes, edges: [] }));
    expect(result).toMatchObject({ ok: false });
    expect(result.ok === false && result.error).toMatch(/duplicate/i);
  });

  it("rejects edges that reference missing nodes", () => {
    const result = parseDesign(withChange({ edges: [{ source: "client-1", target: "ghost" }] }));
    expect(result.ok === false && result.error).toMatch(/missing node/i);
  });

  it("rejects out-of-range values", () => {
    expect(parseDesign(withChange({ workload: { rps: 10, readRatio: 1.5 } })).ok).toBe(false);
    expect(parseDesign(withChange({ workload: { rps: -5, readRatio: 0.5 } })).ok).toBe(false);
    const nodes = [{ id: "a", kind: "appServer", config: { replicas: 0 }, position: { x: 0, y: 0 } }];
    expect(parseDesign(withChange({ nodes, edges: [] })).ok).toBe(false);
    const fractional = [{ id: "a", kind: "appServer", config: { replicas: 1.5 }, position: { x: 0, y: 0 } }];
    expect(parseDesign(withChange({ nodes: fractional, edges: [] })).ok).toBe(false);
  });

  it("rejects designs with too many nodes", () => {
    const nodes = Array.from({ length: 101 }, (_, i) => ({ id: `n${i}`, kind: "appServer", position: { x: 0, y: 0 } }));
    expect(parseDesign(withChange({ nodes, edges: [] })).ok).toBe(false);
  });

  it("drops unknown properties instead of keeping them", () => {
    const text = JSON.stringify({ ...valid, __proto__: { polluted: true }, extra: "x" });
    const result = parseDesign(text);
    expect(result.ok && "extra" in result.value).toBe(false);
  });

  it("names the failing field in the error", () => {
    const result = parseDesign(withChange({ workload: { rps: 10, readRatio: 9 } }));
    expect(result.ok === false && result.error).toContain("workload.readRatio");
  });
});
