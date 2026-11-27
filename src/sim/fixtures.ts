import type { Design, DesignNode, NodeConfig, NodeKind } from "./types";

export const node = (id: string, kind: NodeKind, config?: NodeConfig): DesignNode => ({
  id,
  kind,
  config,
});

export const chain = (...nodes: DesignNode[]): Design => ({
  nodes,
  edges: nodes.slice(1).map((n, i) => ({ source: nodes[i].id, target: n.id })),
});
