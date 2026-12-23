import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { expenses, income, moneyNotes, savings, settings } from "@/lib/db";
import { bad, unauthorized } from "@/lib/api";
import { isYmd } from "@/lib/dates";
import { moneyTrend, periodsBack } from "@/lib/moneyTrend";
import { fixedLines, memoKey, missingFixed, recurringVariable } from "@/lib/monthCheck";

export const dynamic = "force-dynamic";
const PERIODS = 4;
const noStore = { "Cache-Control": "private, no-store" }; // answers change it right away

/**
 * ?anchor=YYYY-MM-DD&startDay=1..28&today=YYYY-MM-DD → the month check for the pay period holding the anchor:
 * the last four periods' money (oldest first), variable costs that behave like fixed ones, fixed costs that have not come yet,
 * and this period's fixed costs beside last period's. Answers the user gave earlier are applied by memo fingerprint.
 */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const anchor = p.get("anchor"), startDay = Number(p.get("startDay") ?? 1), today = p.get("today") ?? anchor;
  if (!isYmd(anchor) || !isYmd(today) || !Number.isInteger(startDay) || startDay < 1 || startDay > 28) return bad("bad input");
  const u = await getUser();
  if (!u) return unauthorized();
  const ranges = periodsBack(anchor, startDay, PERIODS, await settings.startOverrides(u.id));
  const cur = ranges[PERIODS - 1], from = ranges[0].from;
  const [exp, inc, sav, notes] = await Promise.all([
    expenses.range(u.id, from, cur.to), income.slim(u.id, from, cur.to), savings.slim(u.id, from, cur.to),
    moneyNotes.scopes(u.id, ["variable", `skip:${cur.from}`]),
  ]);
  const said = (scope: string) => new Set(notes.filter((n) => n.scope === scope).map((n) => n.fp));
  const variable = said("variable"), skipped = said(`skip:${cur.from}`);
  const keysIn = (set: Set<string>) => new Set(exp.map((r) => memoKey(r.memo)).filter((k) => k && set.has(moneyNotes.fp(k))));
  return NextResponse.json({
    period: cur,
    periods: moneyTrend({ expenses: exp, income: inc, savings: sav }, ranges),
    recurring: recurringVariable(exp, ranges, keysIn(variable)),
    missing: missingFixed(exp, ranges, today, keysIn(skipped)),
    fixed: fixedLines(exp, cur, ranges[PERIODS - 2]),
  }, { headers: noStore });
}

/**
 * The user's answer to one line of the check:
 * {action:"fixed", ids} files those rows as fixed costs; {action:"variable", key} says that memo really is variable;
 * {action:"skip", key, period} says that fixed cost does not come in the period starting on `period`.
 */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return bad("bad input");
  const key = typeof b.key === "string" ? memoKey(b.key) : "";
  if (b.action === "fixed") {
    const ids = b.ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > 60 || !ids.every((i) => Number.isInteger(i) && i > 0)) return bad("bad ids");
    const u = await getUser();
    if (!u) return unauthorized();
    await expenses.setFixed(u.id, ids as number[]);
    return NextResponse.json({ ok: true });
  }
  if ((b.action !== "variable" && b.action !== "skip") || key.length < 2 || key.length > 100) return bad("bad input");
  if (b.action === "skip" && !isYmd(b.period)) return bad("bad period");
  const u = await getUser();
  if (!u) return unauthorized();
  await moneyNotes.add(u.id, key, b.action === "variable" ? "variable" : `skip:${b.period}`);
  return NextResponse.json({ ok: true });
}
