import { describe, expect, it } from "vitest";
import { freeMinutes, isPlan, nextBlock, plannedMinutes, PLAN_FROM, PLAN_TO, nextFreeSlot, paceFactor, withRoom, slotChoices } from "@/lib/weekPlan";
import { slotOfLength } from "@/lib/slotSelect";

const ev = (startMin: number, endMin: number, more: object = {}) => ({ allDay: false, startMin, endMin, title: "x", ...more });

describe("freeMinutes", () => {
  it("is the whole window on an empty day", () => {
    expect(freeMinutes([])).toBe(PLAN_TO - PLAN_FROM);
  });
  it("counts overlaps once and clips to the window", () => {
    expect(freeMinutes([ev(8 * 60, 10 * 60), ev(9 * 60 + 30, 11 * 60), ev(21 * 60, 23 * 60)])).toBe(10 * 60 - 0);
  });
  it("ignores all-day events", () => {
    expect(freeMinutes([{ allDay: true, startMin: 0, endMin: 1440 }])).toBe(13 * 60);
  });
});

describe("planned time", () => {
  const evs = [
    ev(600, 720, { source: "native", kind: "plan", title: "Portfolio " }),
    ev(800, 860, { source: "native", kind: "plan", title: "운동" }),
    ev(900, 960, { source: "native", kind: "appointment", title: "portfolio" }),
    ev(1000, 1060, { title: "portfolio" }), // Google
  ];
  it("sums own plan blocks only", () => {
    expect(isPlan(evs[0])).toBe(true);
    expect(isPlan(evs[2])).toBe(false);
    expect(plannedMinutes(evs)).toBe(180);
  });
  it("matches a goal by its text, ignoring case and spaces", () => {
    expect(plannedMinutes(evs, "portfolio")).toBe(120);
  });
});

describe("nextBlock", () => {
  it("cuts a long goal into sittings of at most two hours", () => {
    expect(nextBlock(360, 0)).toBe(120);
    expect(nextBlock(360, 300)).toBe(60);
    expect(nextBlock(90, 0)).toBe(90);
    expect(nextBlock(360, 350)).toBe(30);
  });
  it("falls back to an hour with no estimate or nothing left", () => {
    expect(nextBlock(0, 0)).toBe(60);
    expect(nextBlock(120, 120)).toBe(60);
  });
});

describe("slotOfLength", () => {
  it("starts in the cell under the pointer and keeps the length", () => {
    expect(slotOfLength(60 * 10.5, 60, 120)).toEqual({ start: 630, end: 750 });
  });
  it("stays inside the day", () => {
    expect(slotOfLength(60 * 23.5, 60, 120)).toEqual({ start: 1320, end: 1440 });
  });
});

describe("nextFreeSlot", () => {
  const ev = (date: string, s: number, e: number) => ({ date, allDay: false, startMin: s, endMin: e });
  it("takes the first gap that fits, from now rounded up to the quarter hour", () => {
    expect(nextFreeSlot([], 60, "2026-12-28", 14 * 60 + 5)).toEqual({ date: "2026-12-28", startMin: 14 * 60 + 15, endMin: 15 * 60 + 15 });
    expect(nextFreeSlot([ev("2026-12-28", 840, 900), ev("2026-12-28", 930, 1080)], 60, "2026-12-28", 840)).toEqual({ date: "2026-12-28", startMin: 1080, endMin: 1140 });
    expect(nextFreeSlot([ev("2026-12-28", 840, 900)], 30, "2026-12-28", 800)).toEqual({ date: "2026-12-28", startMin: 810, endMin: 840 });
  });
  it("goes on to later days from 9:00 when today is full, and ignores all-day events", () => {
    expect(nextFreeSlot([ev("2026-12-29", 540, 600), { date: "2026-12-29", allDay: true, startMin: 0, endMin: 1440 }], 60, "2026-12-28", 21 * 60 + 30))
      .toEqual({ date: "2026-12-29", startMin: 600, endMin: 660 });
  });
  it("gives up after the days it was given", () => {
    const full = Array.from({ length: 3 }, (_, i) => ev(`2026-12-${28 + i}`, 540, 1320));
    expect(nextFreeSlot(full, 60, "2026-12-28", 0, 3)).toBeNull();
  });
});

describe("paceFactor and withRoom", () => {
  it("says nothing before there are enough told blocks", () => {
    expect(paceFactor(null)).toBeNull();
    expect(paceFactor({ n: 2, planned: 120, actual: 240 })).toBeNull();
  });
  it("is 1 when things take about as long as planned, else the ratio up to 2", () => {
    expect(paceFactor({ n: 5, planned: 600, actual: 630 })).toBe(1);
    expect(paceFactor({ n: 5, planned: 600, actual: 780 })).toBe(1.3);
    expect(paceFactor({ n: 5, planned: 60, actual: 400 })).toBe(2);
  });
  it("adds the room, rounded up to the quarter hour", () => {
    expect(withRoom(60, 1.3)).toBe(90);
    expect(withRoom(120, 1.3)).toBe(165);
    expect(withRoom(60, 1)).toBe(60);
    expect(withRoom(60, null)).toBe(60);
  });
});

describe("slotChoices", () => {
  const ev = (date: string, startMin: number, endMin: number) => ({ date, startMin, endMin, allDay: false });
  it("offers one time a day, earliest first, within the week", () => {
    const s = slotChoices([ev("2027-01-05", 540, 780)], 60, "2027-01-05", 0, "2027-01-10");
    expect(s).toEqual([
      { date: "2027-01-05", startMin: 780, endMin: 840 },
      { date: "2027-01-06", startMin: 540, endMin: 600 },
      { date: "2027-01-07", startMin: 540, endMin: 600 },
    ]);
  });
  it("fills the same days when the week runs out", () => {
    const s = slotChoices([], 60, "2027-01-10", 1140, "2027-01-10");
    expect(s.map((x) => x.startMin)).toEqual([1140, 1200, 1260]);
  });
  it("offers nothing after the week", () => {
    expect(slotChoices([], 60, "2027-01-11", 0, "2027-01-10")).toEqual([]);
  });
});
