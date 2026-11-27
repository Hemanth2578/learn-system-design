import { hasUnknownEndpoint, topoSort } from "./graph";
import { MODELS, capacity, hitRatio, isCaching } from "./models";
import type { Design, DesignEdge, NodeMetrics, Route, SimOptions, SimResult, Workload } from "./types";

interface Flow {
  readonly r: number;
  readonly w: number;
}

/** Traffic at a node, split by whether a user is waiting on it or it was deferred by a queue. */
interface Load {
  readonly sync: Flow;
  readonly async: Flow;
}

const ZERO: Flow = { r: 0, w: 0 };
const NONE: Load = { sync: ZERO, async: ZERO };
const add = (a: Flow, b: Flow): Flow => ({ r: a.r + b.r, w: a.w + b.w });
const scale = (f: Flow, k: number): Flow => ({ r: f.r * k, w: f.w * k });
const total = (f: Flow): number => f.r + f.w;
const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

const BOTTLENECK_THRESHOLD = 0.8;
const MAX_QUEUEING_UTILIZATION = 0.95;
const EPSILON = 1e-9;

/** Does a connection with this route carry reads ("r") or writes ("w")? */
const accepts = (route: Route | undefined, kind: "r" | "w"): boolean =>
  route === undefined || route === "all" || (route === "read") === (kind === "r");

/**
 * Steady-state, deterministic simulation. Traffic is propagated through the
 * graph in topological order; each node sheds load above its capacity.
 *
 * Simplifications, on purpose: a request follows exactly one path (no
 * fan-out copies), requests of one kind are split evenly among the connections
 * that accept them, and only load balancers are health-aware. Work that passes
 * through a queue is tracked separately, because users do not wait for it:
 * what it cannot finish becomes backlog, not errors.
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
  const out = new Map<string, DesignEdge[]>(design.nodes.map((n) => [n.id, []]));
  for (const e of design.edges) out.get(e.source)?.push(e);
  const failedIds = new Set(options.failedNodeIds ?? []);

  const inflow = new Map<string, Load>();
  const syncEdgeFlows = new Map<string, { target: string; flow: number }[]>();
  const servedSyncRps = new Map<string, number>();
  const metrics: Record<string, NodeMetrics> = {};

  const clientShare: Flow = { r: (rps * readRatio) / clients.length, w: (rps * (1 - readRatio)) / clients.length };
  for (const c of clients) inflow.set(c.id, { sync: clientShare, async: ZERO });

  for (const id of order) {
    const n = byId.get(id) as NonNullable<ReturnType<typeof byId.get>>;
    const inbound = inflow.get(id) ?? NONE;
    const everything = add(inbound.sync, inbound.async);
    const failed = failedIds.has(id);

    let utilization = 0;
    let accept = 1;
    if (n.kind !== "client") {
      if (failed) {
        utilization = 1;
        accept = 0;
      } else {
        const cap = capacity(n.kind, n.config);
        utilization = everything.r / cap.read + everything.w / cap.write;
        accept = utilization > 1 ? 1 / utilization : 1;
      }
    }

    const servedSync = scale(inbound.sync, accept);
    const servedAsync = scale(inbound.async, accept);
    const pass = (f: Flow): Flow => (isCaching(n.kind) ? { r: f.r * (1 - hitRatio(n.kind, n.config)), w: f.w } : f);
    // A queue takes ownership of what it receives: everything it forwards is deferred work.
    const forward: Load =
      n.kind === "queue"
        ? { sync: ZERO, async: pass(add(servedSync, servedAsync)) }
        : { sync: pass(servedSync), async: pass(servedAsync) };

    const edges = out.get(id) ?? [];
    const healthAware = n.kind === "loadBalancer";
    const usable = (e: DesignEdge) => !healthAware || !failedIds.has(e.target);
    const live = (kind: "r" | "w") => edges.filter((e) => accepts(e.route, kind) && usable(e));

    // Nowhere to send a kind of request is fine (it ends here), unless a load balancer has
    // targets for it and every one has failed.
    let lostSync = 0;
    let lostAsync = 0;
    for (const kind of ["r", "w"] as const) {
      if (live(kind).length === 0 && edges.some((e) => accepts(e.route, kind))) {
        lostSync += forward.sync[kind];
        lostAsync += forward.async[kind];
      }
    }

    const readTargets = live("r").length;
    const writeTargets = live("w").length;
    const flows: { target: string; flow: number }[] = [];
    for (const e of edges) {
      if (!usable(e)) continue;
      const toReads = accepts(e.route, "r") ? 1 / readTargets : 0;
      const toWrites = accepts(e.route, "w") ? 1 / writeTargets : 0;
      const share = (f: Flow): Flow => ({ r: f.r * toReads, w: f.w * toWrites });
      const sync = share(forward.sync);
      const deferred = share(forward.async);
      if (total(sync) + total(deferred) === 0) continue;
      const current = inflow.get(e.target) ?? NONE;
      inflow.set(e.target, { sync: add(current.sync, sync), async: add(current.async, deferred) });
      flows.push({ target: e.target, flow: total(sync) });
    }
    syncEdgeFlows.set(id, flows);

    const syncDropped = total(inbound.sync) - total(servedSync) + lostSync;
    const asyncDropped = total(inbound.async) - total(servedAsync) + lostAsync;
    servedSyncRps.set(id, total(servedSync));

    const loaded = Math.min(utilization, 1);
    const p50 = failed ? 0 : MODELS[n.kind].latencyMs / (1 - Math.min(loaded, MAX_QUEUEING_UTILIZATION));
    metrics[id] = {
      id,
      inboundRps: total(everything),
      servedRps: total(servedSync) + total(servedAsync),
      droppedRps: syncDropped + asyncDropped,
      syncDroppedRps: syncDropped,
      asyncDroppedRps: asyncDropped,
      utilization,
      p50Ms: p50,
      p99Ms: p50 * (1 + 3 * loaded),
      async: total(inbound.async) > EPSILON && total(inbound.sync) <= EPSILON,
      failed,
    };
  }

  const all = Object.values(metrics);
  const dropped = sum(all.map((m) => m.syncDroppedRps));
  const completed = Math.max(0, rps - dropped);
  const latencySum = sum(all.map((m) => (servedSyncRps.get(m.id) ?? 0) * m.p50Ms));

  // Worst-case path latency: walk the graph backwards from the leaves, following user-facing flow only.
  const worst = new Map<string, number>();
  for (const id of [...order].reverse()) {
    const next = (syncEdgeFlows.get(id) ?? []).filter((e) => e.flow > 0).map((e) => worst.get(e.target) ?? 0);
    worst.set(id, metrics[id].p99Ms + Math.max(0, ...next));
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
    p50Ms: completed > EPSILON ? latencySum / completed : 0,
    p99Ms: completed > EPSILON ? Math.max(...clients.map((c) => worst.get(c.id) ?? 0)) : 0,
    backlogRps: sum(all.map((m) => m.asyncDroppedRps)),
    bottleneckId: busiest !== null && busiest.utilization >= BOTTLENECK_THRESHOLD ? busiest.id : null,
  };
}
