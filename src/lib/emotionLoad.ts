import { addDays } from "./dates";
import { MAX_FACT_DAYS } from "./emotionWhy";

/** "My emotions" loads what happened on the days it shows in pieces, so any number of days can be shown. */

export const EVENT_DAYS = 62; // the events API answers for at most this many days at once

const chunks = (xs: string[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, (i + 1) * n));

/**
 * The date lists to ask /api/emotions/days for, each at most MAX_FACT_DAYS long.
 * Without `paging` every date goes in. With it, the first `first` days of every feeling make the first lists, and each
 * "more" on a feeling adds a list of its own, so the lists already loaded never change when more days are shown.
 */
export function factPages(groups: readonly { family: string; dates: readonly string[] }[], paging: { first: number; step: number; extra: Readonly<Record<string, number>> } | null): string[][] {
  if (!paging) return chunks(groups.flatMap((g) => g.dates).sort(), MAX_FACT_DAYS);
  const { first, step, extra } = paging;
  const out = chunks(groups.flatMap((g) => g.dates.slice(0, first)).sort(), MAX_FACT_DAYS);
  for (const g of groups) {
    const upTo = Math.min(g.dates.length, first + (extra[g.family] ?? 0));
    for (let i = first; i < upTo; i += step) out.push(g.dates.slice(i, Math.min(i + step, upTo)).slice().sort());
  }
  return out.filter((xs) => xs.length > 0);
}

/**
 * Fixed EVENT_DAYS windows counted back from tomorrow, [from, to), that cover the given dates (and always the latest one),
 * newest first. Fixed, so a window's answer can be reused whichever days ask for it.
 */
export function eventWindows(dates: readonly string[], today: string): { from: string; to: string }[] {
  const end = addDays(today, 1), endMs = Date.parse(`${end}T00:00:00Z`);
  const idx = new Set<number>([0]);
  for (const d of dates) {
    const back = Math.round((endMs - Date.parse(`${d}T00:00:00Z`)) / 864e5); // 1 for today
    if (back >= 1) idx.add(Math.floor((back - 1) / EVENT_DAYS));
  }
  return [...idx].sort((a, b) => a - b).map((i) => ({ from: addDays(end, -EVENT_DAYS * (i + 1)), to: addDays(end, -EVENT_DAYS * i) }));
}
