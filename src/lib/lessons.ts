import { z } from "zod";

export const TRACKS = ["concepts", "case-studies"] as const;
export type Track = (typeof TRACKS)[number];

export const TRACK_TITLES: Readonly<Record<Track, string>> = {
  concepts: "Concepts",
  "case-studies": "Case studies",
};

export const isTrack = (value: string): value is Track => (TRACKS as readonly string[]).includes(value);

export const LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type Level = (typeof LEVELS)[number];

export const LEVEL_TITLES: Readonly<Record<Level, string>> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

/** The shape every lesson file exports as `lesson`. Checked when the catalog is built. */
const lessonMetaSchema = z.object({
  title: z.string().min(1).max(120),
  summary: z.string().min(1).max(300),
  level: z.enum(LEVELS),
  /** Position within the lesson's track and level. */
  order: z.number().int().min(1),
  minutes: z.number().int().min(1).max(240),
  /** Lesson ids such as "concepts/caching". May point across tracks. */
  prerequisites: z.array(z.string()).default([]),
});

export type LessonMeta = z.infer<typeof lessonMetaSchema>;

export interface LessonSummary extends LessonMeta {
  readonly id: string;
  readonly track: Track;
  readonly slug: string;
}

export const lessonId = (track: Track, slug: string): string => `${track}/${slug}`;

export const lessonHref = (lesson: Pick<LessonSummary, "track" | "slug">): string =>
  `/learn/${lesson.track}/${lesson.slug}`;

export function makeSummary(track: Track, slug: string, raw: unknown): LessonSummary {
  const id = lessonId(track, slug);
  const parsed = lessonMetaSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`Invalid lesson metadata in ${id}: ${issue.path.join(".") || "(root)"}: ${issue.message}`);
  }
  return { ...parsed.data, id, track, slug };
}

const trackIndex = (track: Track) => TRACKS.indexOf(track);
const levelIndex = (level: Level) => LEVELS.indexOf(level);

/** Reading order: by track, then level (beginner first), then order within the level. */
export function sortLessons(lessons: readonly LessonSummary[]): LessonSummary[] {
  return [...lessons].sort(
    (a, b) =>
      trackIndex(a.track) - trackIndex(b.track) ||
      levelIndex(a.level) - levelIndex(b.level) ||
      a.order - b.order ||
      a.slug.localeCompare(b.slug),
  );
}

/** Lessons of one already-sorted list, split by level. Levels with no lessons are empty arrays. */
export function groupByLevel(lessons: readonly LessonSummary[]): Record<Level, LessonSummary[]> {
  return {
    beginner: lessons.filter((l) => l.level === "beginner"),
    intermediate: lessons.filter((l) => l.level === "intermediate"),
    advanced: lessons.filter((l) => l.level === "advanced"),
  };
}

export function lessonsByTrack(lessons: readonly LessonSummary[]): Record<Track, LessonSummary[]> {
  const sorted = sortLessons(lessons);
  return {
    concepts: sorted.filter((l) => l.track === "concepts"),
    "case-studies": sorted.filter((l) => l.track === "case-studies"),
  };
}

export function neighbours(
  lessons: readonly LessonSummary[],
  id: string,
): { prev: LessonSummary | null; next: LessonSummary | null } {
  const current = lessons.find((l) => l.id === id);
  if (!current) return { prev: null, next: null };
  const track = lessonsByTrack(lessons)[current.track];
  const i = track.findIndex((l) => l.id === id);
  return { prev: track[i - 1] ?? null, next: track[i + 1] ?? null };
}

export const unmetPrerequisites = (lesson: LessonSummary, completed: ReadonlySet<string>): string[] =>
  lesson.prerequisites.filter((id) => !completed.has(id));

export function nextUp(lessons: readonly LessonSummary[], completed: ReadonlySet<string>): LessonSummary | null {
  return (
    sortLessons(lessons).find((l) => !completed.has(l.id) && unmetPrerequisites(l, completed).length === 0) ?? null
  );
}

export function trackProgress(
  lessons: readonly LessonSummary[],
  track: Track,
  completed: ReadonlySet<string>,
): { done: number; total: number } {
  const inTrack = lessons.filter((l) => l.track === track);
  return { done: inTrack.filter((l) => completed.has(l.id)).length, total: inTrack.length };
}

/** Content integrity checks. Returns human-readable problems; empty means the catalog is sound. */
export function validateCatalog(lessons: readonly LessonSummary[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const orders = new Set<string>();

  for (const l of lessons) {
    if (ids.has(l.id)) problems.push(`Duplicate id ${l.id}`);
    ids.add(l.id);
    const key = `${l.track}:${l.level}:${l.order}`;
    if (orders.has(key)) problems.push(`${l.id} has the same order (${l.order}) as another ${l.level} ${l.track} lesson`);
    orders.add(key);
  }
  for (const l of lessons) {
    for (const p of l.prerequisites) {
      if (p === l.id) problems.push(`${l.id} lists itself as a prerequisite`);
      else if (!ids.has(p)) problems.push(`${l.id} has unknown prerequisite ${p}`);
    }
  }

  const deps = new Map(lessons.map((l) => [l.id, l.prerequisites]));
  const state = new Map<string, "visiting" | "done">();
  const visit = (id: string): boolean => {
    if (state.get(id) === "done") return false;
    if (state.get(id) === "visiting") return true;
    state.set(id, "visiting");
    const cyclic = (deps.get(id) ?? []).some((p) => p !== id && deps.has(p) && visit(p));
    state.set(id, "done");
    return cyclic;
  };
  if ([...deps.keys()].some(visit)) problems.push("Prerequisites contain a cycle");
  return problems;
}
