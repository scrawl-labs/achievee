import { describe, expect, it } from "vitest";
import { freeMinutes, isPlan, nextBlock, plannedMinutes, PLAN_FROM, PLAN_TO } from "@/lib/weekPlan";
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
