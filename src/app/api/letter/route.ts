import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { growth, letters, settings } from "@/lib/db";
import { bad, unauthorized } from "@/lib/api";
import { computeGrowth } from "@/lib/growth";
import { LOCALES, type Locale, defaultCurrency, isCurrency, makeFormat } from "@/lib/i18n";
import { emoLang, wordText } from "@/lib/emotions";
import { LETTER_SCHEMA, LETTER_SYSTEM, letterPrompt, monthEnded, monthWords, toPages } from "@/lib/letter";
import { createRateLimiter } from "@/lib/searchRateLimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const noStore = { "Cache-Control": "private, no-store" };
const YM = /^\d{4}-(0[1-9]|1[0-2])$/;
/** Best-effort, per server instance (see searchRateLimit.ts): one letter written every 5 seconds per user. */
const limiter = createRateLimiter({ minIntervalMs: 5000, maxEntries: 5000 });

let client: Anthropic | null = null;
const claude = () => (client ??= new Anthropic());

/**
 * POST { ym, locale } → { pages } — Mallow's letter for a month that has ended. Written once (kept, and written
 * again only in another language). Claude sees the month's counts and emotion words, never diary text.
 */
export async function POST(req: Request) {
  const u = await getUser();
  if (!u) return unauthorized();
  let b: unknown;
  try { b = await req.json(); } catch { return bad("bad json"); }
  const { ym, locale } = (b ?? {}) as { ym?: unknown; locale?: unknown };
  if (typeof ym !== "string" || !YM.test(ym) || !monthEnded(ym, Date.now())) return bad("bad ym");
  const lang: Locale = (LOCALES as readonly string[]).includes(locale as string) ? (locale as Locale) : "en";

  const kept = await letters.get(u.id, ym);
  if (kept && kept.locale === lang && kept.pages.length) return NextResponse.json({ pages: kept.pages }, { headers: noStore });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "off" }, { status: 503, headers: noStore });
  if (!limiter.allow(u.id, Date.now())) return NextResponse.json({ error: "busy" }, { status: 429, headers: { ...noStore, "Retry-After": "5" } });

  const [input, cur] = await Promise.all([growth.upTo(u.id, ym), settings.currency(u.id)]);
  const g = computeGrowth(input, ym);
  const fmt = makeFormat(lang, isCurrency(cur) ? cur : defaultCurrency(lang));
  const words = monthWords(input.diary, ym).slice(0, 8).map(([id, n]) => [wordText(id, emoLang(lang)), n] as [string, number]);

  try {
    const res = await claude().messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 4096,
      output_config: { effort: "low", format: { type: "json_schema", schema: LETTER_SCHEMA as unknown as Record<string, unknown> } },
      system: LETTER_SYSTEM,
      messages: [{ role: "user", content: letterPrompt(g, lang, { month: fmt.monthYear(ym), money: fmt.money, words }) }],
    });
    const out = res.content.find((c) => c.type === "text");
    let raw: unknown = null;
    try { raw = res.stop_reason === "end_turn" && out?.type === "text" ? JSON.parse(out.text) : null; } catch { /* nothing usable */ }
    const pages = toPages(raw);
    if (!pages.length) return NextResponse.json({ error: "failed" }, { status: 502, headers: noStore });
    await letters.save(u.id, ym, lang, pages);
    return NextResponse.json({ pages }, { headers: noStore });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return NextResponse.json({ error: "busy" }, { status: 429, headers: noStore });
    return NextResponse.json({ error: "failed" }, { status: 502, headers: noStore });
  }
}
