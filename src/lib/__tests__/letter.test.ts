import { describe, expect, it } from "vitest";
import { computeGrowth } from "../growth";
import { emotionFacts, letterPrompt, monthEnded, toPages } from "../letter";

describe("Mallow's monthly letter", () => {
  it("is only for months that have ended, allowing for zones ahead of UTC", () => {
    const at = (iso: string) => Date.parse(iso);
    expect(monthEnded("2026-11", at("2026-12-08T00:00:00Z"))).toBe(true);
    expect(monthEnded("2026-12", at("2026-12-08T00:00:00Z"))).toBe(false);
    expect(monthEnded("2026-11", at("2026-11-30T11:00:00Z"))).toBe(true); // already December in UTC+14
    expect(monthEnded("2026-11", at("2026-11-30T09:00:00Z"))).toBe(false);
  });

  it("keeps text pages only, trimmed, at most six, and drops unpaired emphasis", () => {
    expect(toPages(null)).toEqual([]);
    expect(toPages({ pages: "x" })).toEqual([]);
    const p = toPages({ pages: ["  운동을 *11번*  했구나. ", 3, "", "^이름^ 안녕", "*혼자 별", "a", "b", "c", "d", "e"] });
    expect(p).toEqual(["운동을 *11번* 했구나.", "이름 안녕", "혼자 별", "a", "b", "c", "d"]);
    expect([...toPages({ pages: ["가".repeat(400)] })[0]]).toHaveLength(160);
  });

  it("describes the month's feelings in the reply language: words, heavy ones, first-time words, flow", () => {
    const d = [
      { date: "2026-10-30", ids: ["proud"] },
      { date: "2026-11-02", ids: ["proud", "letdown"] }, { date: "2026-11-05", ids: ["proud"] }, { date: "2026-11-25", ids: ["relieved"] },
      { date: "2026-12-01", ids: ["glad"] },
    ];
    const f = emotionFacts(d, { workouts: new Set(), todos: new Set() }, "2026-11", "ko").join("\n");
    expect(f).toContain("Days with feeling words: 3");
    expect(f).toContain("뿌듯하다 ×2");
    expect(f).toContain("Heavy words this month: 서운하다 ×1");
    expect(f).toContain("Words used for the first time ever: 서운하다, 후련하다");
    expect(f).toContain("early (1st–10th)");
    expect(f).not.toContain("기쁘다"); // December is not part of November's letter
    expect(emotionFacts([], { workouts: new Set(), todos: new Set() }, "2026-11", "en")).toEqual(["No feeling words were picked this month."]);
  });

  it("gives the model numbers and words, never anything else", () => {
    const g = computeGrowth({ todos: ["2026-10-01", "2026-11-01", "2026-11-02"], goals: [], workouts: [], diary: [{ date: "2026-11-02", ids: ["proud"] }], savings: [] }, "2026-11");
    const p = letterPrompt(g, "ko", { month: "2026년 11월", money: (n) => `₩${n}`, feelings: ["Words picked (times): 뿌듯하다 ×1"] });
    expect(p).toContain("Reply language: Korean");
    expect(p).toContain("to-dos finished 2 (1)");
    expect(p).toContain("Feelings (the main subject):\nWords picked (times): 뿌듯하다 ×1");
  });
});
