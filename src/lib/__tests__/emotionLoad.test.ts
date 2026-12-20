import { describe, expect, it } from "vitest";
import { eventWindows, factPages } from "@/lib/emotionLoad";
import { addDays } from "@/lib/dates";

const back = (n: number) => addDays("2026-12-20", -n);

describe("emotionLoad", () => {
  it("puts every date in lists of at most 31 when not paging", () => {
    const g = [{ family: "joy", dates: Array.from({ length: 40 }, (_, i) => back(i)) }];
    const pages = factPages(g, null);
    expect(pages.map((p) => p.length)).toEqual([31, 9]);
    expect(pages.flat().sort()).toEqual(g[0].dates.slice().sort());
  });
  it("keeps loaded lists unchanged when a feeling shows more days", () => {
    const joy = { family: "joy", dates: Array.from({ length: 30 }, (_, i) => back(i * 2)) };
    const sad = { family: "sad", dates: [back(1), back(3)] };
    const paging = { first: 3, step: 10, extra: {} as Record<string, number> };
    const before = factPages([joy, sad], paging);
    expect(before).toEqual([[back(3), back(4), back(2), back(1), back(0)].sort()]);
    const after = factPages([joy, sad], { ...paging, extra: { joy: 20 } });
    expect(after.slice(0, 1)).toEqual(before);
    expect(after.slice(1)).toEqual([joy.dates.slice(3, 13).sort(), joy.dates.slice(13, 23).sort()]);
  });
  it("covers dates with fixed 62-day windows counted back from tomorrow", () => {
    expect(eventWindows([], "2026-12-20")).toEqual([{ from: addDays("2026-12-21", -62), to: "2026-12-21" }]);
    const w = eventWindows([back(0), back(61), back(62), back(200)], "2026-12-20");
    expect(w.map((x) => x.to)).toEqual(["2026-12-21", addDays("2026-12-21", -62), addDays("2026-12-21", -186)]);
    for (const d of [back(0), back(61), back(62), back(200)]) expect(w.some((x) => d >= x.from && d < x.to)).toBe(true);
  });
});
