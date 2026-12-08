import type { Growth } from "./growth";
import type { Locale } from "./i18n";
import { contexts, monthSummary, type EmoDay } from "./emotionContext";
import { FAMILIES, VALENCE, emoLang, wordById, wordText } from "./emotions";

/**
 * Mallow's monthly letter: after a month ends, Mallow reads what it added up to and says it back in a few short
 * speech bubbles, on the 3D stage. Claude writes it from numbers and the month's emotion words only (never diary
 * text); it is written once per month and kept. Pure: no React, no I/O.
 */

export const LETTER_PAGES_MAX = 7;
const PAGE_MAX = 160;

export const LETTER_SCHEMA = {
  type: "object",
  properties: { pages: { type: "array", items: { type: "string" } } },
  required: ["pages"],
  additionalProperties: false,
} as const;

export const LETTER_SYSTEM = `You are Mallow, a small, gentle creature who lives in a personal diary app. A month has just ended, and you are reading the writer a short letter about it, one speech bubble at a time.

The letter is mostly about their feelings. The app exists to help them notice what they feel: you read the emotion words they picked each day and tell them what you noticed, like a friend who was paying attention. The writer tends to rush and to worry about doing too little; the letter should help them see themselves kindly, not push them.

Write 5 to 7 pages. Each page is one or two short sentences (at most 70 characters in Korean, Japanese or Chinese; at most 140 in English or Spanish). Feelings lead (about half the pages), then what they did (one or two pages), in this order, skipping what the facts do not support:
1. The month's emotional weather: the feelings that came up most, and roughly how much was pleasant, heavy or in between. Describe; do not judge.
2. How it moved through the month (early, middle, late), if it changed, or which weekday felt lighter or heavier. If a hard feeling showed up, name it and accept it as it is ("that was real too"); never try to fix it.
3. A feeling word they used for the first time, if any: finding the right word is how noticing grows.
4. What they did, one or two pages: the thing that grew most since last month with its number, and a milestone or how far the total has come over the months. Small steps adding up is the point.
5. What tended to come with which feelings, only from the "Went together" facts. Say they went together, never that one caused the other.
6. A warm wish for the next month that asks nothing of them (no tasks, no targets, no advice).

If there were few feeling words (under 3 days), say gently there were not many this month, talk about what is there, and do not ask them to write more.
Use only the facts given. Never invent events, reasons or numbers, and do not guess what happened in their life.
In each page, wrap the one or two most important words or numbers in *asterisks* (e.g. *뿌듯함*). No other markup, no emoji, no greeting with a name, no sign-off with your name.

Voice by reply language: ko — friendly 반말 like a close friend ("~했구나", "~였어"); ja — casual タメ口; en, es, zh — warm, casual, short.`;

const LANG_NAME: Record<Locale, string> = { ko: "Korean", en: "English", ja: "Japanese", es: "Spanish", zh: "Traditional Chinese" };

type Facts = { month: string; money: (n: number) => string; feelings: string[] };

/** The month in plain lines for the model: this month and last, six months, totals, milestones and feeling words. */
export function letterPrompt(g: Growth, locale: Locale, f: Facts): string {
  const cur = g.months[g.months.length - 1], prev = g.months[g.months.length - 2];
  const series = (k: "todos" | "workouts" | "diary" | "words") => g.months.map((m) => m[k]).join(", ");
  const lines = [
    `Reply language: ${LANG_NAME[locale]}`,
    `Month: ${f.month}`,
    "",
    "What they did (one or two pages):",
    `This month (last month in brackets): to-dos finished ${cur.todos} (${prev.todos}); workouts ${cur.workouts} sessions, ${cur.minutes} minutes (${prev.workouts}); diary days ${cur.diary} (${prev.diary}); new feeling words learned ${cur.words} (${prev.words}); goals reached ${cur.goals} (${prev.goals}); money set aside ${f.money(cur.saved)} (${f.money(prev.saved)})`,
    `Six months, oldest to this one: to-dos ${series("todos")}; workouts ${series("workouts")}; diary days ${series("diary")}; new feeling words ${series("words")}`,
    `Total so far: to-dos ${g.total.todos}; workouts ${g.total.workouts} (${g.total.minutes} minutes); diary days ${g.total.diary}; feeling words known ${g.total.words}; goals ${g.total.goals}; set aside ${f.money(g.total.saved)}`,
    `Recording since: ${g.since ?? "this month"}`,
    `Milestones first reached this month: ${g.milestones.length ? g.milestones.map((m) => `${m.at} ${m.metric}`).join(", ") : "none"}`,
    "",
    "Feelings (the main subject):",
    ...f.feelings,
  ];
  return lines.join("\n");
}

