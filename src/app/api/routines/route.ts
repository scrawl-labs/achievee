import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { routines } from "@/lib/db";
import { bad, unauthorized } from "@/lib/api";
import { isYmd } from "@/lib/dates";
import { parseRoutine } from "@/lib/routines";
import { serverToday } from "@/lib/routinesDb";

export const dynamic = "force-dynamic";
const notFound = () => NextResponse.json({ error: "not found" }, { status: 404 });
/** The viewer's today, sent by the client (what changes from "today" on); the server's guess when it is missing. */
const todayOf = (v: unknown, tz: string | null) => (isYmd(v) ? v : serverToday(tz));

async function readJson(req: Request): Promise<{ ok: true; body: unknown } | { ok: false }> {
  try { return { ok: true, body: await req.json() }; } catch { return { ok: false }; }
}

/** The user's routines. Auth is checked before the body or query is looked at. */
export async function GET(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const p = new URL(req.url).searchParams;
  await routines.adoptWeekly(u.id, todayOf(p.get("today"), p.get("tz")));
  const rows = (await routines.list(u.id)).map(({ fillFrom: _f, ...r }) => r);
  return NextResponse.json(rows, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const j = await readJson(req);
  if (!j.ok) return bad("bad json");
  const r = parseRoutine(j.body);
  if (!r.ok) return bad(r.error);
  const today = todayOf((j.body as Record<string, unknown>).today, null);
  const row = await routines.add(u.id, r.value, today);
  return row ? NextResponse.json(row, { status: 201 }) : bad("too many");
}

/** A change applies from today on: what it put in ahead and nobody touched is put in again as it is now. */
export async function PATCH(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const j = await readJson(req);
  if (!j.ok) return bad("bad json");
  const id = (j.body as Record<string, unknown> | null)?.id;
  if (!Number.isInteger(id) || (id as number) <= 0) return bad("bad id");
  const r = parseRoutine(j.body);
  if (!r.ok) return bad(r.error);
  const row = await routines.update(u.id, id as number, r.value, todayOf((j.body as Record<string, unknown>).today, null));
  return row ? NextResponse.json(row) : notFound();
}

/** Stops it: what it put in from today on and nobody touched goes; the days before stay. */
export async function DELETE(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const p = new URL(req.url).searchParams;
  const id = Number(p.get("id"));
  if (!Number.isInteger(id) || id <= 0) return bad("bad id");
  return (await routines.remove(u.id, id, todayOf(p.get("today"), null))) ? NextResponse.json({ ok: true }) : notFound();
}
