import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { bad, unauthorized } from "@/lib/api";
import { LOCALES, type Locale } from "@/lib/i18n";
import { cleanEmotionIds } from "@/lib/emotions";
import { SUGGEST_MIN_CHARS, SUGGEST_SCHEMA, SUGGEST_SYSTEM, SUGGEST_TEXT_MAX, suggestPrompt, toSuggestion } from "@/lib/emotionSuggest";
import { createRateLimiter } from "@/lib/searchRateLimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const noStore = { "Cache-Control": "private, no-store" };
/** Best-effort, per server instance (see searchRateLimit.ts): one reading every 3 seconds per user. */
const limiter = createRateLimiter({ minIntervalMs: 3000, maxEntries: 5000 });

let client: Anthropic | null = null;
const claude = () => (client ??= new Anthropic());

/**
 * POST { text, locale, picked } → { line, words: [{ id, why }] } — suggestions only: nothing is saved here.
 * The diary text is sent to Anthropic only when the person taps "Mallow, read it" (see the privacy policy);
 * this code never logs it or the answer.
 */
export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "off" }, { status: 503, headers: noStore });
  const u = await getUser();
  if (!u) return unauthorized();
  let b: unknown;
  try { b = await req.json(); } catch { return bad("bad json"); }
  const { text, locale, picked } = (b ?? {}) as { text?: unknown; locale?: unknown; picked?: unknown };
  if (typeof text !== "string" || [...text.trim()].length < SUGGEST_MIN_CHARS || text.length > SUGGEST_TEXT_MAX) return bad("bad input");
  const lang: Locale = (LOCALES as readonly string[]).includes(locale as string) ? (locale as Locale) : "en";
  const have = cleanEmotionIds(picked);
  if (!limiter.allow(u.id, Date.now())) {
    return NextResponse.json({ error: "too many requests" }, { status: 429, headers: { ...noStore, "Retry-After": "3" } });
  }

  try {
    const res = await claude().messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 4096,
      output_config: { effort: "low", format: { type: "json_schema", schema: SUGGEST_SCHEMA as unknown as Record<string, unknown> } },
      system: [{ type: "text", text: SUGGEST_SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: suggestPrompt(text.trim(), lang, have) }],
    });
    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") {
      return NextResponse.json({ line: "", words: [] }, { headers: noStore });
    }
    const out = res.content.find((c) => c.type === "text");
    let raw: unknown = null;
    try { raw = out?.type === "text" ? JSON.parse(out.text) : null; } catch { /* treated as nothing found */ }
    return NextResponse.json(toSuggestion(raw, have), { headers: noStore });
  } catch (e) {
    // Fixed messages only: the error may carry the diary text.
    if (e instanceof Anthropic.RateLimitError) return NextResponse.json({ error: "busy" }, { status: 429, headers: noStore });
    return NextResponse.json({ error: "failed" }, { status: 502, headers: noStore });
  }
}
