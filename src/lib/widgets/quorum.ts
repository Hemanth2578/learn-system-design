export interface QuorumAnalysis {
  /** True when every read set must share a replica with every write set (R + W > N). */
  readonly strong: boolean;
  /** Minimum number of replicas a read and a write must have in common. */
  readonly overlap: number;
  readonly writeFailuresTolerated: number;
  readonly readFailuresTolerated: number;
}

function assertValid(n: number, w: number, r: number): void {
  const ok = [n, w, r].every(Number.isInteger) && n >= 1 && w >= 1 && r >= 1 && w <= n && r <= n;
  if (!ok) throw new RangeError("need integers with 1 <= W <= N and 1 <= R <= N");
}

export function analyzeQuorum(n: number, w: number, r: number): QuorumAnalysis {
  assertValid(n, w, r);
  return {
    strong: w + r > n,
    overlap: Math.max(0, w + r - n),
    writeFailuresTolerated: n - w,
    readFailuresTolerated: n - r,
  };
}

/**
 * The unluckiest read: the write reached replicas 0..W-1, and the read asks the
 * last R replicas. The read is stale only if it asks none of the written ones.
 */
export function worstCaseRead(
  n: number,
  w: number,
  r: number,
): { writeSet: number[]; readSet: number[]; returnsStale: boolean } {
  assertValid(n, w, r);
  const writeSet = Array.from({ length: w }, (_, i) => i);
  const readSet = Array.from({ length: r }, (_, i) => n - r + i);
  return { writeSet, readSet, returnsStale: !readSet.some((i) => writeSet.includes(i)) };
}
