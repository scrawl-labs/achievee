import { describe, expect, it } from "vitest";
import { addYm, calmLoss, etaTooFar, goalPace, goalTotals, monthsUntil, nextGoal, parseGoal, roughly, timelineAt, timelineSpan, NO_SUMS, type GoalInput } from "@/lib/moneyGoals";

const goal = (o: Partial<GoalInput> = {}): GoalInput => ({ name: "전세 자금", tier: "mid", target: 50_000_000, due: "2028-12", baseSaving: 0, baseInvest: 0, investValue: null, ...o });

describe("parseGoal", () => {
  it("takes a full goal and trims the name", () => {
    expect(parseGoal({ name: "  오사카 여행 ", tier: "short", target: 1_200_000, due: "2027-05", baseSaving: 840_000 }))
      .toEqual({ name: "오사카 여행", tier: "short", target: 1_200_000, due: "2027-05", baseSaving: 840_000, baseInvest: 0, investValue: null });
  });
  it("allows no amount and no date (retirement)", () => {
    expect(parseGoal({ name: "노후", tier: "long" })).toMatchObject({ target: 0, due: "" });
  });
  it.each([
    ["no name", { name: " ", tier: "short" }], ["unknown tier", { name: "x", tier: "soon" }], ["bad month", { name: "x", tier: "short", due: "2027-13" }],
    ["negative target", { name: "x", tier: "short", target: -1 }], ["fractional", { name: "x", tier: "short", baseSaving: 1.5 }],
    ["too big", { name: "x", tier: "long", target: 3_000_000_000 }], ["bad value", { name: "x", tier: "long", investValue: "a lot" }],
  ])("rejects %s", (_n, b) => expect(parseGoal(b as Record<string, unknown>)).toBeNull());
});

describe("goalTotals", () => {
  it("adds what was there to what went in, and counts investments at the value typed in", () => {
    const t = goalTotals(goal({ baseSaving: 10_000_000, baseInvest: 5_000_000, investValue: 6_600_000 }), { saving: 2_000_000, invest: 2_000_000, recent: 0, current: 0 });
    expect(t).toEqual({ deposit: 12_000_000, principal: 7_000_000, value: 6_600_000, total: 18_600_000, gain: -400_000, share: 0.372, reached: false });
  });
  it("counts investments at what was put in until a value is typed, and caps the share", () => {
    const t = goalTotals(goal({ target: 1_000_000, baseInvest: 1_500_000 }), NO_SUMS);
    expect(t).toMatchObject({ value: 1_500_000, gain: 0, share: 1, reached: true });
    expect(goalTotals(goal({ target: 0 }), NO_SUMS)).toMatchObject({ share: null, reached: false });
  });
});

describe("months", () => {
  it("counts months between two YYYY-MM and steps them", () => {
    expect(monthsUntil("2026-12", "2027-05")).toBe(5);
    expect(monthsUntil("2026-12", "2026-12")).toBe(0);
    expect(addYm("2026-12", 1)).toBe("2027-01");
    expect(addYm("2026-12", 28)).toBe("2029-04");
  });
});

describe("goalPace", () => {
  const sums = (recent: number, current = 0) => ({ saving: 0, invest: 0, recent, current });
  it("says how much a month reaches it in time, and when it lands at the last three periods' pace", () => {
    const g = goal({ baseSaving: 18_600_000 });
    const p = goalPace(g, goalTotals(g, NO_SUMS), sums(3_300_000), "2026-12");
    expect(p).toEqual({ kind: "plan", left: 31_400_000, months: 24, need: 1_308_334, monthly: 1_100_000, eta: "2029-05", onTime: false });
  });
  it("is on time when the pace beats the need, and has no pace without history", () => {
    const g = goal({ target: 1_200_000, due: "2027-05", baseSaving: 840_000 });
    expect(goalPace(g, goalTotals(g, NO_SUMS), sums(600_000), "2026-12")).toMatchObject({ need: 72_000, onTime: true });
    expect(goalPace(g, goalTotals(g, NO_SUMS), sums(0), "2026-12")).toMatchObject({ need: 72_000, eta: null, onTime: null });
    expect(goalPace(g, goalTotals(g, NO_SUMS), sums(0, 90_000), "2026-12")).toMatchObject({ monthly: 90_000, onTime: true });
  });
  it("knows reached, open-ended and late goals", () => {
    const done = goal({ target: 3_000_000, baseSaving: 3_000_000 });
    expect(goalPace(done, goalTotals(done, NO_SUMS), NO_SUMS, "2026-12")).toEqual({ kind: "reached" });
    const open = goal({ target: 0, due: "" });
    expect(goalPace(open, goalTotals(open, NO_SUMS), sums(900_000), "2026-12")).toEqual({ kind: "open", monthly: 300_000 });
    const late = goal({ due: "2026-10" });
    expect(goalPace(late, goalTotals(late, NO_SUMS), NO_SUMS, "2026-12")).toEqual({ kind: "late" });
  });
});

