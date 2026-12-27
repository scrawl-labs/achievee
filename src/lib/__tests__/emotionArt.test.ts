import { describe, expect, it } from "vitest";
import { publishedArt, type EmotionArt } from "@/lib/emotionArt";

const art = (id: string, date: string): EmotionArt => ({ id, date, src: `/emotion-art/${id}.png` });

describe("publishedArt", () => {
  const list = [art("excited", "2026-12-21"), art("listless", "2026-12-24"), art("tired", "2026-12-28"), art("nope", "2026-12-01")];
  it("shows only drawings whose day has come, newest first", () => {
    expect(publishedArt("2026-12-24", list).map((a) => a.id)).toEqual(["listless", "excited"]);
  });
  it("skips ids that are not words", () => {
    expect(publishedArt("2027-01-01", list).map((a) => a.id)).toEqual(["tired", "listless", "excited"]);
  });
  it("is empty before the first drawing", () => {
    expect(publishedArt("2026-12-20", list)).toEqual([]);
  });
});
