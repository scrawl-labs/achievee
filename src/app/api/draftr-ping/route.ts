// Test endpoint for the draftr diagram-diff bot. Not meant to be merged.
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { unauthorized } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await getUser();
  if (!u) return unauthorized();
  return NextResponse.json({ ok: true });
}
