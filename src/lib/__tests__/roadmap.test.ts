import { describe, expect, it } from "vitest";
import { chainOf, makesLoop, nodeOf, onChain, pack, parseRoad, spanShowing, windowOf, yearT, type Node } from "@/lib/roadmap";

const base = { title: "영어로 회의", area: "work", start: "2027-07-01", end: "2027-11-30", prec: "month" };

describe("parseRoad", () => {
  it("takes a stretch, trims the title and drops repeated or self links", () => {
    expect(parseRoad({ ...base, title: "  영어로 회의  ", after: [3, 3, -2, 7] }, 7)).toEqual({ ...base, after: [3, -2] });
  });
  it("takes a moment (no end)", () => expect(parseRoad({ ...base, end: "" })?.end).toBe(""));
  it("refuses an end before the start, a bad area, a bad date or a 0 link", () => {
    expect(parseRoad({ ...base, end: "2027-06-01" })).toBeNull();
    expect(parseRoad({ ...base, area: "fun" })).toBeNull();
    expect(parseRoad({ ...base, start: "2027-13-01" })).toBeNull();
    expect(parseRoad({ ...base, after: [0] })).toBeNull();
    expect(parseRoad({ ...base, title: " " })).toBeNull();
    expect(parseRoad({ ...base, prec: "week" })).toBeNull();
  });
});

describe("yearT", () => {
  it("puts a date on a continuous year axis", () => {
    expect(yearT("2027-01-01")).toBe(2027);
    expect(yearT("2027-07-02")).toBeCloseTo(2027.4986, 3);
    expect(yearT("2028-12-31")).toBeCloseTo(2028 + 365 / 366, 6);
  });
});

describe("windowOf", () => {
  it("ten and five years start this January, with half-year ticks only on five", () => {
    const w10 = windowOf("10y", "2027-03-05"), w5 = windowOf("5y", "2027-03-05");
    expect([w10.from, w10.to, w10.ticks.length]).toEqual([2027, 2037, 10]);
    expect([w5.from, w5.to, w5.ticks.filter((t) => t.kind === "half").length]).toEqual([2027, 2032, 5]);
  });
  it("the year has twelve months", () => {
    const w = windowOf("year", "2027-03-05");
    expect([w.from, w.to, w.ticks.length]).toEqual([2027, 2028, 12]);
  });
  it("the quarter has its months, the Mondays between, and this week's band", () => {
    const w = windowOf("quarter", "2027-11-17");
    expect(w.from).toBe(yearT("2027-10-01"));
    expect(w.to).toBe(2028);
    expect(w.ticks.filter((t) => t.kind === "month").map((t) => t.m)).toEqual([10, 11, 12]);
    expect(w.ticks.filter((t) => t.kind === "week").length).toBeGreaterThan(8);
    expect(w.week).toEqual([yearT("2027-11-15"), yearT("2027-11-22")]);
  });
});

const n = (id: number, start: number, end: number | null, after: number[] = [], area: Node["area"] = "work"): Node =>
  ({ id, area, title: `g${id}`, start, end, after, share: null, done: false });

describe("nodeOf", () => {
  it("a stretch ends the day after its last day; a moment has no end", () => {
    const r = { id: 1, ...base, area: "work" as const, prec: "month" as const, after: [], done: true };
    expect(nodeOf(r).end).toBe(yearT("2027-12-01"));
    expect(nodeOf({ ...r, end: "" }).end).toBeNull();
    expect(nodeOf(r).share).toBe(1);
  });
});

describe("pack", () => {
  const x = (t: number) => (t - 2027) * 100;
  it("puts goals that overlap (bar or label) on separate rows, and reuses a row once it is free", () => {
    const nodes = [n(1, 2027, 2028), n(2, 2027.5, 2029), n(3, 2028.3, 2029), n(4, 2027, null, [], "me")];
    const { row, rows } = pack(nodes, x, () => 40);
    expect([row.get(1), row.get(2), row.get(3)]).toEqual([0, 1, 0]);
    expect(rows.get("work")).toBe(2);
    expect(rows.get("health")).toBe(1);
  });
  it("a long label keeps the row taken past its bar", () => {
    const { row } = pack([n(1, 2027, 2027.2), n(2, 2027.4, 2028)], x, () => 60);
    expect(row.get(2)).toBe(1);
  });
});

