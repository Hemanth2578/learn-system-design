import { describe, expect, it } from "vitest";
import { evaluateRubric, rubricScore } from "@/sim/rubric";
import { parseDesign, serializeDesign } from "@/sim/serialize";
import { simulate } from "@/sim";
import { STUDIES, findStudy } from "./studies";

describe("case study content", () => {
  it("has the studies, with unique ids", () => {
    expect(STUDIES.map((s) => s.id)).toEqual([
      "url-shortener",
      "rate-limiter",
      "news-feed",
      "typeahead",
      "notification-system",
      "file-sync",
      "chat-system",
      "video-streaming",
      "web-crawler",
      "ride-sharing",
      "payments",
      "key-value-store",
      "ticket-booking",
    ]);
    expect(findStudy("news-feed")?.title).toMatch(/feed/i);
    expect(findStudy("nope")).toBeUndefined();
  });

  for (const study of STUDIES) {
    describe(study.id, () => {
      it("uses unique check ids", () => {
        const ids = study.checks.map((c) => c.id);
        expect(new Set(ids).size).toBe(ids.length);
      });

      it("has designs that survive saving and loading", () => {
        for (const design of [study.starter, study.solution]) {
          expect(parseDesign(serializeDesign(design)).ok).toBe(true);
        }
      });

      it("has designs the simulator can run", () => {
        for (const design of [study.starter, study.solution]) {
          expect(simulate(design, design.workload).ok).toBe(true);
        }
      });

      it("has a sample solution that passes every check", () => {
        const failing = evaluateRubric(study.solution, study.checks)
          .filter((r) => !r.passed)
          .map((r) => `${r.id}: ${r.detail}`);
        expect(failing).toEqual([]);
      });

      it("has a starter that leaves real work to do", () => {
        const score = rubricScore(evaluateRubric(study.starter, study.checks));
        expect(score.passed).toBeLessThanOrEqual(Math.floor(score.total / 2));
        expect(score.total).toBeGreaterThanOrEqual(6);
      });

      it("gives every check a hint that does not just give the answer away", () => {
        for (const c of study.checks) {
          expect(c.hint.length).toBeGreaterThan(20);
          expect(c.label.length).toBeGreaterThan(5);
        }
      });
    });
  }
});
