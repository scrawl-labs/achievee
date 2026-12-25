import { describe, expect, it } from "vitest";
import { knownIds, wordById } from "@/lib/emotions";

describe("knownIds", () => {
  it("keeps vocabulary words in order and drops anything else", () => {
    expect(wordById("comfy")).toBeTruthy();
    // "calm" is a family id, not a word; the rest are not ids at all
    expect(knownIds(["comfy", "calm", "nope", "", "comfy"])).toEqual(["comfy", "comfy"]);
  });
  it("returns an empty list when nothing is known", () => {
    expect(knownIds(["calm", "joy"])).toEqual([]);
  });
});