describe("chains", () => {
  const nodes = [n(1, 2027, 2028), n(2, 2028, 2029, [1]), n(3, 2029, 2030, [2]), n(4, 2029, 2030, [1]), n(5, 2027, 2028)];
  it("finds what leads to a goal and what it leads to", () => {
    const c = chainOf(nodes, 2);
    expect([...c.up]).toEqual([1]);
    expect([...c.down]).toEqual([3]);
    expect(onChain(c, 2, 1, 2)).toBe(true);
    expect(onChain(c, 2, 2, 3)).toBe(true);
    expect(onChain(c, 2, 1, 4)).toBe(false);
  });
  it("spots a link that would close a loop", () => {
    expect(makesLoop(nodes, 1, 3)).toBe(true);
    expect(makesLoop(nodes, 3, 1)).toBe(false);
    expect(makesLoop(nodes, 2, 2)).toBe(true);
  });
  it("doesn't hang on a loop already stored", () => {
    const c = chainOf([n(1, 0, 1, [2]), n(2, 0, 1, [1])], 1);
    expect([...c.up]).toEqual([2]);
  });
});

import { edgeDate, inputVal } from "@/lib/roadmap";
describe("form dates", () => {
  it("shows a stored date at the precision it was written", () => {
    expect(inputVal("year", "2030-07-01")).toBe("2030");
    expect(inputVal("month", "2030-06-15")).toBe("2030-06");
    expect(inputVal("day", "2030-06-14")).toBe("2030-06-14");
  });
  it("a stretch covers whole years or months; a moment sits mid-way", () => {
    expect([edgeDate("year", "2030", "start"), edgeDate("year", "2030", "end"), edgeDate("year", "2030", "moment")]).toEqual(["2030-01-01", "2030-12-31", "2030-07-01"]);
    expect([edgeDate("month", "2028-02", "start"), edgeDate("month", "2028-02", "end"), edgeDate("month", "2028-02", "moment")]).toEqual(["2028-02-01", "2028-02-29", "2028-02-15"]);
    expect(edgeDate("day", "2028-02-03", "end")).toBe("2028-02-03");
  });
});

import { visible } from "@/lib/roadmap";
describe("visible", () => {
  const nodes = [n(1, 2027.0, 2027.2), n(2, 2027.4, null, [1]), n(3, 2027.5, 2028, [2]), n(4, 2028.1, 2030, [3]), { ...n(-5, 2027, 2027.3), area: "money" as const }];
  it("ten years leaves out this year's short goals and joins the arrows across them", () => {
    const v = visible(nodes, windowOf("10y", "2027-03-01"), "2027-03-01");
    expect(v.shown.map((x) => x.id)).toEqual([3, 4, -5]);
    expect(v.links).toEqual([[3, 4]]);
  });
  it("five years keeps goals of three months or more", () => {
    const v = visible(nodes, windowOf("5y", "2027-03-01"), "2027-03-01");
    expect(v.shown.map((x) => x.id)).toEqual([3, 4, -5]);
    const w = visible([n(1, 2027.0, 2027.3), n(2, 2027.5, 2028, [1])], windowOf("5y", "2027-03-01"), "2027-03-01");
    expect(w.links).toEqual([[1, 2]]);
  });
  it("the year shows everything inside it, and bridges over what's outside", () => {
    const v = visible([n(1, 2027.1, null), n(2, 2028.5, null, [1]), n(3, 2027.9, null, [2])], windowOf("year", "2027-03-01"), "2027-03-01");
    expect(v.shown.map((x) => x.id)).toEqual([1, 3]);
    expect(v.links).toEqual([[1, 3]]);
  });
});

describe("spanShowing", () => {
  // a goal for June to December 2027, seen in January 2027
  const nodes = [n(1, yearT("2027-06-01"), yearT("2027-12-31"), [], "me"), n(2, 2031, 2033)];
  it("stays when the view already shows the goal", () => expect(spanShowing(nodes, 1, "year", "2027-01-02")).toBe("year"));
  it("widens the quarter to the year for a goal later this year", () => expect(spanShowing(nodes, 1, "quarter", "2027-01-02")).toBe("year"));
  it("widens to five years for a goal a few years off", () => expect(spanShowing(nodes, 2, "quarter", "2027-01-02")).toBe("5y"));
});
