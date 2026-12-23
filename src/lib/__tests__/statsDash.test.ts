import { describe, expect, it } from "vitest";
import { computeGrowth } from "@/lib/growth";
import { WORDS } from "@/lib/emotions";
import { buckets, daysCounted, familyShares, heatLevel, niceScale, rateLevel, topWords } from "@/lib/statsDash";

const g = computeGrowth({
  todos: ["2026-12-01", "2026-12-01", "2026-12-08", "2026-12-23", "2026-12-30", "2026-11-05"], goals: [], workouts: [], diary: [], savings: [],
}, "2026-12");

describe("buckets", () => {
  it("gives each day of the month up to the last day shown", () => {
    const b = buckets(g.daily, g.months, "todos", "day", "2026-12", "2026-12-23");
    expect(b).toHaveLength(23);
    expect(b[0]).toEqual({ key: "2026-12-01", value: 2 });
    expect(b[22]).toEqual({ key: "2026-12-23", value: 1 });
  });
  it("sums eight Monday weeks ending with the last day's week, and nothing after the last day", () => {
    const b = buckets(g.daily, g.months, "todos", "week", "2026-12", "2026-12-23");
    expect(b.map((x) => x.key)).toEqual(["2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"].slice(1));
    expect(b.map((x) => x.value)).toEqual([1, 0, 0, 0, 2, 1, 0, 1]);
  });
  it("takes the six months as they are", () => {
    const b = buckets(g.daily, g.months, "todos", "month", "2026-12", "2026-12-23");
    expect(b.map((x) => x.value)).toEqual([0, 0, 0, 0, 1, 5]);
  });
});

describe("niceScale", () => {
  it("ends the axis on a round number", () => {
    expect(niceScale(4)).toEqual({ top: 4, step: 1 });
    expect(niceScale(17)).toEqual({ top: 20, step: 5 });
    expect(niceScale(3_200_000, 4, false)).toEqual({ top: 4_000_000, step: 1_000_000 });
    expect(niceScale(0)).toEqual({ top: 4, step: 1 });
  });
});

describe("levels", () => {
  it("shades days by quarters of to-dos done and weekdays by rate", () => {
    expect([heatLevel(0, 3), heatLevel(0, 0), heatLevel(1, 4), heatLevel(2, 4), heatLevel(3, 4), heatLevel(4, 4)]).toEqual([0, 0, 1, 2, 3, 4]);
    expect([rateLevel(0.3), rateLevel(0.56), rateLevel(0.7), rateLevel(0.83)]).toEqual([1, 2, 3, 4]);
  });
});

describe("feelings", () => {
  const of = (family: string, i = 0) => WORDS.filter((w) => w.family === family)[i].id;
  const days = [
    { date: "2026-12-01", ids: [of("joy"), of("calm")] }, { date: "2026-12-02", ids: [of("joy", 1)] }, { date: "2026-12-03", ids: [] },
    { date: "2026-12-04", ids: [of("joy"), of("weary")] }, { date: "2026-11-30", ids: [of("anx")] },
  ];
  it("counts picks per family in the month, biggest first, the rest as other", () => {
    expect(familyShares(days, "2026-12", 2)).toEqual({ days: 3, picks: 5, families: [{ id: "joy", n: 3 }, { id: "calm", n: 1 }], other: 1 });
  });
  it("ranks the month's words", () => {
    expect(topWords(days, "2026-12", 2)).toEqual([{ id: of("joy"), n: 2 }, expect.objectContaining({ n: 1 })]);
  });
});

describe("buckets from the first record", () => {
  it("leaves out days, weeks and months before the user started", () => {
    expect(buckets(g.daily, g.months, "todos", "day", "2026-12", "2026-12-23", "2026-12-10")[0].key).toBe("2026-12-10");
    const w = buckets(g.daily, g.months, "todos", "week", "2026-12", "2026-12-23", "2026-12-10");
    expect(w[0].key).toBe("2026-12-07");
    expect(w).toHaveLength(3);
    expect(buckets(g.daily, g.months, "todos", "month", "2026-12", "2026-12-23", "2026-11-20").map((b) => b.key)).toEqual(["2026-11", "2026-12"]);
  });
  it("counts last month's days from the start", () => {
    expect(daysCounted("2026-11", 30, null)).toBe(30);
    expect(daysCounted("2026-11", 30, "2026-10-02")).toBe(30);
    expect(daysCounted("2026-11", 30, "2026-11-21")).toBe(10);
    expect(daysCounted("2026-11", 30, "2026-12-01")).toBe(0);
  });
});
