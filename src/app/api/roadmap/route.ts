import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { roadmap } from "@/lib/db";
import { bad, unauthorized } from "@/lib/api";
import { MAX_AFTER, MAX_ITEMS, parseRoad } from "@/lib/roadmap";
import { goalTotals, NO_SUMS } from "@/lib/moneyGoals";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "private, no-store" };
const notFound = () => NextResponse.json({ error: "not found" }, { status: 404 });
const body = async (req: Request) => ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

/**
 * The roadmap goals, and the saving goals that have a date (with how far their money is, 0..1), so the money lane
 * shows them without typing them twice. Amounts stay on the server: only the share goes out.
 */
export async function GET() {
  const u = await getUser();
  if (!u) return unauthorized();
  const [items, sav] = await Promise.all([roadmap.list(u.id), roadmap.savings(u.id)]);
  return NextResponse.json({
    items,
    savings: sav.map((g) => {
      const t = goalTotals({ name: g.name, tier: "short", target: g.target, due: g.due, baseSaving: g.baseSaving, baseInvest: g.baseInvest, investValue: g.investValue },
        { ...NO_SUMS, saving: g.saving, invest: g.invest });
      return { id: g.id, name: g.name, created: g.created, due: g.due, done: g.done || t.reached, share: t.share, after: g.after };
    }),
  }, { headers: noStore });
}

/** Every goal it comes after has to be the user's own (a roadmap goal, or a saving goal given as its negative id). */
async function ownsAll(user: string, after: number[]) {
  if (after.length === 0) return true;
  const own = await roadmap.ownNodes(user);
  return after.every((a) => own.has(a));
}

export async function POST(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const g = parseRoad(await body(req));
  if (!g) return bad("bad input");
  if (!(await ownsAll(u.id, g.after))) return bad("bad after");
  if ((await roadmap.count(u.id)) >= MAX_ITEMS) return bad("too many");
  return NextResponse.json({ id: await roadmap.add(u.id, g) }, { status: 201 });
}

/** {id, ...goal} edits it; {id, done} marks it reached or not; {saving, after} sets what a saving goal comes after; {next, targets} sets what comes after a goal. */
export async function PATCH(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const b = await body(req);
  if ("next" in b) {
    const id = b.next, raw = b.targets;
    if (!Number.isInteger(id) || id === 0) return bad("bad id");
    if (!Array.isArray(raw) || raw.length > MAX_ITEMS || !raw.every((a) => Number.isInteger(a) && a !== 0)) return bad("bad targets");
    const targets = [...new Set(raw as number[])].filter((a) => a !== id);
    if (!(await ownsAll(u.id, [id as number, ...targets]))) return bad("bad targets");
    await roadmap.setNext(u.id, id as number, targets);
    return NextResponse.json({ ok: true });
  }
  if ("saving" in b) {
    const id = b.saving;
    if (!Number.isInteger(id) || (id as number) <= 0) return bad("bad id");
    const raw = b.after;
    if (!Array.isArray(raw) || raw.length > MAX_AFTER || !raw.every((a) => Number.isInteger(a) && a !== 0)) return bad("bad after");
    const after = [...new Set(raw as number[])].filter((a) => a !== -(id as number));
    if (!(await ownsAll(u.id, after))) return bad("bad after");
    return (await roadmap.setSavingAfter(u.id, id as number, after)) ? NextResponse.json({ ok: true }) : notFound();
  }
  if (!Number.isInteger(b.id) || (b.id as number) <= 0) return bad("bad id");
  const id = b.id as number;
  if ("done" in b) {
    if (typeof b.done !== "boolean") return bad("bad done");
    return (await roadmap.setDone(u.id, id, b.done)) ? NextResponse.json({ ok: true }) : notFound();
  }
  const g = parseRoad(b, id);
  if (!g) return bad("bad input");
  if (!(await ownsAll(u.id, g.after))) return bad("bad after");
  return (await roadmap.update(u.id, id, g)) ? NextResponse.json({ ok: true }) : notFound();
}

export async function DELETE(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return bad("bad id");
  await roadmap.remove(u.id, id);
  return NextResponse.json({ ok: true });
}
