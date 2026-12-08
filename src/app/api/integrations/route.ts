import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { unauthorized } from "@/lib/api";
import { dbGoogleStore, maskGoogleStatus } from "@/lib/googleToken";

export const dynamic = "force-dynamic";

/** What is connected: only Google Calendar / Tasks now, as a bare status (the refresh token never leaves the server). */
export async function GET() {
  const u = await getUser();
  if (!u) return unauthorized();
  return NextResponse.json([{ provider: "google", status: maskGoogleStatus(await dbGoogleStore.get(u.id)) }]);
}
