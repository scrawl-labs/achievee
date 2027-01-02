import { describe, expect, it } from "vitest";
import { groupWeekly, type WeeklyRow } from "@/lib/weekly";

const row = (id: number, title: string, dow: number, s = 420, e = 480): WeeklyRow => ({ id, title, dow, startMin: s, endMin: e });

describe("old every-week templates, grouped to become routines", () => {
  const rows = [row(1, "운동", 1), row(2, "운동", 5), row(3, "운동", 3), row(4, "주간 회고", 0, 1200, 1260)];
  it("groups the same thing at the same time, Monday first", () => {
    const g = groupWeekly(rows);
    expect(g.map((x) => [x.title, x.dows])).toEqual([["운동", [1, 3, 5]], ["주간 회고", [0]]]);
  });
});
