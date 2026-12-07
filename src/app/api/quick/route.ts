import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { bad, unauthorized } from "@/lib/api";
import { isYmd } from "@/lib/dates";
import { QUICK_SCHEMA, QUICK_SYSTEM, QUICK_TEXT_MAX, quickPrompt, toResult } from "@/lib/quickAdd";
import { createRateLimiter } from "@/lib/searchRateLimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const noStore = { "Cache-Control": "private, no-store" };
/** Best-effort, per server instance (see searchRateLimit.ts): one reading every 2 seconds per user. */
const limiter = createRateLimiter({ minIntervalMs: 2000, maxEntries: 5000 });

let client: Anthropic | null = null;
const claude = () => (client ??= new Anthropic());

/**
 * POST { text, today } → { items: QuickItem[], note } — a preview only: nothing is saved here.
 * The client saves the items the user keeps through the regular endpoints. The sentence is sent to Anthropic
 * to be read (see the privacy policy); this code never logs it or the answer.
 */
export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "off" }, { status: 503, headers: noStore });
  const u = await getUser();
  if (!u) return unauthorized();
  let b: unknown;
  try { b = await req.json(); } catch { return bad("bad json"); }
  const { text, today } = (b ?? {}) as { text?: unknown; today?: unknown };
  if (typeof text !== "string" || !text.trim() || text.length > QUICK_TEXT_MAX || !isYmd(today)) return bad("bad input");
  if (!limiter.allow(u.id, Date.now())) {
    return NextResponse.json({ error: "too many requests" }, { status: 429, headers: { ...noStore, "Retry-After": "2" } });
  }

  try {
    // Haiku: a short extraction, read often, so the fast low-cost model at low effort (room left for its thinking).
    const res = await claude().messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 4096,
      output_config: { effort: "low", format: { type: "json_schema", schema: QUICK_SCHEMA as unknown as Record<string, unknown> } },
      system: QUICK_SYSTEM,
      messages: [{ role: "user", content: quickPrompt(text.trim(), today) }],
    });
    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") {
      return NextResponse.json({ items: [], note: "" }, { headers: noStore });
    }
    const out = res.content.find((c) => c.type === "text");
    let raw: unknown = null;
    try { raw = out?.type === "text" ? JSON.parse(out.text) : null; } catch { /* treated as nothing understood */ }
    return NextResponse.json(toResult(raw, today), { headers: noStore });
  } catch (e) {
    // Fixed messages only: the error may carry the sentence.
    if (e instanceof Anthropic.RateLimitError) return NextResponse.json({ error: "busy" }, { status: 429, headers: noStore });
    return NextResponse.json({ error: "failed" }, { status: 502, headers: noStore });
  }
}

/** { on }: whether reading is set up on this deployment, so the button only shows where it works. */
export async function GET() {
  return NextResponse.json({ on: !!process.env.ANTHROPIC_API_KEY }, { headers: { "Cache-Control": "private, max-age=300" } });
}
