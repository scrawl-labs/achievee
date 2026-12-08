import { describe, expect, it } from "vitest";
import { computeGrowth } from "../growth";
import { letterPrompt, monthEnded, monthWords, toPages } from "../letter";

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
    const p = toPages({ pages: ["  운동을 *11번*  했구나. ", 3, "", "^이름^ 안녕", "*혼자 별", "a", "b", "c", "d"] });
    expect(p).toEqual(["운동을 *11번* 했구나.", "이름 안녕", "혼자 별", "a", "b", "c"]);
    expect([...toPages({ pages: ["가".repeat(400)] })[0]]).toHaveLength(160);
  });

  it("counts the month's emotion words, most picked first", () => {
    const d = [{ date: "2026-11-02", ids: ["proud", "tired"] }, { date: "2026-11-05", ids: ["proud"] }, { date: "2026-10-30", ids: ["sad"] }];
    expect(monthWords(d, "2026-11")).toEqual([["proud", 2], ["tired", 1]]);
  });

  it("gives the model numbers and words, never anything else", () => {
    const g = computeGrowth({ todos: ["2026-10-01", "2026-11-01", "2026-11-02"], goals: [], workouts: [], diary: [{ date: "2026-11-02", ids: ["proud"] }], savings: [] }, "2026-11");
    const p = letterPrompt(g, "ko", { month: "2026년 11월", money: (n) => `₩${n}`, words: [["뿌듯하다", 1]] });
    expect(p).toContain("Reply language: Korean");
    expect(p).toContain("to-dos finished 2 (1)");
    expect(p).toContain("뿌듯하다 ×1");
  });
});
