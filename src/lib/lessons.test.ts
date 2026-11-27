import { describe, expect, it } from "vitest";
import {
  lessonId,
  lessonsByTrack,
  makeSummary,
  neighbours,
  nextUp,
  sortLessons,
  trackProgress,
  unmetPrerequisites,
  validateCatalog,
  type LessonSummary,
  type Track,
} from "./lessons";

const lesson = (
  track: Track,
  slug: string,
  order: number,
  prerequisites: string[] = [],
): LessonSummary => ({
  id: lessonId(track, slug),
  track,
  slug,
  title: slug,
  summary: `About ${slug}`,
  order,
  minutes: 5,
  prerequisites,
});

const catalog = [
  lesson("case-studies", "feed", 1, ["concepts/caching"]),
  lesson("concepts", "caching", 2, ["concepts/scaling"]),
  lesson("concepts", "scaling", 1),
];

describe("makeSummary", () => {
  it("builds a summary and defaults prerequisites to empty", () => {
    const s = makeSummary("concepts", "scaling", { title: "Scaling", summary: "Grow", order: 1, minutes: 8 });
    expect(s).toMatchObject({ id: "concepts/scaling", track: "concepts", slug: "scaling", prerequisites: [] });
  });

  it("throws a message naming the lesson and field when metadata is invalid", () => {
    expect(() => makeSummary("concepts", "bad", { title: "", summary: "x", order: 1, minutes: 5 })).toThrow(
      /concepts\/bad[\s\S]*title/,
    );
    expect(() => makeSummary("concepts", "bad", { title: "T", summary: "x", order: 0, minutes: 5 })).toThrow(/order/);
    expect(() => makeSummary("concepts", "bad", null)).toThrow(/concepts\/bad/);
  });
});

describe("ordering", () => {
  it("sorts by track, then order", () => {
    expect(sortLessons(catalog).map((l) => l.id)).toEqual(["concepts/scaling", "concepts/caching", "case-studies/feed"]);
  });

  it("does not mutate its input", () => {
    const copy = [...catalog];
    sortLessons(catalog);
    expect(catalog).toEqual(copy);
  });

  it("groups lessons by track in order", () => {
    const grouped = lessonsByTrack(catalog);
    expect(grouped.concepts.map((l) => l.slug)).toEqual(["scaling", "caching"]);
    expect(grouped["case-studies"].map((l) => l.slug)).toEqual(["feed"]);
  });

  it("finds previous and next lessons within a track only", () => {
    expect(neighbours(catalog, "concepts/scaling")).toEqual({ prev: null, next: catalog[1] });
    expect(neighbours(catalog, "concepts/caching")).toEqual({ prev: catalog[2], next: null });
    expect(neighbours(catalog, "nope")).toEqual({ prev: null, next: null });
  });
});

describe("prerequisites and progress", () => {
  it("lists unmet prerequisites", () => {
    expect(unmetPrerequisites(catalog[1], new Set())).toEqual(["concepts/scaling"]);
    expect(unmetPrerequisites(catalog[1], new Set(["concepts/scaling"]))).toEqual([]);
  });

  it("suggests the first incomplete lesson whose prerequisites are met", () => {
    expect(nextUp(catalog, new Set())?.id).toBe("concepts/scaling");
    expect(nextUp(catalog, new Set(["concepts/scaling"]))?.id).toBe("concepts/caching");
    expect(nextUp(catalog, new Set(["concepts/scaling", "concepts/caching"]))?.id).toBe("case-studies/feed");
  });

  it("returns null when everything is complete or nothing is available", () => {
    expect(nextUp(catalog, new Set(catalog.map((l) => l.id)))).toBeNull();
    expect(nextUp([lesson("concepts", "a", 1, ["concepts/ghost"])], new Set())).toBeNull();
  });

  it("counts completed lessons per track and ignores unknown ids", () => {
    expect(trackProgress(catalog, "concepts", new Set(["concepts/scaling", "stale/id"]))).toEqual({ done: 1, total: 2 });
    expect(trackProgress(catalog, "case-studies", new Set())).toEqual({ done: 0, total: 1 });
  });
});

describe("validateCatalog", () => {
  it("accepts a sound catalog", () => {
    expect(validateCatalog(catalog)).toEqual([]);
  });

  it("reports duplicate ids and duplicate order numbers", () => {
    const problems = validateCatalog([lesson("concepts", "a", 1), lesson("concepts", "a", 2), lesson("concepts", "b", 2)]);
    expect(problems.join("\n")).toMatch(/duplicate id concepts\/a/i);
    expect(problems.join("\n")).toMatch(/same order/i);
  });

  it("reports unknown and self prerequisites", () => {
    const problems = validateCatalog([
      lesson("concepts", "a", 1, ["concepts/ghost", "concepts/a"]),
    ]);
    expect(problems.join("\n")).toMatch(/unknown prerequisite concepts\/ghost/i);
    expect(problems.join("\n")).toMatch(/itself/i);
  });

  it("reports prerequisite cycles", () => {
    const problems = validateCatalog([
      lesson("concepts", "a", 1, ["concepts/b"]),
      lesson("concepts", "b", 2, ["concepts/a"]),
    ]);
    expect(problems.join("\n")).toMatch(/cycle/i);
  });
});
