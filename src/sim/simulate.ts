import { hasUnknownEndpoint, successors, topoSort } from "./graph";
import { MODELS, capacity, hitRatio, isCaching } from "./models";
import type { Design, NodeMetrics, SimOptions, SimResult, Workload } from "./types";

interface Flow {
  readonly r: number;
  readonly w: number;
}

const ZERO: Flow = { r: 0, w: 0 };
const add = (a: Flow, b: Flow): Flow => ({ r: a.r + b.r, w: a.w + b.w });
const scale = (f: Flow, k: number): Flow => ({ r: f.r * k, w: f.w * k });
const total = (f: Flow): number => f.r + f.w;

const BOTTLENECK_THRESHOLD = 0.8;
const MAX_QUEUEING_UTILIZATION = 0.95;

/**
 * Steady-state, deterministic simulation. Traffic is propagated through the
 * graph in topological order; each node sheds load above its capacity.
 *
 * Simplifications, on purpose: requests fan out evenly (no fan-out copies),
 * only load balancers are health-aware, and a node counts as asynchronous if
 * any of its inbound traffic passes through a queue.
 */
export function simulate(design: Design, workload: Workload, options: SimOptions = {}): SimResult {
  const { rps, readRatio } = workload;
  if (!Number.isFinite(rps) || rps < 0 || !(readRatio >= 0 && readRatio <= 1)) {
    return { ok: false, error: "INVALID_WORKLOAD" };
  }
  if (hasUnknownEndpoint(design)) return { ok: false, error: "UNKNOWN_NODE" };
  const clients = design.nodes.filter((n) => n.kind === "client");
  if (clients.length === 0) return { ok: false, error: "NO_CLIENT" };
  const order = topoSort(design);
  if (order === null) return { ok: false, error: "CYCLE" };

  const byId = new Map(design.nodes.map((n) => [n.id, n]));
  const out = successors(design);
  const failedIds = new Set(options.failedNodeIds ?? []);

  const inflow = new Map<string, Flow>();
  const asyncIds = new Set<string>();
  const outFlows = new Map<string, { target: string; flow: number }[]>();
  const metrics: Record<string, NodeMetrics> = {};

  const clientShare: Flow = { r: (rps * readRatio) / clients.length, w: (rps * (1 - readRatio)) / clients.length };
  for (const c of clients) inflow.set(c.id, clientShare);

  for (const id of order) {
    const n = byId.get(id) as NonNullable<ReturnType<typeof byId.get>>;
    const inbound = inflow.get(id) ?? ZERO;
    const failed = failedIds.has(id);
    const isAsync = asyncIds.has(id);

    let utilization = 0;
    let accept = 1;
    if (n.kind !== "client") {
      if (failed) {
        utilization = 1;
        accept = 0;
      } else {
        const cap = capacity(n.kind, n.config);
        utilization = inbound.r / cap.read + inbound.w / cap.write;
        accept = utilization > 1 ? 1 / utilization : 1;
      }
    }

    const served = scale(inbound, accept);
    const forward: Flow = isCaching(n.kind)
      ? { r: served.r * (1 - hitRatio(n.kind, n.config)), w: served.w }
      : served;

    const targets = out.get(id) ?? [];
    const eligible = n.kind === "loadBalancer" ? targets.filter((t) => !failedIds.has(t)) : targets;
    let lost = 0;
    if (eligible.length === 0) {
      if (targets.length > 0) lost = total(forward);
    } else {
      const share = scale(forward, 1 / eligible.length);
      const nextAsync = isAsync || n.kind === "queue";
      outFlows.set(
        id,
        eligible.map((target) => ({ target, flow: total(share) })),
      );
      for (const target of eligible) {
        inflow.set(target, add(inflow.get(target) ?? ZERO, share));
        if (nextAsync) asyncIds.add(target);
      }
    }

    const loaded = Math.min(utilization, 1);
    const p50 = failed ? 0 : MODELS[n.kind].latencyMs / (1 - Math.min(loaded, MAX_QUEUEING_UTILIZATION));
    metrics[id] = {
      id,
      inboundRps: total(inbound),
      servedRps: total(served),
      droppedRps: total(inbound) - total(served) + lost,
      utilization,
      p50Ms: p50,
      p99Ms: p50 * (1 + 3 * loaded),
      async: isAsync,
      failed,
    };
  }

  const all = Object.values(metrics);
  const sync = all.filter((m) => !m.async);
  const dropped = sync.reduce((sum, m) => sum + m.droppedRps, 0);
  const completed = Math.max(0, rps - dropped);
  const latencySum = sync.reduce((sum, m) => sum + m.servedRps * m.p50Ms, 0);

  // Worst-case path latency: walk the graph backwards from the leaves.
  const worst = new Map<string, number>();
  for (const id of [...order].reverse()) {
    const m = metrics[id];
    const next = (outFlows.get(id) ?? [])
      .filter((e) => e.flow > 0 && !metrics[e.target].async)
      .map((e) => worst.get(e.target) ?? 0);
    worst.set(id, m.p99Ms + Math.max(0, ...next));
  }

  const busiest = all
    .filter((m) => byId.get(m.id)?.kind !== "client")
    .reduce<NodeMetrics | null>((top, m) => (top === null || m.utilization > top.utilization ? m : top), null);

  return {
    ok: true,
    nodes: metrics,
    totalRps: rps,
    throughputRps: completed,
    errorRate: rps === 0 ? 0 : Math.min(1, dropped / rps),
    p50Ms: completed > 1e-9 ? latencySum / completed : 0,
    p99Ms: completed > 1e-9 ? Math.max(...clients.map((c) => worst.get(c.id) ?? 0)) : 0,
    backlogRps: all.filter((m) => m.async).reduce((sum, m) => sum + m.droppedRps, 0),
    bottleneckId: busiest !== null && busiest.utilization >= BOTTLENECK_THRESHOLD ? busiest.id : null,
  };
}
