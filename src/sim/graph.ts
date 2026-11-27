import type { Design } from "./types";

export function hasUnknownEndpoint(design: Design): boolean {
  const ids = new Set(design.nodes.map((n) => n.id));
  return design.edges.some((e) => !ids.has(e.source) || !ids.has(e.target));
}

export function successors(design: Design): Map<string, string[]> {
  const out = new Map<string, string[]>(design.nodes.map((n) => [n.id, []]));
  for (const e of design.edges) out.get(e.source)?.push(e.target);
  return out;
}

/** Kahn's algorithm. Returns node ids in dependency order, or null on a cycle. */
export function topoSort(design: Design): string[] | null {
  const out = successors(design);
  const indegree = new Map<string, number>(design.nodes.map((n) => [n.id, 0]));
  for (const targets of out.values()) {
    for (const t of targets) indegree.set(t, (indegree.get(t) ?? 0) + 1);
  }
  const queue = design.nodes.filter((n) => indegree.get(n.id) === 0).map((n) => n.id);
  const order: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    order.push(id);
    for (const t of out.get(id) ?? []) {
      const left = (indegree.get(t) ?? 0) - 1;
      indegree.set(t, left);
      if (left === 0) queue.push(t);
    }
  }
  return order.length === design.nodes.length ? order : null;
}

/** Ids reachable from any client, following edge direction. */
export function reachableFromClients(design: Design): Set<string> {
  const out = successors(design);
  const seen = new Set<string>();
  const stack = design.nodes.filter((n) => n.kind === "client").map((n) => n.id);
  while (stack.length > 0) {
    const id = stack.pop() as string;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(out.get(id) ?? []));
  }
  return seen;
}
