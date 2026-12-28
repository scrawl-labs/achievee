import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { nativeEvents } from "@/lib/db";
import { bad, unauthorized } from "@/lib/api";
import { parseNativeCreate, parseNativeId, parseNativeKindByTitle, parseNativePatch } from "@/lib/nativeEvents";

export const dynamic = "force-dynamic";
const notFound = () => NextResponse.json({ error: "not found" }, { status: 404 });

/** Auth is always checked before the body or query is looked at. */
async function readJson(req: Request): Promise<{ ok: true; body: unknown } | { ok: false }> {
  try { return { ok: true, body: await req.json() }; } catch { return { ok: false }; }
}

/**
 * GET ?pace&from=YYYY-MM-DD: how long plan blocks from that day on really took (see nativeEvents.pace).
 * Own calendar events themselves are read through /api/events (merged with Google) and /api/month.
 */
export async function GET(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const p = new URL(req.url).searchParams;
  const from = p.get("from") ?? "";
  if (!p.has("pace") || !/^\d{4}-\d{2}-\d{2}$/.test(from)) return bad("bad query");
  return NextResponse.json(await nativeEvents.pace(u.id, from), { headers: { "Cache-Control": "no-store" } });
}

/** The rest only write. */
export async function POST(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const j = await readJson(req);
  if (!j.ok) return bad("bad json");
  const input = parseNativeCreate(j.body);
  if (!input.ok) return bad(input.error);
  const row = await nativeEvents.add(u.id, input.value);
  return row ? NextResponse.json(row, { status: 201 }) : bad("too many events");
}

export async function PATCH(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const j = await readJson(req);
  if (!j.ok) return bad("bad json");
  const patch = parseNativePatch(j.body);
  if (!patch.ok) return bad(patch.error);
  const row = await nativeEvents.update(u.id, patch.value);
  return row ? NextResponse.json(row) : notFound();
}

/** Bulk: { title, kind } sets the kind of every own event with that exact title. Answers how many changed. */
export async function PUT(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const j = await readJson(req);
  if (!j.ok) return bad("bad json");
  const input = parseNativeKindByTitle(j.body);
  if (!input.ok) return bad(input.error);
  return NextResponse.json({ changed: await nativeEvents.setKindByTitle(u.id, input.value.title, input.value.kind) });
}

export async function DELETE(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const id = parseNativeId(new URL(req.url).searchParams.get("id"));
  if (!id.ok) return bad(id.error);
  return (await nativeEvents.remove(u.id, id.value)) ? NextResponse.json({ ok: true }) : notFound();
}
