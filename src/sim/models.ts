import type { NodeConfig, NodeKind } from "./types";

/**
 * Educational approximations, not benchmarks. Capacities are requests per
 * second for ONE replica of ONE shard; latency is the unloaded service time.
 */
interface ModelSpec {
  readonly latencyMs: number;
  readonly readCap: number;
  readonly writeCap: number;
  /** False for single-leader stores: replicas add read capacity only. */
  readonly writesScaleWithReplicas: boolean;
  readonly defaultHitRatio?: number;
}

export const MODELS: Readonly<Record<NodeKind, ModelSpec>> = {
  client: { latencyMs: 0, readCap: Infinity, writeCap: Infinity, writesScaleWithReplicas: true },
  loadBalancer: { latencyMs: 1, readCap: 50_000, writeCap: 50_000, writesScaleWithReplicas: true },
  appServer: { latencyMs: 20, readCap: 1_000, writeCap: 1_000, writesScaleWithReplicas: true },
  cache: {
    latencyMs: 1,
    readCap: 100_000,
    writeCap: 50_000,
    writesScaleWithReplicas: true,
    defaultHitRatio: 0.8,
  },
  sqlDb: { latencyMs: 10, readCap: 5_000, writeCap: 1_000, writesScaleWithReplicas: false },
  nosqlDb: { latencyMs: 5, readCap: 10_000, writeCap: 8_000, writesScaleWithReplicas: true },
  queue: { latencyMs: 2, readCap: 50_000, writeCap: 50_000, writesScaleWithReplicas: true },
  cdn: {
    latencyMs: 5,
    readCap: 200_000,
    writeCap: 200_000,
    writesScaleWithReplicas: true,
    defaultHitRatio: 0.9,
  },
  objectStore: { latencyMs: 40, readCap: 5_000, writeCap: 1_000, writesScaleWithReplicas: true },
};

const count = (n: number | undefined): number => Math.max(1, Math.floor(n ?? 1));

export const replicasOf = (config?: NodeConfig): number => count(config?.replicas);

export function capacity(kind: NodeKind, config?: NodeConfig): { read: number; write: number } {
  const spec = MODELS[kind];
  const replicas = replicasOf(config);
  const shards = count(config?.shards);
  return {
    read: spec.readCap * replicas * shards,
    write: spec.writeCap * (spec.writesScaleWithReplicas ? replicas : 1) * shards,
  };
}

export function hitRatio(kind: NodeKind, config?: NodeConfig): number {
  const value = config?.hitRatio ?? MODELS[kind].defaultHitRatio ?? 0;
  return Math.min(1, Math.max(0, value));
}

export const isCaching = (kind: NodeKind): boolean => kind === "cache" || kind === "cdn";
