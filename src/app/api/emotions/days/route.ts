import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { diary, expenses, workouts } from "@/lib/db";
import { bad, privateCache, unauthorized } from "@/lib/api";
import { addDays, isYmd } from "@/lib/dates";
import { MAX_FACT_DAYS, firstLine, type EmotionDayFacts } from "@/lib/emotionWhy";

export const dynamic = "force-dynamic";
/**
 * ?dates=YYYY-MM-DD,… (up to 31) → for each date, the first line of that day's diary, its workouts and its expenses,
 * so "My emotions" can show what else happened on the days a feeling was picked. Events come from /api/events.
 */
export async function GET(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const raw = new URL(req.url).searchParams.get("dates") ?? "";
  const dates = [...new Set(raw.split(",").filter(Boolean))].sort();
  if (dates.length === 0 || dates.length > MAX_FACT_DAYS || !dates.every((d) => isYmd(d))) return bad("bad input");
  const from = dates[0], to = addDays(dates[dates.length - 1], 1), want = new Set(dates);
  const months = [...new Set(dates.map((d) => d.slice(0, 7)))];
  const [entries, sessions, spent] = await Promise.all([
    Promise.all(months.map((m) => diary.month(u.id, m))).then((x) => x.flat()),
    workouts.range(u.id, from, to),
    expenses.range(u.id, from, to),
  ]);
  const out: EmotionDayFacts[] = dates.map((date) => ({
    date,
    line: firstLine(entries.find((e) => e.date === date)?.body ?? ""),
    workouts: sessions.filter((w) => w.date === date).map((w) => ({ kind: w.kind, minutes: w.minutes })),
    expenses: spent.filter((e) => e.date === date).map((e) => ({ memo: e.memo, category: e.category, amount: e.amount, need: !!e.need })),
  })).filter((d) => want.has(d.date));
  return NextResponse.json(out, { headers: privateCache });
}
