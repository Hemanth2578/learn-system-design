import type { NodeConfig, NodeKind } from "@/sim";

export interface CatalogEntry {
  readonly kind: NodeKind;
  readonly label: string;
  readonly blurb: string;
  readonly fields: { readonly replicas: boolean; readonly shards: boolean; readonly hitRatio: boolean };
}

const f = (replicas: boolean, shards: boolean, hitRatio: boolean) => ({ replicas, shards, hitRatio });

export const CATALOG: readonly CatalogEntry[] = [
  { kind: "client", label: "Client", blurb: "Users or apps that send requests.", fields: f(false, false, false) },
  {
    kind: "loadBalancer",
    label: "Load balancer",
    blurb: "Spreads requests across its targets and routes around failed ones.",
    fields: f(true, false, false),
  },
  {
    kind: "appServer",
    label: "App server",
    blurb: "Runs business logic. Add replicas to scale out.",
    fields: f(true, false, false),
  },
  {
    kind: "cache",
    label: "Cache",
    blurb: "Answers repeated reads from memory so the database sees fewer. Writes pass through.",
    fields: f(true, true, true),
  },
  {
    kind: "sqlDb",
    label: "SQL database",
    blurb: "Single leader: replicas add read capacity, but writes only scale with shards.",
    fields: f(true, true, false),
  },
  {
    kind: "nosqlDb",
    label: "NoSQL database",
    blurb: "Reads and writes both scale by adding nodes or shards.",
    fields: f(true, true, false),
  },
  {
    kind: "queue",
    label: "Message queue",
    blurb: "Buffers work for consumers, taking it off the user's request path. Overload becomes backlog, not errors.",
    fields: f(true, false, false),
  },
  {
    kind: "cdn",
    label: "CDN",
    blurb: "Edge cache for static and popular content.",
    fields: f(true, false, true),
  },
  {
    kind: "objectStore",
    label: "Object store",
    blurb: "Cheap, durable storage for blobs such as images and video.",
    fields: f(true, true, false),
  },
];

const byKind = new Map(CATALOG.map((e) => [e.kind, e]));

export const catalogEntry = (kind: NodeKind): CatalogEntry => byKind.get(kind) as CatalogEntry;

export const isNodeKind = (value: string): value is NodeKind => byKind.has(value as NodeKind);

export function configSummary(config: NodeConfig): string {
  const parts: string[] = [];
  if ((config.replicas ?? 1) > 1) parts.push(`${config.replicas} replicas`);
  if ((config.shards ?? 1) > 1) parts.push(`${config.shards} shards`);
  if (config.hitRatio !== undefined) parts.push(`${Math.round(config.hitRatio * 100)}% hits`);
  return parts.join(" · ");
}

export function fmtRps(n: number): string {
  if (n >= 10_000) return `${Math.round(n / 1000)}k`;
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}k`;
  return String(Math.round(n));
}

export function fmtMs(n: number): string {
  if (n >= 1_000) return `${(n / 1000).toFixed(1)} s`;
  return `${n < 10 ? n.toFixed(1) : Math.round(n)} ms`;
}

export function fmtPct(fraction: number): string {
  return fraction > 9.99 ? ">999%" : `${Math.round(fraction * 100)}%`;
}
