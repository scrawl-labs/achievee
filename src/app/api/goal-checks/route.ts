import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { goalChecks } from "@/lib/db";
import { bad, unauthorized } from "@/lib/api";
import { isYmd } from "@/lib/dates";
import { isGoalId, isRecord } from "@/lib/goals";

export const dynamic = "force-dynamic";
const DAY_MS = 864e5;

/**
 * The days a "keep" goal was done. GET ?from&to (inclusive, up to ~2 months) → [{ goal, date }];
 * PUT { goal, date, on } ticks or unticks one day. Auth is checked before the body or query is looked at.
 */
export async function GET(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const p = new URL(req.url).searchParams;
  const from = p.get("from"), to = p.get("to");
  if (!isYmd(from) || !isYmd(to) || to < from || (Date.parse(to) - Date.parse(from)) / DAY_MS > 62) return bad("bad range");
  return NextResponse.json(await goalChecks.range(u.id, from, to), { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  let b: unknown;
  try { b = await req.json(); } catch { return bad("bad json"); }
  if (!isRecord(b) || !isGoalId(b.goal) || !isYmd(b.date) || typeof b.on !== "boolean") return bad("bad input");
  return (await goalChecks.set(u.id, b.goal, b.date, b.on)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: 404 });
}
