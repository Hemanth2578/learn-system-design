/**
 * Single-leader replication, reduced to timing. A write commits on the leader,
 * then each follower applies it after its own lag.
 */
export type ReplicationMode = "async" | "semi-sync" | "sync";

export interface Write {
  readonly t: number;
  readonly version: number;
}

/** Newest version visible at `now` when each write takes `delayMs` to show up. 0 means none yet. */
export function visibleVersion(writes: readonly Write[], delayMs: number, now: number): number {
  return writes.reduce((newest, w) => (w.t + delayMs <= now ? Math.max(newest, w.version) : newest), 0);
}

/**
 * How long the leader holds a write back before exposing it:
 * async exposes it at once, semi-sync after the fastest follower has it,
 * sync after every follower has it.
 */
export function commitDelayMs(mode: ReplicationMode, followerLagsMs: readonly number[]): number {
  if (mode === "async" || followerLagsMs.length === 0) return 0;
  return mode === "semi-sync" ? Math.min(...followerLagsMs) : Math.max(...followerLagsMs);
}

export const writeAckMs = (mode: ReplicationMode, leaderMs: number, followerLagsMs: readonly number[]): number =>
  leaderMs + commitDelayMs(mode, followerLagsMs);
