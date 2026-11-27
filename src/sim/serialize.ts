import { z } from "zod";
import { MODELS } from "./models";
import type { NodeKind } from "./types";

const MAX_NODES = 100;
const MAX_EDGES = 300;
const MAX_CHARS = 1_000_000;

const kinds = Object.keys(MODELS) as [NodeKind, ...NodeKind[]];
const count = z.number().int().min(1).max(1000);

const savedDesignSchema = z
  .object({
    version: z.literal(1),
    workload: z.object({
      rps: z.number().min(0).max(10_000_000),
      readRatio: z.number().min(0).max(1),
    }),
    nodes: z
      .array(
        z.object({
          id: z.string().min(1).max(64),
          kind: z.enum(kinds),
          config: z
            .object({
              replicas: count.optional(),
              shards: count.optional(),
              hitRatio: z.number().min(0).max(1).optional(),
            })
            .optional(),
          position: z.object({ x: z.number(), y: z.number() }),
        }),
      )
      .max(MAX_NODES),
    edges: z
      .array(z.object({ source: z.string(), target: z.string(), route: z.enum(["all", "read", "write"]).optional() }))
      .max(MAX_EDGES),
  })
  .refine((d) => new Set(d.nodes.map((n) => n.id)).size === d.nodes.length, {
    message: "Duplicate node ids",
    path: ["nodes"],
  })
  .refine(
    (d) => {
      const ids = new Set(d.nodes.map((n) => n.id));
      return d.edges.every((e) => ids.has(e.source) && ids.has(e.target));
    },
    { message: "An edge references a missing node", path: ["edges"] },
  );

export type SavedDesign = z.infer<typeof savedDesignSchema>;

export type ParseResult = { readonly ok: true; readonly value: SavedDesign } | { readonly ok: false; readonly error: string };

export const serializeDesign = (design: SavedDesign): string => JSON.stringify(design, null, 2);

/** Validates untrusted JSON. Never evaluates or executes anything from the input. */
export function parseDesign(text: string): ParseResult {
  if (text.length > MAX_CHARS) return { ok: false, error: "The file is too large." };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "The file is not valid JSON." };
  }
  const result = savedDesignSchema.safeParse(raw);
  if (result.success) return { ok: true, value: result.data };
  const issue = result.error.issues[0];
  const where = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
  return { ok: false, error: `${where}${issue.message}` };
}
