import { describe, expect, it } from "vitest";
import { checkpoint, emptyTimeline, redo, undo } from "./timeline";

describe("timeline", () => {
  it("starts with nothing to undo or redo", () => {
    expect(undo(emptyTimeline<number>(), 1)).toBeNull();
    expect(redo(emptyTimeline<number>(), 1)).toBeNull();
  });

  it("checkpoint records the live state and clears the redo stack", () => {
    const t = checkpoint(checkpoint(emptyTimeline<number>(), 1), 2);
    expect(t.past).toEqual([1, 2]);
    const undone = undo(t, 3);
    expect(undone?.live).toBe(2);
    expect(checkpoint(undone!.timeline, 2).future).toEqual([]);
  });

  it("undo then redo returns to the same state", () => {
    const t = checkpoint(emptyTimeline<string>(), "a");
    const back = undo(t, "b");
    expect(back?.live).toBe("a");
    const forward = redo(back!.timeline, back!.live);
    expect(forward?.live).toBe("b");
    expect(forward?.timeline.past).toEqual(["a"]);
  });

  it("keeps only the most recent entries up to the limit", () => {
    let t = emptyTimeline<number>();
    for (let i = 0; i < 5; i++) t = checkpoint(t, i, 3);
    expect(t.past).toEqual([2, 3, 4]);
  });

  it("does not mutate the previous timeline", () => {
    const t = checkpoint(emptyTimeline<number>(), 1);
    const snapshot = { past: [...t.past], future: [...t.future] };
    undo(t, 2);
    checkpoint(t, 9);
    expect({ past: t.past, future: t.future }).toEqual(snapshot);
  });
});
