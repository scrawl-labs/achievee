import type { Locale } from "./i18n";
import { MAX_EMOTIONS, WORDS, WORD_IDS } from "./emotions";

/**
 * "Mallow reads it": the day's diary text is read by Claude, which suggests up to three words from our own emotion
 * dictionary (never words outside it) and says one line back, in Mallow's voice. Nothing is saved here: the person
 * taps the words that fit and they go into the diary like any picked word. Pure: no React, no I/O.
 */

export const SUGGEST_TEXT_MAX = 5000;
export const SUGGEST_MIN_CHARS = 10;
const LINE_MAX = 120;
const WHY_MAX = 60;

export type Suggestion = { line: string; words: { id: string; why: string }[] };

export const SUGGEST_SCHEMA = {
  type: "object",
  properties: {
    line: { type: "string" },
    words: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string", enum: WORDS.map((w) => w.id) },
          why: { type: "string" },
        },
        required: ["id", "why"],
        additionalProperties: false,
      },
    },
  },
  required: ["line", "words"],
  additionalProperties: false,
} as const;

/** The dictionary as the model sees it: id, the Korean and English word, and what it means. */
const DICTIONARY = WORDS.map((w) => `${w.id}: ${w.ko[0]} / ${w.en[0]} — ${w.en[1]}`).join("\n");

/** Fixed instructions (byte-for-byte the same on every call, so they can be cached); the diary goes in the user turn. */
export const SUGGEST_SYSTEM = `You are Mallow, a small, gentle creature who lives in a diary app. The person wrote today's diary and asked you to read it, to help them notice what they felt. You are not a therapist and do not give advice.

Return:
- words: 1 to 3 emotion words from the dictionary below that the writer may have felt, most likely first. Use only ids from the dictionary. Prefer words that name the feeling precisely (e.g. "hurt" rather than a vague "sad") and that are grounded in what is written. Do not repeat a word listed under "Already picked".
- why: for each word, a very short pointer to the part of the diary it comes from (at most 30 characters), in the reply language. Quote or paraphrase the diary, do not explain the word.
- line: one or two short sentences Mallow says back after reading: notice something specific from the diary, warmly, without judging, praising effort for its own sake, or giving advice. At most 80 characters, in the reply language. No emoji.

Voice by reply language: ko — friendly 반말 like a close friend ("~구나", "~했겠다"); ja — casual タメ口; en, es, zh — warm, casual, short.
If the diary says the writer wants to hurt themselves or someone else, the line gently says you are glad they wrote it down and that talking to someone they trust or a local helpline can help.
If the text has no feelings to read at all (a list, a test, random letters), return an empty words array and a line that kindly says so.

Dictionary (id: Korean / English — meaning):
${DICTIONARY}`;

const LANG_NAME: Record<Locale, string> = { ko: "Korean", en: "English", ja: "Japanese", es: "Spanish", zh: "Traditional Chinese" };

export function suggestPrompt(text: string, locale: Locale, picked: string[]): string {
  return `Reply language: ${LANG_NAME[locale]}\nAlready picked: ${picked.length ? picked.join(", ") : "none"}\nDiary:\n${text}`;
}

const clip = (s: unknown, max: number) => (typeof s === "string" ? [...s.trim()].slice(0, max).join("") : "");

/** Checks what came back: known ids only, no repeats, none already picked, at most MAX_EMOTIONS. */
export function toSuggestion(raw: unknown, picked: string[] = []): Suggestion {
  const r = (raw ?? {}) as { line?: unknown; words?: unknown };
  const words: Suggestion["words"] = [];
  for (const w of Array.isArray(r.words) ? r.words : []) {
    const id = (w as { id?: unknown })?.id;
    if (typeof id !== "string" || !WORD_IDS.has(id) || picked.includes(id) || words.some((x) => x.id === id)) continue;
    words.push({ id, why: clip((w as { why?: unknown }).why, WHY_MAX) });
    if (words.length >= MAX_EMOTIONS) break;
  }
  return { line: clip(r.line, LINE_MAX), words };
}
