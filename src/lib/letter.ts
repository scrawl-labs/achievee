import type { Growth } from "./growth";
import type { Locale } from "./i18n";

/**
 * Mallow's monthly letter: after a month ends, Mallow reads what it added up to and says it back in a few short
 * speech bubbles, on the 3D stage. Claude writes it from numbers and the month's emotion words only (never diary
 * text); it is written once per month and kept. Pure: no React, no I/O.
 */

export const LETTER_PAGES_MAX = 6;
const PAGE_MAX = 160;

export const LETTER_SCHEMA = {
  type: "object",
  properties: { pages: { type: "array", items: { type: "string" } } },
  required: ["pages"],
  additionalProperties: false,
} as const;

export const LETTER_SYSTEM = `You are Mallow, a small, gentle creature who lives in a personal diary and tracker app. A month has just ended, and you are reading the writer a short letter about it, one speech bubble at a time.

The app's belief: small things done day by day add up, and seeing how much you have grown matters more than any single day. The writer tends to rush and to worry about doing too little; the letter should help them feel the steady growth, not push them.

Write 4 to 6 pages. Each page is one or two short sentences (at most 70 characters in Korean, Japanese or Chinese; at most 140 in English or Spanish).
- Start by noticing something specific that grew or added up this month, with its number. Then one or two more things, compared with earlier months or the total so far. If a milestone was reached, celebrate it.
- If something went down, do not call it a failure or a drop; skip it, or say gently that resting is part of it too.
- Mention the month's feelings using one or two of the listed feeling words, accepting them as they are, including hard ones. If none are listed, skip feelings.
- End with a warm wish for the next month that asks nothing of them (no tasks, no targets, no advice).
- Use only the facts given. Never invent events, reasons or numbers.
- In each page, wrap the one or two most important words or numbers in *asterisks* (e.g. *11번*). No other markup, no emoji, no greetings with a name, no sign-off with your name.

Voice by reply language: ko — friendly 반말 like a close friend ("~했구나", "~했어"); ja — casual タメ口; en, es, zh — warm, casual, short.`;

const LANG_NAME: Record<Locale, string> = { ko: "Korean", en: "English", ja: "Japanese", es: "Spanish", zh: "Traditional Chinese" };

type Facts = { month: string; money: (n: number) => string; words: [word: string, count: number][] };

/** The month in plain lines for the model: this month and last, six months, totals, milestones and feeling words. */
export function letterPrompt(g: Growth, locale: Locale, f: Facts): string {
  const cur = g.months[g.months.length - 1], prev = g.months[g.months.length - 2];
  const series = (k: "todos" | "workouts" | "diary" | "words") => g.months.map((m) => m[k]).join(", ");
  const lines = [
    `Reply language: ${LANG_NAME[locale]}`,
    `Month: ${f.month}`,
    `This month (last month in brackets): to-dos finished ${cur.todos} (${prev.todos}); workouts ${cur.workouts} sessions, ${cur.minutes} minutes (${prev.workouts}); diary days ${cur.diary} (${prev.diary}); new feeling words learned ${cur.words} (${prev.words}); goals reached ${cur.goals} (${prev.goals}); money set aside ${f.money(cur.saved)} (${f.money(prev.saved)})`,
    `Six months, oldest to this one: to-dos ${series("todos")}; workouts ${series("workouts")}; diary days ${series("diary")}; new feeling words ${series("words")}`,
    `Total so far: to-dos ${g.total.todos}; workouts ${g.total.workouts} (${g.total.minutes} minutes); diary days ${g.total.diary}; feeling words known ${g.total.words}; goals ${g.total.goals}; set aside ${f.money(g.total.saved)}`,
    `Recording since: ${g.since ?? "this month"}`,
    `Milestones first reached this month: ${g.milestones.length ? g.milestones.map((m) => `${m.at} ${m.metric}`).join(", ") : "none"}`,
    `Feeling words picked this month (times): ${f.words.length ? f.words.map(([w, n]) => `${w} ×${n}`).join(", ") : "none"}`,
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

/** The month's emotion words with how often each was picked, most first (ties keep first use). */
export function monthWords(diary: { date: string; ids: string[] }[], ym: string): [id: string, count: number][] {
  const c = new Map<string, number>();
  for (const d of diary) if (d.date.startsWith(ym)) for (const id of d.ids) c.set(id, (c.get(id) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1]);
}
