import { WORD_IDS, type EmoLang } from "./emotions";

/** Text written for one drawing; a language left out is simply not shown in that language. */
export type ArtText = Partial<Record<EmoLang, string>>;

/**
 * One hand-drawn emotion word in the dictionary (two a week).
 * - `id`: a word id from emotions.ts
 * - `date`: the day it appears (YYYY-MM-DD); entries can be added ahead and show up on their own
 * - `src`: the drawing under /public, black lines on a transparent background (dark mode turns the lines light)
 */
export type EmotionArt = {
  id: string;
  date: string;
  src: string;
  /** a short handwritten title under the drawing */
  caption?: ArtText;
  /** the question that invites a diary line */
  question?: ArtText;
  /** one gentle line under the question */
  comfort?: ArtText;
  /** how this word differs from close ones */
  near?: { id: string; text: ArtText }[];
};

/** The drawings, in any order. Add new ones here with their image in /public/emotion-art. */
export const EMOTION_ART: EmotionArt[] = [];

/** Drawings whose day has come, for words that exist, the newest first. */
export function publishedArt(today: string, list: readonly EmotionArt[] = EMOTION_ART): EmotionArt[] {
  return list.filter((a) => a.date <= today && WORD_IDS.has(a.id)).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}
