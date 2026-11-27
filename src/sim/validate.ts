import { hasUnknownEndpoint, reachableFromClients, topoSort } from "./graph";
import { isCaching, replicasOf } from "./models";
import type { Design, Issue, NodeKind, Workload } from "./types";

const SPOF_KINDS: ReadonlySet<NodeKind> = new Set(["loadBalancer", "appServer", "sqlDb", "nosqlDb"]);
const READ_HEAVY = 0.8;

/**
 * Structural problems stop the analysis early: reachability and failure
 * advice are meaningless on a graph that is not a valid DAG with a client.
 */
export function validate(design: Design, workload: Workload): Issue[] {
  if (hasUnknownEndpoint(design)) {
    return [{ code: "UNKNOWN_NODE", severity: "error", message: "An edge points to a component that does not exist." }];
  }
  if (!design.nodes.some((n) => n.kind === "client")) {
    return [{ code: "NO_CLIENT", severity: "error", message: "Add a client so traffic has somewhere to start." }];
  }
  if (topoSort(design) === null) {
    return [{ code: "CYCLE", severity: "error", message: "The design has a loop. Requests must flow one way." }];
  }

  const issues: Issue[] = [];
  const reachable = reachableFromClients(design);

  for (const n of design.nodes) {
    if (!reachable.has(n.id)) {
      issues.push({
        code: "UNREACHABLE",
        severity: "warning",
        nodeId: n.id,
        message: `${n.id} receives no traffic. Connect it to the request path.`,
      });
    } else if (SPOF_KINDS.has(n.kind) && replicasOf(n.config) <= 1) {
      issues.push({
        code: "SPOF",
        severity: "warning",
        nodeId: n.id,
        message: `${n.id} is a single point of failure. Add a replica.`,
      });
    }
  }

  const hasCache = design.nodes.some((n) => isCaching(n.kind));
  if (workload.readRatio >= READ_HEAVY && !hasCache) {
    issues.push({
      code: "NO_CACHE",
      severity: "info",
      message: "The workload is read-heavy. A cache or CDN could absorb most reads.",
    });
  }
  return issues;
}
