export type Strategy = "hash" | "range";

export interface KeyWeight {
  readonly key: string;
  /** Relative traffic for this key. */
  readonly weight: number;
}

/** FNV-1a, 32-bit. Stable across runs and platforms, unlike Math.random or object ordering. */
export function hashKey(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Hash: spreads keys evenly but scatters neighbours.
 * Range: keeps neighbours together (a-z split evenly by first letter) but follows the data's skew.
 */
export function partitionFor(key: string, partitions: number, strategy: Strategy): number {
  if (!Number.isInteger(partitions) || partitions < 1) throw new RangeError("partitions must be a positive integer");
  if (strategy === "hash") return hashKey(key) % partitions;
  const first = key.charAt(0).toLowerCase();
  const letter = first >= "a" && first <= "z" ? first.charCodeAt(0) - 97 : 0;
  return Math.floor((letter * partitions) / 26);
}

export function partitionLoads(keys: readonly KeyWeight[], partitions: number, strategy: Strategy): number[] {
  const loads = new Array<number>(partitions).fill(0);
  for (const { key, weight } of keys) loads[partitionFor(key, partitions, strategy)] += weight;
  return loads;
}

/** Busiest partition relative to the average. 1 is perfectly even. */
export function imbalance(loads: readonly number[]): number {
  const total = loads.reduce((a, b) => a + b, 0);
  if (total === 0) return 1;
  return Math.max(...loads) / (total / loads.length);
}

/** Spreads one hot key over `ways` sub-keys (key#0, key#1, ...). Reads must then query all of them. */
export function saltHotKey(keys: readonly KeyWeight[], hotKey: string, ways: number): KeyWeight[] {
  if (ways <= 1) return [...keys];
  return keys.flatMap((k) =>
    k.key === hotKey
      ? Array.from({ length: ways }, (_, i) => ({ key: `${hotKey}#${i}`, weight: k.weight / ways }))
      : [k],
  );
}
