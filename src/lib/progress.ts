import { z } from "zod";

export const PROGRESS_KEY = "sdl-progress-v1";

const progressSchema = z.object({
  version: z.literal(1),
  completed: z.array(z.string().max(200)).max(1000),
});

/** Lenient on purpose: storage can be missing, stale or edited by hand. Bad data means no progress. */
export function parseProgress(text: string | null): ReadonlySet<string> {
  if (text === null) return new Set();
  try {
    const parsed = progressSchema.safeParse(JSON.parse(text));
    return parsed.success ? new Set(parsed.data.completed) : new Set();
  } catch {
    return new Set();
  }
}

export const serializeProgress = (completed: ReadonlySet<string>): string =>
  JSON.stringify({ version: 1, completed: [...completed] });

export function toggleCompleted(completed: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(completed);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
