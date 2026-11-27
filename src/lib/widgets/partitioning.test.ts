import { describe, expect, it } from "vitest";
import { hashKey, imbalance, partitionFor, partitionLoads, saltHotKey, type KeyWeight } from "./partitioning";

describe("hashKey", () => {
  it("matches published FNV-1a 32-bit values", () => {
    expect(hashKey("")).toBe(0x811c9dc5);
    expect(hashKey("a")).toBe(0xe40c292c);
  });

  it("is deterministic and unsigned", () => {
    expect(hashKey("user-42")).toBe(hashKey("user-42"));
    expect(hashKey("user-42")).toBeGreaterThanOrEqual(0);
  });
});

describe("partitionFor", () => {
  it("keeps hash partitions in range", () => {
    for (const key of ["a", "bob", "zed", "42", "", "Ünï"]) {
      const p = partitionFor(key, 5, "hash");
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(5);
    }
  });

  it("splits the alphabet evenly for range partitioning", () => {
    expect(partitionFor("apple", 4, "range")).toBe(0);
    expect(partitionFor("m", 4, "range")).toBe(1);
    expect(partitionFor("n", 4, "range")).toBe(2);
    expect(partitionFor("Zebra", 4, "range")).toBe(3);
  });

  it("puts keys that do not start with a letter in the first range", () => {
    expect(partitionFor("42", 4, "range")).toBe(0);
    expect(partitionFor("", 4, "range")).toBe(0);
  });

  it("rejects a non-positive partition count", () => {
    expect(() => partitionFor("a", 0, "hash")).toThrow(RangeError);
  });
});

describe("loads and imbalance", () => {
  const keys: KeyWeight[] = Array.from({ length: 40 }, (_, i) => ({ key: `user-${i}`, weight: 1 }));

  it("conserves total weight", () => {
    const loads = partitionLoads(keys, 4, "hash");
    expect(loads).toHaveLength(4);
    expect(loads.reduce((a, b) => a + b, 0)).toBe(40);
  });

  it("reports 1 for a perfect spread and for no load", () => {
    expect(imbalance([10, 10, 10])).toBe(1);
    expect(imbalance([0, 0])).toBe(1);
    expect(imbalance([30, 0, 0])).toBe(3);
  });

  it("shows range partitioning skewing when keys share a first letter", () => {
    expect(imbalance(partitionLoads(keys, 4, "range"))).toBe(4);
    expect(imbalance(partitionLoads(keys, 4, "hash"))).toBeLessThan(2);
  });
});

describe("saltHotKey", () => {
  const keys: KeyWeight[] = [
    ...Array.from({ length: 40 }, (_, i) => ({ key: `user-${i}`, weight: 1 })),
    { key: "celebrity", weight: 200 },
  ];

  it("splits the hot key into equal shares that keep the total", () => {
    const salted = saltHotKey(keys, "celebrity", 8);
    const shares = salted.filter((k) => k.key.startsWith("celebrity#"));
    expect(shares).toHaveLength(8);
    expect(shares.every((s) => s.weight === 25)).toBe(true);
    expect(salted.reduce((sum, k) => sum + k.weight, 0)).toBe(240);
  });

  it("leaves the keys alone for one way, or when the key is absent", () => {
    expect(saltHotKey(keys, "celebrity", 1)).toEqual(keys);
    expect(saltHotKey(keys, "nobody", 8)).toEqual(keys);
  });

  it("reduces imbalance under hash partitioning", () => {
    const before = imbalance(partitionLoads(keys, 4, "hash"));
    const after = imbalance(partitionLoads(saltHotKey(keys, "celebrity", 8), 4, "hash"));
    expect(after).toBeLessThan(before);
  });
});
