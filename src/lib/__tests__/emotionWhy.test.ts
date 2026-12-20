import { describe, expect, it } from "vitest";
import { commonOf, familyAdj, bloomOf, diaryText, familyDays, groupByMain, mainFamily, isHeavy, pairsOf, whyOf, type EmotionDayFacts, type WhyInput } from "@/lib/emotionWhy";

const d = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;
// tired → weary family, glad → joy family
const days = [
  { date: d(1), ids: ["tired"] }, { date: d(2), ids: ["glad"] }, { date: d(3), ids: ["tired", "anxious"] },
  { date: d(4), ids: ["glad", "proud"] }, { date: d(5), ids: ["tired"] }, { date: d(6), ids: ["glad", "proud"] },
  { date: d(7), ids: ["tired", "anxious"] }, { date: d(8), ids: ["glad"] },
];
const none: WhyInput = { exercise: new Set(), unneeded: new Set(), busy: null, busyFrom: "" };

describe("emotionWhy", () => {
  it("counts families by days and tells heavy from light", () => {
    expect(familyDays(days).slice(0, 2)).toEqual([{ family: "joy", dates: [d(2), d(4), d(6), d(8)] }, { family: "weary", dates: [d(1), d(3), d(5), d(7)] }]);
    expect(isHeavy("weary")).toBe(true);
    expect(isHeavy("joy")).toBe(false);
  });
  it("puts each day under its main feeling once", () => {
    expect(mainFamily(["anxious", "tired"])).toBe("anx");
    expect(mainFamily(["tired", "anxious", "glad", "exhausted-x"])).toBe("weary");
    expect(mainFamily([])).toBeNull();
    const g = groupByMain(days);
    expect(g.map((x) => x.family)).toEqual(["joy", "weary"]);
    expect(g[1].dates).toEqual([d(7), d(5), d(3), d(1)]);
  });
  it("shares a month's six petals out by its feelings", () => {
    const of = (xs: string[][]) => xs.map((ids, i) => ({ date: d(i + 1), ids }));
    expect(bloomOf(of([["glad"], ["glad"], ["glad"], ["tired"], ["tired"], ["anxious"]]))).toEqual({ n: 6, top: "joy", petals: ["joy", "joy", "joy", "weary", "weary", "anx"] });
    expect(bloomOf(of([["glad"], ["glad"], ["glad"], ["glad"], ["tired"]]))!.petals).toEqual(["joy", "joy", "joy", "joy", "joy", "weary"]);
    expect(bloomOf(of([["glad"]]))!.petals).toHaveLength(6);
    expect(bloomOf([])).toBeNull();
  });
  it("finds pairs picked together on two or more days", () => {
    expect(pairsOf(days)).toEqual([{ a: "anxious", b: "tired", days: 2 }, { a: "glad", b: "proud", days: 2 }]);
  });
  it("compares events per day only when the gap is clear", () => {
    const busy = new Map([d(1), d(3), d(5), d(7)].map((x) => [x, 4] as const));
    const w = whyOf(days, "weary", { ...none, busy, busyFrom: d(1) });
    expect(w[0]).toMatchObject({ kind: "busy", family: "weary", more: true, withAvg: 4, otherAvg: 0 });
    const flat = new Map(days.map((x) => [x.date, 2] as const));
    expect(whyOf(days, "weary", { ...none, busy: flat, busyFrom: d(1) })).toEqual([]);
  });
  it("compares the feeling's share on workout days and other days", () => {
    const w = whyOf(days, "weary", { ...none, exercise: new Set([d(2), d(4), d(6)]) });
    expect(w).toEqual([expect.objectContaining({ kind: "exercise", more: false, withK: 0, withN: 3, otherK: 4, otherN: 5 })]);
    // too few days on one side: nothing is said
    expect(whyOf(days, "weary", { ...none, exercise: new Set([d(2)]) })).toEqual([]);
  });
  it("sums up what a feeling's days had in common", () => {
    const dates = [d(1), d(3), d(5), d(7)];
    const events = new Map<string, string[]>(dates.map((x) => [x, ["주간 회의", "보고서", "1:1"]]));
    const facts: EmotionDayFacts[] = dates.map((x, i) => ({ date: x, body: "", workouts: [], expenses: i < 2 ? [{ memo: "택시", category: "transport", amount: 1, need: true }] : [] }));
    const c = commonOf(dates, { ...none, busyFrom: d(1) }, facts, events, (e) => e.memo);
    expect(c).toEqual([
      { kind: "busy3", k: 4, n: 4 }, { kind: "noExercise", k: 4, n: 4 }, { kind: "event", label: "1:1", k: 4, n: 4 },
    ]);
    expect(commonOf([d(1)], none, [], null, (e) => e.memo)).toEqual([]);
  });
  it("tidies the diary text and words a family for a sentence", () => {
    expect(diaryText("\n  첫 줄이에요\r\n\n\n\n둘째 줄  ")).toBe("첫 줄이에요\n둘째 줄");
    expect(diaryText("<aside>\n💡\n\n떠오르는 장면이 있을 때 <b>짧게</b> 적어요\n</aside>\n3 < 5")).toBe("떠오르는 장면이 있을 때 짧게 적어요\n3 < 5");
    expect(diaryText("가".repeat(3000))).toHaveLength(2000);
    expect(familyAdj("weary", "ko")).toBe("지친");
    expect(familyAdj("weary", "en")).toBe("worn out");
    expect(familyAdj("joy", "es")).toBe(familyAdj("joy", "es").toLowerCase());
  });
});
