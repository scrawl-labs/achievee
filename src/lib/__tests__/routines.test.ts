import { describe, expect, it } from "vitest";
import { daysLeft, daysOn, dowsText, fillWindow, isOn, isOver, parseRoutine, timed } from "@/lib/routines";

const gym = { dows: [2, 3, 5, 6], from: "2027-01-04", until: "" }; // Tue Wed Fri Sat
const words = { every: "매일", weekdays: "평일", weekend: "주말" };
const short = (d: number) => "일월화수목금토"[d];

describe("parseRoutine", () => {
  it("takes a timed routine and sorts its weekdays", () => {
    expect(parseRoutine({ title: " 영어 ", dows: [5, 1, 3, 1], startMin: 420, endMin: 480, from: "2027-01-04" }))
      .toEqual({ ok: true, value: { title: "영어", dows: [1, 3, 5], startMin: 420, endMin: 480, from: "2027-01-04", until: "" } });
  });
  it("no time is -1, and an end date is kept", () => {
    const r = parseRoutine({ title: "헬스", dows: [2], from: "2027-01-04", until: "2027-02-01" });
    expect(r).toMatchObject({ ok: true, value: { startMin: -1, endMin: -1, until: "2027-02-01" } });
  });
  it("refuses what cannot be put in", () => {
    expect(parseRoutine({ title: "", dows: [1], from: "2027-01-04" }).ok).toBe(false);
    expect(parseRoutine({ title: "x", dows: [], from: "2027-01-04" }).ok).toBe(false);
    expect(parseRoutine({ title: "x", dows: [7], from: "2027-01-04" }).ok).toBe(false);
    expect(parseRoutine({ title: "x", dows: [1], startMin: 480, endMin: 420, from: "2027-01-04" }).ok).toBe(false);
    expect(parseRoutine({ title: "x", dows: [1], from: "2027-01-04", until: "2027-01-01" }).ok).toBe(false);
  });
});

describe("days a routine is on", () => {
  it("its weekdays inside its stretch", () => {
    expect(daysOn(gym, "2027-01-01", "2027-01-10")).toEqual(["2027-01-05", "2027-01-06", "2027-01-08", "2027-01-09"]);
    expect(daysOn({ ...gym, until: "2027-01-06" }, "2027-01-01", "2027-01-10")).toEqual(["2027-01-05", "2027-01-06"]);
    expect(isOn(gym, "2027-01-05")).toBe(true);
    expect(isOn(gym, "2027-01-04")).toBe(false);
  });
  it("is put in from yesterday at the earliest, never before it was made or changed, and at most 62 days ahead", () => {
    expect(fillWindow("2026-12-28", "2027-01-03", "2027-01-02", "2026-12-01")).toEqual(["2027-01-01", "2027-01-03"]);
    expect(fillWindow("2026-12-28", "2027-01-10", "2027-01-02", "2027-01-05")).toEqual(["2027-01-05", "2027-01-10"]);
    expect(fillWindow("2027-01-01", "2027-12-31", "2027-01-02", "2027-01-02")).toEqual(["2027-01-02", "2027-03-05"]);
    expect(fillWindow("2026-12-01", "2026-12-31", "2027-01-02", "2027-01-02")).toBeNull();
  });
});

describe("how it reads", () => {
  it("names the weekdays Monday first, or a word for a whole group", () => {
    expect(dowsText([1, 3, 5], short, words)).toBe("월·수·금");
    expect(dowsText([0, 6, 2], short, words)).toBe("화·토·일");
    expect(dowsText([0, 1, 2, 3, 4, 5, 6], short, words)).toBe("매일");
    expect(dowsText([1, 2, 3, 4, 5], short, words)).toBe("평일");
    expect(dowsText([6, 0], short, words)).toBe("주말");
  });
  it("days left count today; over once its last day has gone", () => {
    expect(daysLeft({ until: "2027-01-04" }, "2027-01-02")).toBe(3);
    expect(daysLeft({ until: "2027-01-02" }, "2027-01-02")).toBe(1);
    expect(daysLeft({ until: "" }, "2027-01-02")).toBeNull();
    expect(isOver({ until: "2027-01-01" }, "2027-01-02")).toBe(true);
    expect(isOver({ until: "" }, "2027-01-02")).toBe(false);
    expect(timed({ startMin: -1 })).toBe(false);
  });
});
