import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { growth } from "@/lib/db";
import { bad, unauthorized } from "@/lib/api";
import { computeGrowth } from "@/lib/growth";

export const dynamic = "force-dynamic";

/** GET ?ym=YYYY-MM → that month next to the five before it, and the totals up to its end (counts only, no text). */
export async function GET(req: Request) {
  const ym = new URL(req.url).searchParams.get("ym") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) return bad("bad ym");
  const u = await getUser();
  if (!u) return unauthorized();
  return NextResponse.json(computeGrowth(await growth.upTo(u.id, ym), ym), { headers: { "Cache-Control": "private, no-store" } });
}
