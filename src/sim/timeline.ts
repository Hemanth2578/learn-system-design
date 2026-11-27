/**
 * Undo/redo bookkeeping for a state that lives elsewhere (the "live" value).
 * Pure and immutable: every function returns a new timeline.
 */
export interface Timeline<T> {
  readonly past: readonly T[];
  readonly future: readonly T[];
}

const DEFAULT_LIMIT = 100;

export const emptyTimeline = <T>(): Timeline<T> => ({ past: [], future: [] });

/** Call BEFORE changing the live state. Records it and clears the redo stack. */
export function checkpoint<T>(timeline: Timeline<T>, live: T, limit = DEFAULT_LIMIT): Timeline<T> {
  return { past: [...timeline.past, live].slice(-limit), future: [] };
}

export function undo<T>(timeline: Timeline<T>, live: T): { timeline: Timeline<T>; live: T } | null {
  if (timeline.past.length === 0) return null;
  return {
    live: timeline.past[timeline.past.length - 1],
    timeline: { past: timeline.past.slice(0, -1), future: [live, ...timeline.future] },
  };
}

export function redo<T>(timeline: Timeline<T>, live: T): { timeline: Timeline<T>; live: T } | null {
  if (timeline.future.length === 0) return null;
  return {
    live: timeline.future[0],
    timeline: { past: [...timeline.past, live], future: timeline.future.slice(1) },
  };
}
