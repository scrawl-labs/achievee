import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { bad, unauthorized } from "@/lib/api";
import { isYmd } from "@/lib/dates";
import { isRecord } from "@/lib/goals";
import { healDay } from "@/lib/planTodosDb";

export const dynamic = "force-dynamic";

/** POST { date }: every plan block on that day gets its to-do (for blocks made before they kept one). Answers { added }. */
export async function POST(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  let b: unknown;
  try { b = await req.json(); } catch { return bad("bad json"); }
  if (!isRecord(b) || !isYmd(b.date)) return bad("bad date");
  return NextResponse.json({ added: await healDay(u.id, b.date) });
}
