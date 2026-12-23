import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { savings } from "@/lib/db";
import { bad, unauthorized } from "@/lib/api";

export const dynamic = "force-dynamic";
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const validAmount = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) <= 1_000_000_000;
const validKind = (k: unknown): k is "saving" | "invest" => k === "saving" || k === "invest";
/** The goal a row counts toward: an id, or null for none. Anything else is a bad request. */
const goalOf = (g: unknown): number | null | false => (g === undefined || g === null || g === 0 ? null : Number.isInteger(g) && (g as number) > 0 ? (g as number) : false);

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
  const { date, kind, memo, amount, goal } = await req.json();
  const g = goalOf(goal);
  if (!YMD.test(date) || !validKind(kind) || !validAmount(amount) || g === false) return bad("bad input");
  const u = await getUser();
  if (!u) return unauthorized();
  await savings.add(u.id, date, kind, String(memo ?? "").slice(0, 100), amount, g);
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: Request) {
  const body = await req.json();
  const { id, date, kind, memo, amount } = body;
  const g = "goal" in body ? goalOf(body.goal) : undefined; // left out: the row keeps its goal
  if (!Number.isInteger(id) || !YMD.test(date) || !validKind(kind) || !validAmount(amount) || g === false) return bad("bad input");
  const u = await getUser();
  if (!u) return unauthorized();
  await savings.update(u.id, id, { date, kind, memo: String(memo ?? "").slice(0, 100), amount, goal: g });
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
