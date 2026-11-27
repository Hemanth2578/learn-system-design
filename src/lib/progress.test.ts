import { describe, expect, it } from "vitest";
import { parseProgress, serializeProgress, toggleCompleted } from "./progress";

describe("progress storage", () => {
  it("round-trips", () => {
    const set = new Set(["concepts/a", "concepts/b"]);
    expect(parseProgress(serializeProgress(set))).toEqual(set);
  });

  it("treats missing or corrupt data as no progress", () => {
    expect(parseProgress(null).size).toBe(0);
    expect(parseProgress("{nope").size).toBe(0);
    expect(parseProgress('{"version":2,"completed":["a"]}').size).toBe(0);
    expect(parseProgress('{"version":1,"completed":[1,2]}').size).toBe(0);
    expect(parseProgress('"hello"').size).toBe(0);
  });

  it("toggles without mutating the original", () => {
    const original: ReadonlySet<string> = new Set(["a"]);
    const added = toggleCompleted(original, "b");
    const removed = toggleCompleted(added, "a");
    expect([...original]).toEqual(["a"]);
    expect([...added].sort()).toEqual(["a", "b"]);
    expect([...removed]).toEqual(["b"]);
  });
});
