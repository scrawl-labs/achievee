import { familyById, VALENCE, wordById, type EmoLang } from "./emotions";

/** "Why might it have been?" — set a feeling's days next to the rest of your own records. Said as a tendency, never a cause. */

export const MAX_FACT_DAYS = 31;      // days one /api/emotions/days call answers for
export const MIN_SIDE = 3;            // each side of a comparison needs this many days
export const MIN_RATE_GAP = 0.2;      // "more often" needs at least 20 points between the two sides
export const MIN_BUSY_RATIO = 1.4;    // "more events" needs one side 1.4× the other …
export const MIN_BUSY_DIFF = 1;       // … and at least one event a day apart
const BODY_MAX = 2000;                // diary text sent per day, at most

export type EmoDay = { date: string; ids: string[] };
export type EmotionDayFacts = {
  date: string;
  body: string;                                                   // that day's diary, trimmed (and capped at BODY_MAX)
  workouts: { kind: string; minutes: number }[];
  expenses: { memo: string; category: string; amount: number; need: boolean }[];
};

/**
 * The diary as it is shown under a feeling: markup pasted in from other apps (`<aside>`, a lone 💡) dropped,
 * blank lines removed, cut at BODY_MAX characters.
 */
export function diaryText(body: string): string {
  const s = body.replace(/\r\n?/g, "\n").replace(/<\/?[a-z][a-z0-9-]*(\s[^<>]*)?\/?>/gi, "")
    .split("\n").map((l) => l.trim()).filter((l) => /[\p{L}\p{N}]/u.test(l)).join("\n");
  return s.length > BODY_MAX ? `${s.slice(0, BODY_MAX - 1).trimEnd()}…` : s;
}

const familiesOf = (d: EmoDay) => new Set(d.ids.map((id) => wordById(id)?.family).filter((f): f is string => !!f));

/** Families by the number of days they showed up on (not by word count), most first. */
export function familyDays(days: readonly EmoDay[]): { family: string; dates: string[] }[] {
  const m = new Map<string, string[]>();
  for (const d of days) for (const f of familiesOf(d)) (m.get(f) ?? m.set(f, []).get(f)!).push(d.date);
  return [...m.entries()].map(([family, dates]) => ({ family, dates })).sort((a, b) => b.dates.length - a.dates.length || a.family.localeCompare(b.family));
}

/** The day's main feeling: the family with the most words that day; a tie goes to the one picked first. */
export function mainFamily(ids: readonly string[]): string | null {
  const m = new Map<string, number>();
  for (const id of ids) { const f = wordById(id)?.family; if (f) m.set(f, (m.get(f) ?? 0) + 1); }
  let best: string | null = null, n = 0;
  for (const [f, k] of m) if (k > n) { best = f; n = k; }
  return best;
}

/** Days grouped under their main feeling, biggest group first; dates newest first. Each day is in exactly one group. */
export function groupByMain(days: readonly EmoDay[]): { family: string; dates: string[] }[] {
  const m = new Map<string, string[]>();
  for (const d of days) { const f = mainFamily(d.ids); if (f) (m.get(f) ?? m.set(f, []).get(f)!).push(d.date); }
  return [...m.entries()].map(([family, dates]) => ({ family, dates: dates.sort().reverse() }))
    .sort((a, b) => b.dates.length - a.dates.length || b.dates[0].localeCompare(a.dates[0]));
}

/**
 * A month as one flower: its six petals shared out between the main feelings of its days (largest remainder, the more
 * frequent feeling first on a tie), and the most frequent one for the centre. null for a month with no feelings.
 */
export function bloomOf(days: readonly EmoDay[]): { n: number; top: string; petals: string[] } | null {
  const fams = groupByMain(days), n = fams.reduce((a, g) => a + g.dates.length, 0);
  if (!n) return null;
  const share = fams.map((g) => (g.dates.length * 6) / n), base = share.map(Math.floor);
  const left = 6 - base.reduce((a, b) => a + b, 0);
  share.map((x, i) => ({ i, r: x - base[i] })).sort((a, b) => b.r - a.r || a.i - b.i).slice(0, left).forEach(({ i }) => base[i]++);
  return { n, top: fams[0].family, petals: fams.flatMap((g, i) => Array<string>(base[i]).fill(g.family)) };
}

/** A family is "heavy" when its words lean unpleasant on average. */
export function isHeavy(family: string): boolean {
  const vs = Object.entries(VALENCE).filter(([id]) => wordById(id)?.family === family).map(([, v]) => v);
  return vs.length > 0 && vs.reduce((a, b) => a + b, 0) / vs.length < 0;
}

/** Pairs of words picked on the same day, on at least two days. */
export function pairsOf(days: readonly EmoDay[], max = 3): { a: string; b: string; days: number }[] {
  const m = new Map<string, number>();
  for (const d of days) {
    const ids = [...new Set(d.ids)].sort();
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) m.set(`${ids[i]}|${ids[j]}`, (m.get(`${ids[i]}|${ids[j]}`) ?? 0) + 1);
  }
  return [...m.entries()].filter(([, n]) => n >= 2).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, max)
    .map(([k, n]) => { const [a, b] = k.split("|"); return { a, b, days: n }; });
}

export type Why =
  | { kind: "busy"; family: string; more: boolean; withAvg: number; otherAvg: number; strength: number }
  | { kind: "exercise" | "unneeded"; family: string; more: boolean; withK: number; withN: number; otherK: number; otherN: number; strength: number };

export type WhyInput = {
  exercise: ReadonlySet<string>;   // workout dates
  unneeded: ReadonlySet<string>;   // dates with an unneeded expense
  busy: ReadonlyMap<string, number> | null; // events per date, over the dates it covers
  busyFrom: string;                // first date `busy` covers ("" = none)
};

