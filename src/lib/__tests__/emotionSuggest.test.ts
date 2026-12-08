import { describe, expect, it } from "vitest";
import { SUGGEST_SCHEMA, SUGGEST_SYSTEM, suggestPrompt, toSuggestion } from "../emotionSuggest";
import { WORDS } from "../emotions";

describe("emotion suggestions", () => {
  it("lists every dictionary word for the model, and only those ids in the schema", () => {
    for (const w of WORDS) expect(SUGGEST_SYSTEM).toContain(`${w.id}: ${w.ko[0]}`);
    expect(SUGGEST_SCHEMA.properties.words.items.properties.id.enum).toEqual(WORDS.map((w) => w.id));
  });

  it("puts the language, picked words and diary in the user turn", () => {
    expect(suggestPrompt("오늘은 좋았다", "ko", [])).toBe("Reply language: Korean\nAlready picked: none\nDiary:\n오늘은 좋았다");
    expect(suggestPrompt("x", "en", ["proud", "glad"])).toContain("Already picked: proud, glad");
  });

  it("keeps known, new, unique ids, at most three", () => {
    const r = toSuggestion({ line: "  수고했어  ", words: [
      { id: "letdown", why: "팀장님" }, { id: "nope", why: "" }, { id: "letdown", why: "again" },
      { id: "proud", why: "already" }, { id: "grateful", why: "커피" }, { id: "refreshed", why: "산책" }, { id: "glad", why: "x" },
    ] }, ["proud"]);
    expect(r.line).toBe("수고했어");
    expect(r.words.map((w) => w.id)).toEqual(["letdown", "grateful", "refreshed"]);
  });

  it("clips long text and survives junk", () => {
    expect(toSuggestion(null)).toEqual({ line: "", words: [] });
    expect(toSuggestion({ line: 3, words: "x" })).toEqual({ line: "", words: [] });
    const r = toSuggestion({ line: "가".repeat(300), words: [{ id: "glad", why: "나".repeat(100) }] });
    expect([...r.line]).toHaveLength(120);
    expect([...r.words[0].why]).toHaveLength(60);
  });
});
