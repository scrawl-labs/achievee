import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { nativeEvents } from "@/lib/db";
import { bad, unauthorized } from "@/lib/api";
import { parseNativeCreate, parseNativeId, parseNativeKindByTitle, parseNativePatch } from "@/lib/nativeEvents";
import { isGoalId, isRecord } from "@/lib/goals";
import { followPlan } from "@/lib/planTodosDb";

export const dynamic = "force-dynamic";
const notFound = () => NextResponse.json({ error: "not found" }, { status: 404 });

/** Auth is always checked before the body or query is looked at. */
async function readJson(req: Request): Promise<{ ok: true; body: unknown } | { ok: false }> {
  try { return { ok: true, body: await req.json() }; } catch { return { ok: false }; }
}

/**
 * Own calendar events are read through /api/events (merged with Google) and /api/month; this route only writes.
 * A timed plan block always has a to-do on its day: made, moved or renamed here, the to-do follows (see planTodos).
 */
export async function POST(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const j = await readJson(req);
  if (!j.ok) return bad("bad json");
  const input = parseNativeCreate(j.body);
  if (!input.ok) return bad(input.error);
  const row = await nativeEvents.add(u.id, input.value);
  if (!row) return bad("too many events");
  // a plan block keeps a to-do on its day; `todo`: the to-do it was dragged from, which moves along
  const from = isRecord(j.body) && isGoalId(j.body.todo) ? j.body.todo : undefined;
  await followPlan(u.id, null, row, from);
  return NextResponse.json(row, { status: 201 });
}

export async function PATCH(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const j = await readJson(req);
  if (!j.ok) return bad("bad json");
  const patch = parseNativePatch(j.body);
  if (!patch.ok) return bad(patch.error);
  const p = patch.value;
  // a block moved, renamed or made a plan takes its to-do along (just telling how it went changes nothing there)
  const shifts = p.title !== undefined || p.date !== undefined || p.startMin !== undefined || p.kind !== undefined || p.allDay !== undefined;
  const before = shifts ? await nativeEvents.one(u.id, p.id) : null;
  const row = await nativeEvents.update(u.id, p);
  if (!row) return notFound();
  if (shifts) await followPlan(u.id, before, row);
  return NextResponse.json(row);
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
