import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { savings } from "@/lib/db";
import { bad, unauthorized } from "@/lib/api";
import { MAX_GOALS } from "@/lib/moneyGoals";

export const dynamic = "force-dynamic";
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const validAmount = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) <= 1_000_000_000;
const validKind = (k: unknown): k is "saving" | "invest" => k === "saving" || k === "invest";
const goalId = (g: unknown) => Number.isInteger(g) && (g as number) > 0;
/**
 * The goals a row counts toward: `goals` (ids, [] for none), or the older single `goal` (an id, null or 0 for none).
 * Neither given: undefined. Anything malformed: false.
 */
function goalsOf(b: Record<string, unknown>): number[] | undefined | false {
  if ("goals" in b) return Array.isArray(b.goals) && b.goals.length <= MAX_GOALS && b.goals.every(goalId) ? [...new Set(b.goals as number[])].sort((x, y) => x - y) : false;
  if ("goal" in b) return b.goal === undefined || b.goal === null || b.goal === 0 ? [] : goalId(b.goal) ? [b.goal as number] : false;
  return undefined;
}

/** Money set aside (savings, investing). It is not spending, so it never mixes into the expense numbers. */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const from = p.get("from") ?? "", to = p.get("to") ?? "";
  if (!YMD.test(from) || !YMD.test(to) || to <= from || Date.parse(to) - Date.parse(from) > 62 * 864e5) return bad("bad range");
  const u = await getUser();
  if (!u) return unauthorized();
  return NextResponse.json(await savings.range(u.id, from, to));
}

export async function POST(req: Request) {
  const body = await req.json();
  const { date, kind, memo, amount } = body;
  const g = goalsOf(body);
  if (!YMD.test(date) || !validKind(kind) || !validAmount(amount) || g === false) return bad("bad input");
  const u = await getUser();
  if (!u) return unauthorized();
  await savings.add(u.id, date, kind, String(memo ?? "").slice(0, 100), amount, g ?? []);
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: Request) {
  const body = await req.json();
  const { id, date, kind, memo, amount } = body;
  const g = goalsOf(body); // left out: the row keeps its goals
  if (!Number.isInteger(id) || !YMD.test(date) || !validKind(kind) || !validAmount(amount) || g === false) return bad("bad input");
  const u = await getUser();
  if (!u) return unauthorized();
  await savings.update(u.id, id, { date, kind, memo: String(memo ?? "").slice(0, 100), amount, goals: g });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id)) return bad("bad id");
  const u = await getUser();
  if (!u) return unauthorized();
  await savings.remove(u.id, id);
  return NextResponse.json({ ok: true });
}
