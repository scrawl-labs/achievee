import { WORD_IDS, type EmoLang } from "./emotions";

/** Text written for one drawing; a language left out is simply not shown in that language. */
export type ArtText = Partial<Record<EmoLang, string>>;

/**
 * One hand-drawn emotion word in the dictionary (two a week).
 * - `id`: a word id from emotions.ts
 * - `date`: the day it appears (YYYY-MM-DD); entries can be added ahead and show up on their own
 * - `src`: the drawing under /public, coloured, on a transparent background (dark mode puts it on a white sheet)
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
export const EMOTION_ART: EmotionArt[] = [
  {
    id: "light",
    date: "2026-12-31",
    src: "/emotion-art/light.png",
    caption: { ko: "내려놓으니 가볍다", en: "Lighter for setting it down", ja: "下ろしたら軽くなった", es: "Más ligero al soltarlo", zh: "放下了，就輕了" },
    question: {
      ko: "올해 내려놓고 가고 싶은 건 뭐예요?",
      en: "What would you like to set down before the new year?",
      ja: "今年のうちに下ろしていきたいものは何ですか？",
      es: "¿Qué te gustaría soltar antes del año nuevo?",
      zh: "今年想放下、不再帶走的是什麼？",
    },
    comfort: { ko: "다 들고 가지 않아도 괜찮아요.", en: "You don't have to carry all of it.", ja: "全部持っていかなくて大丈夫。", es: "No tienes que cargarlo todo.", zh: "不必全部帶著走。" },
    near: [{
      id: "relieved",
      text: {
        ko: "답답하던 일이 풀려서 속이 시원한 마음이에요. 홀가분하다는 짊어지던 걸 내려놓아서 가벼운 마음이고요.",
        en: "A knot comes undone. Light is putting down something you were carrying.",
        ja: "詰まっていたことがほどけた気持ち。身軽だは、背負っていたものを下ろして軽くなった気持ちです。",
        es: "Algo que pesaba se resuelve. Ligero es cuando sueltas lo que cargabas.",
        zh: "卡住的事解開了。輕鬆則是把背著的東西放下了。",
      },
    }],
  },
];

/** Drawings whose day has come, for words that exist, the newest first. */
export function publishedArt(today: string, list: readonly EmotionArt[] = EMOTION_ART): EmotionArt[] {
  return list.filter((a) => a.date <= today && WORD_IDS.has(a.id)).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}
