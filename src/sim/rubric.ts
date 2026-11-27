import { replicasOf } from "./models";
import { simulate } from "./simulate";
import { validate } from "./validate";
import type { Design, NodeKind, SimResult, Workload } from "./types";

interface CheckBase {
  readonly id: string;
  readonly label: string;
  /** Shown to the learner when the check fails. Point at the idea, not the answer. */
  readonly hint: string;
}

export type Check = CheckBase &
  (
    | { readonly type: "capacity"; readonly workload: Workload; readonly maxErrorRate: number; readonly maxP99Ms: number }
    | { readonly type: "headroom"; readonly workload: Workload; readonly maxUtilization: number }
    | { readonly type: "has"; readonly anyOf: readonly NodeKind[] }
    | { readonly type: "shards"; readonly kind: NodeKind; readonly min: number }
    | { readonly type: "noSpof" }
    | { readonly type: "survivesLoss"; readonly kind: NodeKind; readonly workload: Workload; readonly maxErrorRate: number }
    | { readonly type: "noBacklog"; readonly workload: Workload; readonly maxBacklogRps: number }
  );

export interface CheckResult {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly passed: boolean;
  readonly detail: string;
}

const NO_CLIENT = "Add a client first, so there is traffic to test.";
const SIM_ERRORS: Record<string, string> = {
  NO_CLIENT,
  CYCLE: "Remove the loop: requests must flow one way.",
  UNKNOWN_NODE: "A connection points to a missing component.",
  INVALID_WORKLOAD: "The test workload is invalid.",
};

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
const ms = (x: number): string => `${Math.round(x)} ms`;

type Outcome = { passed: boolean; detail: string };

function withSim(design: Design, workload: Workload, judge: (r: Extract<SimResult, { ok: true }>) => Outcome, failed: string[] = []): Outcome {
  const result = simulate(design, workload, { failedNodeIds: failed });
  return result.ok ? judge(result) : { passed: false, detail: SIM_ERRORS[result.error] ?? "The design cannot be simulated yet." };
}

/** The design with one instance of `id` lost: one replica fewer, or the whole node down if it had only one. */
function loseOne(design: Design, id: string): { design: Design; failed: string[] } {
  const target = design.nodes.find((n) => n.id === id);
  if (!target || replicasOf(target.config) <= 1) return { design, failed: [id] };
  return {
    design: {
      ...design,
      nodes: design.nodes.map((n) => (n.id === id ? { ...n, config: { ...n.config, replicas: replicasOf(n.config) - 1 } } : n)),
    },
    failed: [],
  };
}

function run(design: Design, check: Check): Outcome {
  switch (check.type) {
    case "capacity":
      return withSim(design, check.workload, (r) => ({
        passed: r.errorRate <= check.maxErrorRate && r.p99Ms <= check.maxP99Ms && r.throughputRps > 0,
        detail: `At ${r.totalRps.toLocaleString()} rps: errors ${pct(r.errorRate)} (limit ${pct(check.maxErrorRate)}), p99 ${ms(r.p99Ms)} (limit ${ms(check.maxP99Ms)}).`,
      }));

    case "headroom":
      return withSim(design, check.workload, (r) => {
        const busiest = Object.values(r.nodes)
          .filter((m) => design.nodes.find((n) => n.id === m.id)?.kind !== "client")
          .reduce((top, m) => (m.utilization > top.utilization ? m : top));
        return {
          passed: busiest.utilization <= check.maxUtilization,
          detail: `Busiest component is ${busiest.id} at ${Math.round(busiest.utilization * 100)}% (limit ${Math.round(check.maxUtilization * 100)}%).`,
        };
      });

    case "has": {
      const found = design.nodes.filter((n) => check.anyOf.includes(n.kind));
      return {
        passed: found.length > 0,
        detail: found.length > 0 ? `Found ${found.map((n) => n.id).join(", ")}.` : `None of these is in the design: ${check.anyOf.join(", ")}.`,
      };
    }

    case "shards": {
      const best = Math.max(0, ...design.nodes.filter((n) => n.kind === check.kind).map((n) => n.config?.shards ?? 1));
      return {
        passed: best >= check.min,
        detail: best === 0 ? `There is no ${check.kind} in the design.` : `Most shards on one ${check.kind}: ${best} (need ${check.min}).`,
      };
    }

    case "noSpof": {
      const issues = validate(design, { rps: 1, readRatio: 0.5 });
      if (issues.some((i) => i.severity === "error")) return { passed: false, detail: "Fix the design errors first." };
      const spofs = issues.filter((i) => i.code === "SPOF").map((i) => i.nodeId);
      return { passed: spofs.length === 0, detail: spofs.length === 0 ? "Every critical component has a replica." : `No replica for: ${spofs.join(", ")}.` };
    }

    case "survivesLoss": {
      const targets = design.nodes.filter((n) => n.kind === check.kind);
      if (targets.length === 0) return { passed: false, detail: `There is no ${check.kind} in the design.` };
      let worst = { id: targets[0].id, errorRate: 0, problem: "" };
      for (const t of targets) {
        const lost = loseOne(design, t.id);
        const outcome = simulate(lost.design, check.workload, { failedNodeIds: lost.failed });
        if (!outcome.ok) return { passed: false, detail: SIM_ERRORS[outcome.error] ?? "The design cannot be simulated yet." };
        if (outcome.errorRate >= worst.errorRate) worst = { id: t.id, errorRate: outcome.errorRate, problem: "" };
      }
      return {
        passed: worst.errorRate <= check.maxErrorRate,
        detail: `Losing one instance of ${worst.id} causes ${pct(worst.errorRate)} errors (limit ${pct(check.maxErrorRate)}).`,
      };
    }

    case "noBacklog":
      return withSim(design, check.workload, (r) => ({
        passed: r.backlogRps <= check.maxBacklogRps,
        detail: `Queue backlog grows by ${Math.round(r.backlogRps).toLocaleString()} messages per second (limit ${check.maxBacklogRps}).`,
      }));
  }
}

export function evaluateRubric(design: Design, checks: readonly Check[]): CheckResult[] {
  return checks.map((check) => {
    const { passed, detail } = run(design, check);
    return { id: check.id, label: check.label, hint: check.hint, passed, detail };
  });
}

export const rubricScore = (results: readonly CheckResult[]): { passed: number; total: number } => ({
  passed: results.filter((r) => r.passed).length,
  total: results.length,
});
