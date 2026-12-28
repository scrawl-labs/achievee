import { describe, expect, it } from "vitest";
import { dateIn, groupWeekly, parseWeekly, templateOf, weekFill, type WeeklyRow } from "@/lib/weekly";
import { isPlan } from "@/lib/weekPlan";

const row = (id: number, title: string, dow: number, s = 420, e = 480): WeeklyRow => ({ id, title, dow, startMin: s, endMin: e });

describe("parseWeekly", () => {
  it("takes a title, a weekday and a time", () => {
    expect(parseWeekly({ title: " 운동 ", dow: 1, startMin: 420, endMin: 480 })).toEqual({ ok: true, value: { title: "운동", dow: 1, startMin: 420, endMin: 480 } });
  });
  it("rejects anything off", () => {
    for (const b of [null, { title: "", dow: 1, startMin: 0, endMin: 60 }, { title: "x", dow: 7, startMin: 0, endMin: 60 }, { title: "x", dow: 1, startMin: 60, endMin: 60 }, { title: "x", dow: 1, startMin: -1, endMin: 60 }, { title: "x", dow: 1.5, startMin: 0, endMin: 60 }])
      expect(parseWeekly(b).ok).toBe(false);
  });
});

describe("templates and the week", () => {
  const rows = [row(1, "운동", 1), row(2, "운동", 5), row(3, "운동", 3), row(4, "주간 회고", 0, 1200, 1260)];
  it("finds the template a block came from by title, weekday and start", () => {
    expect(templateOf(rows, { title: "운동 ", date: "2027-01-06", startMin: 420, endMin: 480 })?.id).toBe(3); // Wednesday
    expect(templateOf(rows, { title: "운동", date: "2027-01-06", startMin: 480, endMin: 540 })).toBeNull();
  });
  it("places a weekday in a Monday-first week", () => {
    expect(dateIn({ dow: 1 }, "2027-01-04")).toBe("2027-01-04");
    expect(dateIn({ dow: 0 }, "2027-01-04")).toBe("2027-01-10");
  });
  it("groups the same thing at the same time, Monday first", () => {
    const g = groupWeekly(rows);
    expect(g.map((x) => [x.title, x.dows])).toEqual([["운동", [1, 3, 5]], ["주간 회고", [0]]]);
  });
  it("adds what is missing, leaves what is there, and holds back what clashes", () => {
    const ev = (id: string, date: string, s: number, e: number, title = "x", own = true) => ({ id, date, startMin: s, endMin: e, title, allDay: false, source: own ? "native" as const : "google" as const, kind: "plan" as const });
    const events = [ev("n1", "2027-01-04", 420, 480, "운동"), ev("g1", "2027-01-08", 450, 540, "회의", false)];
    const f = weekFill(rows, events, "2027-01-04", isPlan);
    expect(f.there).toBe(1);
    expect(f.add.map((x) => [x.title, x.date])).toEqual([["운동", "2027-01-06"], ["주간 회고", "2027-01-10"]]);
    expect(f.clash.map((x) => x.date)).toEqual(["2027-01-08"]);
  });
});
