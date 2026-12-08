import { describe, expect, it } from "vitest";
import { computeGrowth, type GrowthInput } from "../growth";

const empty: GrowthInput = { todos: [], goals: [], workouts: [], diary: [], savings: [] };

describe("monthly growth", () => {
  it("lays out six months ending at the chosen one, oldest first", () => {
    const g = computeGrowth(empty, "2026-02");
    expect(g.months.map((m) => m.ym)).toEqual(["2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02"]);
    expect(g.since).toBeNull();
    expect(g.grew).toEqual([]);
  });

  it("counts each month and the totals up to the end of the chosen month only", () => {
    const g = computeGrowth({
      ...empty,
      todos: ["2026-11-03", "2026-11-04", "2026-12-01", "2026-12-02", "2026-12-31", "2027-01-01"],
      workouts: [{ date: "2026-12-05", minutes: 30 }, { date: "2026-12-06", minutes: 45 }, { date: "2026-10-01", minutes: 20 }],
      savings: [{ date: "2026-12-10", amount: 100000 }, { date: "2026-12-11", amount: -5 }],
    }, "2026-12");
    const dec = g.months[5];
    expect(dec).toMatchObject({ ym: "2026-12", todos: 3, workouts: 2, minutes: 75, saved: 100000 });
    expect(g.total).toMatchObject({ todos: 5, workouts: 3, minutes: 95, saved: 100000 });
    expect(g.since).toBe("2026-10-01");
  });

  it("counts diary days, and each emotion word in the month it was first used", () => {
    const g = computeGrowth({ ...empty, diary: [
      { date: "2026-12-02", ids: ["proud", "letdown"] },
      { date: "2026-11-20", ids: ["proud"] },
      { date: "2026-12-03", ids: [] },
    ] }, "2026-12");
    expect(g.months[4]).toMatchObject({ diary: 1, words: 1 });
    expect(g.months[5]).toMatchObject({ diary: 2, words: 1 });
    expect(g.total).toMatchObject({ diary: 3, words: 2 });
  });

  it("names only what grew, the biggest change first, never what shrank", () => {
    const g = computeGrowth({
      ...empty,
      todos: [...Array(10).fill("2026-11-01"), ...Array(12).fill("2026-12-01")], // +2 (20%)
      workouts: [{ date: "2026-11-02", minutes: 30 }, { date: "2026-12-02", minutes: 30 }, { date: "2026-12-03", minutes: 30 }], // +1 (100%)
      diary: [{ date: "2026-11-01", ids: [] }, { date: "2026-11-02", ids: [] }], // fewer this month
    }, "2026-12");
    expect(g.grew).toEqual([{ metric: "workouts", diff: 1 }, { metric: "todos", diff: 2 }]);
  });

  it("marks the biggest round number first reached this month", () => {
    const g = computeGrowth({
      ...empty,
      todos: [...Array(45).fill("2026-11-01"), ...Array(60).fill("2026-12-01")], // 45 → 105: passes 50 and 100
      diary: Array.from({ length: 7 }, (_, i) => ({ date: `2026-11-0${i + 1}`, ids: [] })), // 7 reached last month
    }, "2026-12");
    expect(g.milestones).toEqual([{ metric: "todos", at: 100 }]);
  });
});
