import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { moneyGoals, savings, settings } from "@/lib/db";
import { bad, unauthorized } from "@/lib/api";
import { isYmd } from "@/lib/dates";
import { periodsBack } from "@/lib/moneyTrend";
import { MAX_AMOUNT, MAX_GOALS, NO_SUMS, parseGoal } from "@/lib/moneyGoals";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "private, no-store" };

/**
 * ?anchor=YYYY-MM-DD&startDay=1..28 → the saving goals, each with the money linked to it (all time, the three pay periods
 * before the anchor's, and the anchor's), plus this period's savings that belong to no goal, and the goal new savings default to.
 * Amounts only: savings memos are not read.
 */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const anchor = p.get("anchor"), startDay = Number(p.get("startDay") ?? 1);
  if (!isYmd(anchor) || !Number.isInteger(startDay) || startDay < 1 || startDay > 28) return bad("bad input");
  const u = await getUser();
  if (!u) return unauthorized();
  const ranges = periodsBack(anchor, startDay, 4, await settings.startOverrides(u.id));
  const cur = ranges[3];
  const [goals, sums, sets, def] = await Promise.all([moneyGoals.list(u.id), savings.goalSums(u.id, ranges[0].from, cur.from, cur.to), savings.goalSets(u.id, cur.from, cur.to), moneyGoals.defaultGoal(u.id)]);
  const of = (id: number | null) => {
    const r = sums.find((s) => s.goal === id);
    return r ? { saving: r.saving, invest: r.invest, recent: r.recent, current: r.current } : NO_SUMS;
  };
  return NextResponse.json({
    period: cur,
    goals: goals.map((g) => ({ ...g, sums: of(g.id) })),
    loose: of(null).current, // this period's savings filed under no goal
    sets: sets.sets,         // this period's savings by the set of goals they went to (a shared row is one entry)
    shared: sets.shared,     // money counted toward more than one goal, beyond the first, to take off totals across goals
    defaultGoal: goals.some((g) => g.id === def && !g.done) ? def : 0,
  }, { headers: noStore });
}

export async function POST(req: Request) {
  const g = parseGoal(((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>);
  if (!g) return bad("bad input");
  const u = await getUser();
  if (!u) return unauthorized();
  if ((await moneyGoals.count(u.id)) >= MAX_GOALS) return bad("too many goals");
  return NextResponse.json({ id: await moneyGoals.add(u.id, g) });
}

/**
 * {id, ...goal} edits a goal; {id, value} sets what its investments are worth today (null: count what was put in);
 * {id, done} files it away or brings it back; {id, carry} files it away and makes `carry` the goal new savings go to.
 */
export async function PATCH(req: Request) {
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const id = b.id;
  if (!Number.isInteger(id)) return bad("bad id");
  const u = await getUser();
  if (!u) return unauthorized();
  if ("value" in b) {
    const v = b.value;
    if (v !== null && !(Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_AMOUNT)) return bad("bad value");
    await moneyGoals.setValue(u.id, id as number, v as number | null);
  } else if ("carry" in b) {
    if (!Number.isInteger(b.carry)) return bad("bad carry");
    const own = await moneyGoals.list(u.id);
    if (!own.some((g) => g.id === id) || !own.some((g) => g.id === b.carry && g.id !== id)) return bad("bad carry");
    await moneyGoals.setDone(u.id, id as number, true);
    await moneyGoals.setDefaultGoal(u.id, b.carry as number);
  } else if ("done" in b) {
    if (typeof b.done !== "boolean") return bad("bad done");
    await moneyGoals.setDone(u.id, id as number, b.done);
  } else {
    const g = parseGoal(b);
    if (!g) return bad("bad input");
    await moneyGoals.update(u.id, id as number, g);
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id)) return bad("bad id");
  const u = await getUser();
  if (!u) return unauthorized();
  await moneyGoals.remove(u.id, id);
  return NextResponse.json({ ok: true });
}
