import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { weeklyPlans } from "@/lib/db";
import { bad, unauthorized } from "@/lib/api";
import { parseWeekly } from "@/lib/weekly";

export const dynamic = "force-dynamic";

/** "Every week" plan templates: one row per weekday. Auth is checked before the body or query is looked at. */
export async function GET() {
  const u = await getUser();
  if (!u) return unauthorized();
  return NextResponse.json(await weeklyPlans.list(u.id), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  let body: unknown;
  try { body = await req.json(); } catch { return bad("bad json"); }
  const w = parseWeekly(body);
  if (!w.ok) return bad(w.error);
  const row = await weeklyPlans.add(u.id, w.value);
  return row ? NextResponse.json(row, { status: 201 }) : bad("too many");
}

export async function DELETE(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return bad("bad id");
  await weeklyPlans.remove(u.id, id);
  return NextResponse.json({ ok: true });
}
