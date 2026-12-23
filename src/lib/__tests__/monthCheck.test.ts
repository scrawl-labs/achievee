import { describe, expect, it } from "vitest";
import { fixedLines, memoKey, missingFixed, recurringVariable, type CheckRow } from "@/lib/monthCheck";

// four pay periods starting on the 25th; the last one is being checked
const R = [
  { from: "2026-08-25", to: "2026-09-25" }, { from: "2026-09-25", to: "2026-10-25" },
  { from: "2026-10-25", to: "2026-11-25" }, { from: "2026-11-25", to: "2026-12-25" },
];
let id = 0;
const row = (date: string, memo: string, amount: number, category = "culture"): CheckRow => ({ id: ++id, date, category, memo, amount });

describe("memoKey", () => {
  it("ignores case, spaces and punctuation, so 'Netflix ' and 'netflix!' are the same run", () => {
    expect(memoKey(" Netflix ")).toBe(memoKey("netflix!"));
    expect(memoKey("유튜브 프리미엄")).toBe("유튜브프리미엄");
    expect(memoKey(" - ")).toBe("");
  });
});

describe("recurringVariable", () => {
  it("finds a variable cost that comes every period on about the same day for about the same amount", () => {
    const rows = [row("2026-09-14", "넷플릭스", 17000), row("2026-10-14", "넷플릭스", 17000), row("2026-11-14", "넷플릭스", 17000), row("2026-12-14", "넷플릭스", 17000)];
    const [r, ...rest] = recurringVariable(rows, R);
    expect(rest).toEqual([]);
    expect(r).toMatchObject({ key: "넷플릭스", memo: "넷플릭스", category: "culture", amount: 17000, day: 14, periods: 4 });
    expect(r.ids).toEqual(rows.map((x) => x.id));
  });

  it("lists only the rows not yet filed as fixed (this month's slipped into culture)", () => {
    const rows = [row("2026-09-14", "Netflix", 17000, "fixed"), row("2026-10-14", "Netflix", 17000, "fixed"), row("2026-12-15", "netflix", 17000)];
    const [r] = recurringVariable(rows, R);
    expect(r.ids).toEqual([rows[2].id]);
  });

  it("skips habits (three coffees a period), drifting amounts, wandering days, rare costs, and keys the user called variable", () => {
    const coffee = R.flatMap((p) => [1, 3, 5].map((d) => row(`${p.from.slice(0, 8)}${String(25 + (d % 3)).padStart(2, "0")}`, "아메리카노", 4500, "cafe")));
    const drift = [row("2026-09-03", "장보기", 40000), row("2026-10-03", "장보기", 90000), row("2026-11-03", "장보기", 41000)];
    const wander = [row("2026-08-26", "택시", 15000), row("2026-10-10", "택시", 15000), row("2026-11-24", "택시", 15000)];
    const twice = [row("2026-10-03", "헬스", 66000), row("2026-11-03", "헬스", 66000)];
    const said = [row("2026-09-05", "보험", 30000), row("2026-10-05", "보험", 30000), row("2026-11-05", "보험", 30000)];
    expect(recurringVariable([...coffee, ...drift, ...wander, ...twice, ...said], R, new Set(["보험"]))).toEqual([]);
  });
});

describe("missingFixed", () => {
  const bills = [row("2026-08-26", "통신비", 55000, "fixed"), row("2026-09-26", "통신비", 55000, "fixed"), row("2026-10-26", "통신비", 55000, "fixed")];

  it("names a fixed cost that came every period and has not come this one, once its day has passed", () => {
    expect(missingFixed(bills, R, "2026-12-20")).toEqual([{ key: "통신비", memo: "통신비", amount: 55000, day: 26, date: "2026-11-26" }]);
  });

  it("waits for the usual day, and drops a bill that already came, was waved off, or stopped last period", () => {
    const early = [row("2026-09-19", "관리비", 120000, "fixed"), row("2026-10-20", "관리비", 120000, "fixed"), row("2026-11-19", "관리비", 120000, "fixed")];
    expect(missingFixed(early, R, "2026-12-10")).toEqual([]); // usually the 25th day of its period (the 20th): not yet
    expect(missingFixed([...bills, row("2026-11-27", "통신비", 56000, "fixed")], R, "2026-12-20")).toEqual([]);
    expect(missingFixed(bills, R, "2026-12-20", new Set(["통신비"]))).toEqual([]);
    expect(missingFixed([bills[0], bills[1]], R, "2026-12-20")).toEqual([]); // nothing last period: it stopped
  });
});

describe("fixedLines", () => {
  it("sums this period's fixed costs by memo, biggest first, beside last period's", () => {
    const rows = [
      row("2026-11-27", "월세", 450000, "fixed"), row("2026-12-01", "실손보험", 98000, "fixed"), row("2026-12-02", "유튜브", 14900, "fixed"),
      row("2026-10-27", "월세", 450000, "fixed"), row("2026-11-01", "실손보험", 90000, "fixed"), row("2026-12-03", "점심", 9000, "food"),
    ];
    expect(fixedLines(rows, R[3], R[2])).toEqual([
      { key: "월세", memo: "월세", amount: 450000, prev: 450000 },
      { key: "실손보험", memo: "실손보험", amount: 98000, prev: 90000 },
      { key: "유튜브", memo: "유튜브", amount: 14900, prev: null },
    ]);
  });
});