/**
 * The few clear differences between the days a family showed up and the other diary days, strongest first.
 * Only diary days with emotion words count, so "other days" are days you also wrote down a feeling.
 */
export function whyOf(days: readonly EmoDay[], family: string, f: WhyInput): Why[] {
  const has = (d: EmoDay) => familiesOf(d).has(family);
  const out: Why[] = [];
  if (f.busy) {
    const known = days.filter((d) => d.date >= f.busyFrom);
    const w = known.filter(has), o = known.filter((d) => !has(d));
    if (w.length >= MIN_SIDE && o.length >= MIN_SIDE) {
      const avg = (xs: EmoDay[]) => xs.reduce((a, d) => a + (f.busy!.get(d.date) ?? 0), 0) / xs.length;
      const a = avg(w), b = avg(o), hi = Math.max(a, b), lo = Math.min(a, b);
      if (hi - lo >= MIN_BUSY_DIFF && hi >= lo * MIN_BUSY_RATIO) out.push({ kind: "busy", family, more: a > b, withAvg: round1(a), otherAvg: round1(b), strength: (hi - lo) / Math.max(hi, 1) });
    }
  }
  for (const kind of ["exercise", "unneeded"] as const) {
    const set = kind === "exercise" ? f.exercise : f.unneeded;
    // the feeling's share on days with the thing vs. without it
    const on = days.filter((d) => set.has(d.date)), off = days.filter((d) => !set.has(d.date));
    if (on.length < MIN_SIDE || off.length < MIN_SIDE) continue;
    const k1 = on.filter(has).length, k0 = off.filter(has).length, r1 = k1 / on.length, r0 = k0 / off.length;
    if (Math.abs(r1 - r0) >= MIN_RATE_GAP) out.push({ kind, family, more: r1 > r0, withK: k1, withN: on.length, otherK: k0, otherN: off.length, strength: Math.abs(r1 - r0) });
  }
  return out.sort((a, b) => b.strength - a.strength);
}

const round1 = (x: number) => Math.round(x * 10) / 10;

export type Common =
  | { kind: "busy3" | "exercise" | "noExercise" | "unneeded"; k: number; n: number }
  | { kind: "event" | "spend"; label: string; k: number; n: number };

/**
 * What the days of one feeling had in common, from what happened on them: lots of events, (no) exercise,
 * unneeded spending, an event title or an expense that keeps coming back. Only shares of at least half (a third for names).
 */
export function commonOf(dates: readonly string[], f: WhyInput, facts: readonly EmotionDayFacts[], events: ReadonlyMap<string, string[]> | null, spendLabel: (e: EmotionDayFacts["expenses"][number]) => string): Common[] {
  const n = dates.length;
  if (n < 2) return [];
  const out: Common[] = [];
  if (events) {
    const known = dates.filter((d) => d >= f.busyFrom);
    const k = known.filter((d) => (events.get(d)?.length ?? 0) >= 3).length;
    if (known.length >= 2 && k / known.length >= 0.5) out.push({ kind: "busy3", k, n: known.length });
  }
  const ex = dates.filter((d) => f.exercise.has(d)).length;
  if (ex / n >= 0.6) out.push({ kind: "exercise", k: ex, n });
  else if ((n - ex) / n >= 0.6) out.push({ kind: "noExercise", k: n - ex, n });
  const ws = dates.filter((d) => f.unneeded.has(d)).length;
  if (ws / n >= 0.5) out.push({ kind: "unneeded", k: ws, n });
  const recurring = (per: string[][]) => {
    const m = new Map<string, number>();
    for (const xs of per) for (const x of new Set(xs)) m.set(x, (m.get(x) ?? 0) + 1);
    return [...m.entries()].filter(([, k]) => k >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? null;
  };
  if (events) {
    const top = recurring(dates.map((d) => events.get(d) ?? []));
    if (top && top[1] / n >= 1 / 3) out.push({ kind: "event", label: top[0], k: top[1], n });
  }
  const byDate = new Map(facts.map((x) => [x.date, x]));
  const spend = recurring(dates.map((d) => (byDate.get(d)?.expenses ?? []).map(spendLabel)));
  if (spend && spend[1] / n >= 1 / 3) out.push({ kind: "spend", label: spend[0], k: spend[1], n });
  return out.sort((a, b) => b.k / b.n - a.k / a.n).slice(0, 3);
}

/** How a family reads inside a sentence ("지친" 날, days that felt "worn out"); es and zh use the family's own name. */
const ADJ: Partial<Record<EmoLang, Record<string, string>>> = {
  ko: { joy: "기쁜", calm: "편안한", warm: "따뜻한", moved: "뭉클한", sad: "슬픈", hurt: "서운한", mixed: "복잡한", anger: "화가 난", envy: "부러운", anx: "불안한", lonely: "외로운", shame: "부끄러운", weary: "지친", surprise: "놀란" },
  en: { joy: "joyful", calm: "calm", warm: "warm", moved: "moved", sad: "sad", hurt: "hurt", mixed: "mixed-up", anger: "angry", envy: "envious", anx: "anxious", lonely: "lonely", shame: "ashamed", weary: "worn out", surprise: "surprised" },
  ja: { joy: "うれしい", calm: "穏やかな", warm: "あたたかい", moved: "胸がいっぱいの", sad: "悲しい", hurt: "傷ついた", mixed: "複雑な", anger: "腹が立った", envy: "うらやましい", anx: "不安な", lonely: "さみしい", shame: "恥ずかしい", weary: "疲れた", surprise: "驚いた" },
};
export function familyAdj(family: string, lang: EmoLang): string {
  return ADJ[lang]?.[family] ?? (familyById(family)?.[lang] ?? family).toLowerCase();
}