/** Keeps the pages safe to show: text only, trimmed, at most LETTER_PAGES_MAX, *emphasis* only when it pairs up. */
export function toPages(raw: unknown): string[] {
  const pages = (raw as { pages?: unknown })?.pages;
  if (!Array.isArray(pages)) return [];
  return pages
    .filter((p): p is string => typeof p === "string")
    .map((p) => {
      let s = [...p.replace(/\^/g, "").replace(/\s+/g, " ").trim()].slice(0, PAGE_MAX).join("");
      if ((s.match(/\*/g)?.length ?? 0) % 2 === 1) s = s.replace(/\*/g, "");
      return s;
    })
    .filter(Boolean)
    .slice(0, LETTER_PAGES_MAX);
}

/** A letter is for a month that has ended (allowing for the earliest time zones, up to 14 hours ahead of UTC). */
export function monthEnded(ym: string, now: number): boolean {
  return ym < new Date(now + 14 * 3600e3).toISOString().slice(0, 7);
}

const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const PART = ["early (1st–10th)", "middle (11th–20th)", "late (21st–end)"];
const partOf = (date: string) => { const d = Number(date.slice(8, 10)); return d <= 10 ? 0 : d <= 20 ? 1 : 2; };
const pct = (n: number) => `${Math.round(n * 100)}%`;

/**
 * The month's feelings in plain lines for the model, with words and family names in the reply language:
 * what came up most and how pleasant it was (vs last month), how it moved through the month, the heavy words,
 * words used for the first time, and what tended to go with which feelings (all days so far, with exercise and finished to-dos).
 */
export function emotionFacts(diary: readonly EmoDay[], done: { workouts: ReadonlySet<string>; todos: ReadonlySet<string> }, ym: string, locale: Locale): string[] {
  const lang = emoLang(locale);
  const w = (id: string) => wordText(id, lang);
  const fam = (id: string) => FAMILIES.find((f) => f.id === id)?.[lang] ?? id;
  const all = diary.filter((d) => d.ids.length > 0 && d.date <= `${ym}-31`);
  const days = all.filter((d) => d.date.startsWith(ym));
  if (days.length === 0) return ["No feeling words were picked this month."];
  const m = monthSummary(all, ym), p = m.portrait;

  const counts = new Map<string, number>();
  for (const d of days) for (const id of d.ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const heavy = ranked.filter(([id]) => (VALENCE[id] ?? 0) < 0).slice(0, 3);

  const parts = [0, 1, 2].flatMap((i) => {
    const ds = days.filter((d) => partOf(d.date) === i);
    if (!ds.length) return [];
    const fc = new Map<string, number>();
    let v = 0, n = 0;
    for (const d of ds) for (const id of d.ids) { const f = wordById(id)?.family; if (f) fc.set(f, (fc.get(f) ?? 0) + 1); v += VALENCE[id] ?? 0; n++; }
    const top = [...fc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([f]) => fam(f));
    return [`${PART[i]}: ${top.join(", ")} (average pleasantness ${(v / Math.max(1, n)).toFixed(1)} on -2..+2)`];
  });

  const went = [
    ...contexts(all, done.workouts, 2).map((c) => `days with ${fam(c.family)}: exercised on ${pct(c.withRate)} of them vs ${pct(c.otherRate)} of other days`),
    ...contexts(all, done.todos, 2).map((c) => `days with ${fam(c.family)}: finished a to-do on ${pct(c.withRate)} of them vs ${pct(c.otherRate)} of other days`),
  ].slice(0, 3);

  return [
    `Days with feeling words: ${days.length}`,
    `Words picked (times): ${ranked.slice(0, 8).map(([id, n]) => `${w(id)} ×${n}`).join(", ")}`,
    `Most common family: ${p.topFamily ? fam(p.topFamily) : "not enough days to say"}`,
    `Share of picked words: pleasant ${p.pleasant}%, heavy ${p.unpleasant}%, in between ${p.between}%${m.prevPleasant !== null ? ` (last month pleasant ${m.prevPleasant}%)` : ""}`,
    `Through the month: ${parts.length ? parts.join("; ") : "not enough to say"}`,
    p.lightest !== null && p.heaviest !== null ? `Lighter weekday: ${WEEKDAY[p.lightest]}; heavier weekday: ${WEEKDAY[p.heaviest]}` : "Weekdays: no clear difference",
    `Heavy words this month: ${heavy.length ? heavy.map(([id, n]) => `${w(id)} ×${n}`).join(", ") : "none"}`,
    `Words used for the first time ever: ${m.newWords.length ? m.newWords.slice(0, 5).map(w).join(", ") : "none"}`,
    `Went together: ${went.length ? went.join("; ") : "nothing clear yet"}`,
  ];
}