describe("calmLoss", () => {
  it("speaks calmly only about a loss on money meant to stay a while", () => {
    const loss = { saving: 0, invest: 0, recent: 0, current: 0 };
    const mid = goal({ baseInvest: 7_000_000, investValue: 6_600_000 });
    expect(calmLoss(mid, goalTotals(mid, loss))).toBe(true);
    const short = goal({ tier: "short", baseInvest: 7_000_000, investValue: 6_600_000 });
    expect(calmLoss(short, goalTotals(short, loss))).toBe(false);
    const up = goal({ baseInvest: 7_000_000, investValue: 7_100_000 });
    expect(calmLoss(up, goalTotals(up, loss))).toBe(false);
  });
});

describe("nextGoal", () => {
  const row = (id: number, o: Partial<GoalInput> & { done?: boolean; reached?: boolean } = {}) => ({ ...goal(o), id, done: o.done ?? false, reached: o.reached ?? false });
  it("carries a finished goal on to the next open one in the same or a later stretch, soonest date first", () => {
    const from = row(1, { tier: "short", reached: true });
    const goals = [from, row(2, { tier: "long", due: "2035-01" }), row(3, { tier: "mid", due: "2029-06" }), row(4, { tier: "mid", due: "2028-12" }), row(5, { tier: "mid", done: true }), row(6, { tier: "short", reached: true })];
    expect(nextGoal(goals, from)?.id).toBe(4);
    expect(nextGoal([from, row(7, { tier: "short", due: "" })], from)?.id).toBe(7);
    expect(nextGoal([row(8, { tier: "long", reached: true }), row(9, { tier: "short" })], row(8, { tier: "long" }))).toBeNull();
  });
});

describe("timeline", () => {
  it("runs from this month to the end of the latest due year, at least three years out and at most fifteen", () => {
    expect(timelineSpan("2026-12", [])).toMatchObject({ months: 37, last: 2029 });
    expect(timelineSpan("2026-12", ["2028-12", "2035-06", ""])).toMatchObject({ last: 2035 });
    expect(timelineSpan("2026-12", ["2060-01"]).last).toBe(2040);
    expect(timelineSpan("2026-12", []).ticks).toEqual([{ year: 2027, at: 1 / 37 }, { year: 2028, at: 13 / 37 }, { year: 2029, at: 25 / 37 }]);
  });
  it("places the end of a month on it", () => {
    const span = timelineSpan("2026-12", []);
    expect(timelineAt(span, "2026-12")).toBeCloseTo(1 / 37);
    expect(timelineAt(span, "2029-12")).toBe(1);
    expect(timelineAt(span, "2040-01")).toBe(1);
    expect(timelineAt(span, "2020-01")).toBe(0);
  });
});

describe("sentences", () => {
  it("rounds amounts to three significant digits, up when it is a need", () => {
    expect(roughly(1_308_334, true)).toBe(1_310_000);
    expect(roughly(193_333)).toBe(193_000);
    expect(roughly(72_000, true)).toBe(72_000);
    expect(roughly(850)).toBe(850);
  });
  it("calls a landing month far off past five years after the date", () => {
    expect(etaTooFar("2029-05", "2028-12")).toBe(false);
    expect(etaTooFar("2048-11", "2029-06")).toBe(true);
  });
});
