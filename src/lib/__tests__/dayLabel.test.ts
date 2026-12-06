import { describe, expect, it } from "vitest";
import { dayLabel } from "../dayLabel";

const fmt = { monthDay: (iso: string) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8))}일`, weekdayShort: (d: number) => "일월화수목금토"[d] };
const words = { today: "오늘", yesterday: "어제" };

describe("dayLabel", () => {
  it("names today and yesterday before the date", () => {
    expect(dayLabel("2026-12-06", "2026-12-06", fmt, words)).toBe("오늘 · 12월 6일 (일)");
    expect(dayLabel("2026-12-05", "2026-12-06", fmt, words)).toBe("어제 · 12월 5일 (토)");
  });
  it("gives older days just the date, across a month edge too", () => {
    expect(dayLabel("2026-12-04", "2026-12-06", fmt, words)).toBe("12월 4일 (금)");
    expect(dayLabel("2026-11-30", "2026-12-01", fmt, words)).toBe("어제 · 11월 30일 (월)");
  });
});
