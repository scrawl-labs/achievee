"use client";
import { Button, Chip, ChipRow } from "@achievee/ui";
import { useMemo, useState } from "react";
import { addDays, dow } from "@/lib/dates";
import { emoLang, familyById, wordById, wordText } from "@/lib/emotions";
import { MIN_PORTRAIT_DAYS, monthSummary } from "@/lib/emotionContext";
import { commonOf, familyAdj, familyDays, isHeavy, pairsOf, whyOf, type Common, type EmotionDayFacts, type Why, type WhyInput } from "@/lib/emotionWhy";
import { categoryOf, type Key } from "@/lib/i18n";
import type { DayEvent } from "@/lib/types";
import { browserTz, todayStr } from "@/lib/clientTime";
import { drawMonthCard, shareCard } from "@/lib/monthCard";
import { useI18n } from "./I18n";
import { useApi } from "./useApi";

type Day = { date: string; mood: string | null; ids: string[] };
type Ctx = { exercise: string[]; unneeded: string[]; from: string };
type Scope = "recent" | "month" | "all";
const RECENT_DAYS = 14;
const EVENT_DAYS = 62;   // the events API answers for at most this many days at once
const SHOWN_DAYS = 20;   // days listed for one feeling (the latest ones)
/** one soft colour per family: warm for the light ones, cool for the heavy ones */
const TONE: Record<string, string> = {
  joy: "var(--c2)", calm: "var(--c3)", warm: "var(--c1)", moved: "var(--c4)", surprise: "var(--c2)",
  sad: "var(--c6)", hurt: "var(--c6)", lonely: "var(--c6)", weary: "var(--c6)",
  anx: "var(--c5)", mixed: "var(--c5)", envy: "var(--c5)", shame: "var(--c4)", anger: "var(--c1)",
};
const tone = (fam?: string | null) => (fam && TONE[fam]) || "var(--c5)";
const toneOfWord = (id: string) => tone(wordById(id)?.family);
const css = (v: string) => ({ ["--tone" as string]: v });

/**
 * "My emotions": what you have been feeling lately, which feelings came together, what tended to go with them
 * in your own records, and — tap a feeling — what happened on those days.
 */
export default function EmotionStats({ ym }: { ym?: string; onDict?: () => void }) {
  const { t, fmt, locale } = useI18n();
  const lang = emoLang(locale);
  const today = todayStr(), thisMonth = today.slice(0, 7), month = ym ?? thisMonth;
  const [scope, setScope] = useState<Scope>("recent");
  const [focus, setFocus] = useState<string | null>(null);

  const { data } = useApi<Day[]>("/api/emotions?days=1");
  const { data: ctx } = useApi<Ctx>(`/api/stats/emotion-context?today=${today}`);

  const [from, to] = scope === "recent" ? [addDays(today, -(RECENT_DAYS - 1)), addDays(today, 1)]
    : scope === "month" ? [`${month}-01`, `${addDays(`${month}-28`, 7).slice(0, 7)}-01`]
    : [data?.[0]?.date ?? today, addDays(today, 1)];
  const days = useMemo(() => (data ?? []).filter((d) => d.ids.length && d.date >= from && d.date < to), [data, from, to]);

  // events, for "busy" days: the part of the period inside the last EVENT_DAYS days
  const evTo = to < addDays(today, 1) ? to : addDays(today, 1);
  const evFrom = from > addDays(evTo, -EVENT_DAYS) ? from : addDays(evTo, -EVENT_DAYS);
  const ev = useApi<DayEvent[]>(evFrom < evTo ? `/api/events?from=${evFrom}&to=${evTo}&tz=${encodeURIComponent(browserTz())}` : null).data;
  const events = useMemo(() => {
    if (!ev) return null;
    const m = new Map<string, string[]>();
    for (const e of ev) (m.get(e.date) ?? m.set(e.date, []).get(e.date)!).push(e.title);
    return m;
  }, [ev]);
  const input: WhyInput | null = ctx ? {
    exercise: new Set(ctx.exercise), unneeded: new Set(ctx.unneeded),
    busy: events ? new Map([...events].map(([d, xs]) => [d, xs.length])) : null, busyFrom: events ? evFrom : "",
  } : null;

  const fams = useMemo(() => familyDays(days), [days]);
  const focusDates = useMemo(() => (fams.find((f) => f.family === focus)?.dates ?? []).slice().sort().reverse(), [fams, focus]);
  const shown = focusDates.slice(0, SHOWN_DAYS);
  const facts = useApi<EmotionDayFacts[]>(shown.length ? `/api/emotions/days?dates=${shown.join(",")}` : null).data;

  if (data && data.length === 0) return <p className="muted">{t("emo.statsEmpty")}</p>;
  if (!data) return null;

  const adj = (f: string) => familyAdj(f, lang);
  const scopeChips = (
    <ChipRow className="emo-scope" role="group">
      <Chip selected={scope === "recent"} onClick={() => setScope("recent")}>{t("emo.y.scopeRecent")}</Chip>
      <Chip selected={scope === "month"} onClick={() => setScope("month")}>{fmt.monthShort(month)}</Chip>
      <Chip selected={scope === "all"} onClick={() => setScope("all")}>{t("emo.all")}</Chip>
    </ChipRow>
  );
  const eyebrow = scope === "recent" ? t("emo.y.eyeRecent", { n: days.length })
    : scope === "month" ? t("emo.y.eyeMonth", { m: fmt.monthShort(month), n: days.length }) : t("emo.y.eyeAll", { n: days.length });

  // ---- one feeling, opened: the days it showed up and what happened on them
  if (focus) {
    const catName = (c: string) => t(`cat.${categoryOf(c)}` as Key);
    const spendLabel = (e: EmotionDayFacts["expenses"][number]) => e.memo.trim() || catName(e.category);
    const common = input && facts ? commonOf(focusDates.slice(0, SHOWN_DAYS), input, facts, events, spendLabel) : [];
    const byDate = new Map((facts ?? []).map((f) => [f.date, f]));
    const commonText = (c: Common) => c.kind === "busy3" ? t("emo.y.cBusy3") : c.kind === "exercise" ? t("emo.y.cEx") : c.kind === "noExercise" ? t("emo.y.cNoEx")
      : c.kind === "unneeded" ? t("emo.y.cWs") : !("label" in c) ? "" : c.kind === "event" ? t("emo.y.cEvent", { x: c.label }) : t("emo.y.cSpend", { x: c.label });
    return (
      <div className="estats">
        <button type="button" className="emo-back" onClick={() => setFocus(null)}>‹ {t("emo.statsTab")}</button>
        <section className="emo-card emo-hero" style={css(tone(focus))}>
          <small className="emo-eyebrow">{eyebrow}</small>
          <p className="emo-big">{t("emo.y.detailBig", { a: adj(focus), n: focusDates.length })}</p>
          {common.length > 0 && (
            <ul className="emo-common">
              {common.map((c) => <li key={c.kind + ((c as { label?: string }).label ?? "")}><b>{commonText(c)}</b><span>{t("emo.y.kOfN", { k: c.k, n: c.n })}</span></li>)}
            </ul>
          )}
        </section>
        {shown.map((d) => {
          const f = byDate.get(d), ids = days.find((x) => x.date === d)?.ids ?? [];
          const evs = events && d >= evFrom ? events.get(d) ?? [] : null;
          return (
            <article key={d} className="emo-day">
              <header>
                <b>{fmt.monthDay(d)} {fmt.weekdayLong(dow(d))}</b>
                <span>{ids.map((id) => <i key={id} style={css(toneOfWord(id))}>{wordText(id, lang)}</i>)}</span>
              </header>
              {f?.line && <p className="emo-line">{f.line}</p>}
              <dl>
                {evs && <div><dt>{t("emo.y.rEv")}</dt><dd>{evs.length ? evs.map((x, i) => <span key={i} className="tag">{x}</span>) : <span className="muted">{t("emo.y.none")}</span>}</dd></div>}
                {f && <div><dt>{t("emo.y.rSp")}</dt><dd>{f.expenses.length ? f.expenses.map((e) => `${spendLabel(e)} ${fmt.money(e.amount)}`).join(", ") : <span className="muted">{t("emo.y.none")}</span>}</dd></div>}
                {f && <div><dt>{t("emo.y.rWo")}</dt><dd>{f.workouts.length ? f.workouts.map((w) => `${t(`wo.k.${w.kind}` as Key)} ${t("foc.min", { m: w.minutes })}`).join(", ") : <span className="muted">{t("emo.y.none")}</span>}</dd></div>}
              </dl>
            </article>
          );
        })}
        {focusDates.length > SHOWN_DAYS && <small className="muted estats-foot">{t("emo.y.recent", { n: SHOWN_DAYS })}</small>}
      </div>
    );
  }

  // ---- the overview
  const top = fams[0]?.family ?? null;
  const enough = days.length >= MIN_PORTRAIT_DAYS && !!top;
  const count = new Map<string, number>();
  for (const d of days) for (const id of d.ids) count.set(id, (count.get(id) ?? 0) + 1);
  const words = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const heavy = top ? isHeavy(top) : false;
  const others = fams.slice(1).filter((f) => f.dates.length >= 2 && (!heavy || !isHeavy(f.family))).slice(0, 2);
  const also = others.length === 0 ? null
    : others.length === 1 ? t(heavy ? "emo.y.yet1" : "emo.y.also1", { a: adj(others[0].family), n: others[0].dates.length })
    : t(heavy ? "emo.y.yet2" : "emo.y.also2", { a: adj(others[0].family), n: others[0].dates.length, b: adj(others[1].family), k: others[1].dates.length });
  const big = !top ? "" : scope === "recent" ? t("emo.y.bigRecent", { a: adj(top) }) : scope === "month" ? t("emo.y.bigMonth", { m: fmt.monthShort(month), a: adj(top) }) : t("emo.y.bigAll", { a: adj(top) });
  const pairs = pairsOf(days);
  const whys = input ? fams.slice(0, 2).flatMap((f) => whyOf(days, f.family, input)).sort((a, b) => b.strength - a.strength).slice(0, 3) : null;

  const mon = monthSummary(data, month);
  const saveCard = async () => {
    const p = mon.portrait;
    try { await Promise.all([document.fonts.load('700 48px "Dunggeun"'), document.fonts.load('700 48px "AchieveeMark"')]); } catch { /* the card falls back to system fonts */ }
    const canvas = document.createElement("canvas");
    drawMonthCard(canvas, {
      brand: "Achievee", month: fmt.monthYear(mon.month), heading: month === thisMonth ? t("emo.mTitle") : t("emo.mTitleOf", { m: fmt.monthYear(month) }),
      familyLabel: t("emo.cardFamily"), family: familyById(p.topFamily ?? "")?.[lang] ?? "",
      wordsLabel: t("emo.cardWords"), words: p.topWords.map((id) => wordText(id, lang)),
      lean: { pleasant: p.pleasant, unpleasant: p.unpleasant, between: p.between },
      leanLabels: [t("emo.cardPos"), t("emo.cardNeg"), t("emo.cardMid")],
      extra: mon.newWords.length > 0 && data.some((d) => d.date < mon.month) ? [t("emo.mNew", { w: mon.newWords.slice(0, 5).map((id) => wordText(id, lang)).join(", ") })] : [],
      footer: "achievee.space",
    });
    await shareCard(canvas, `achievee-${mon.month}`);
  };

  const whyRow = (w: Why) => {
    const a = adj(w.family);
    if (w.kind === "busy") {
      const max = Math.max(w.withAvg, w.otherAvg, 1);
      return (
        <div className="emo-why" key={w.kind + w.family} style={css(tone(w.family))}>
          <p>{t(w.more ? "emo.y.busyMore" : "emo.y.busyLess", { a })}</p>
          <div className="emo-cmp">
            <span>{t("emo.y.thoseDays", { a })}</span><i style={{ width: `${(w.withAvg / max) * 100}%` }} /><b>{t("emo.y.perDay", { x: w.withAvg })}</b>
            <span>{t("emo.y.otherDays")}</span><i className="o" style={{ width: `${(w.otherAvg / max) * 100}%` }} /><b>{t("emo.y.perDay", { x: w.otherAvg })}</b>
          </div>
        </div>
      );
    }
    const ex = w.kind === "exercise";
    return (
      <div className="emo-why" key={w.kind + w.family} style={css(tone(w.family))}>
        <p>{t(ex ? (w.more ? "emo.y.exMore" : "emo.y.exLess") : (w.more ? "emo.y.wsMore" : "emo.y.wsLess"), { a })}</p>
        <div className="emo-cmp">
          <span>{t(ex ? "emo.y.exOn" : "emo.y.wsOn")}</span><i style={{ width: `${(w.withK / w.withN) * 100}%` }} /><b>{t("emo.y.kOfN", { k: w.withK, n: w.withN })}</b>
          <span>{t(ex ? "emo.y.exOff" : "emo.y.wsOff")}</span><i className="o" style={{ width: `${(w.otherK / w.otherN) * 100}%` }} /><b>{t("emo.y.kOfN", { k: w.otherK, n: w.otherN })}</b>
        </div>
      </div>
    );
  };

  return (
    <div className="estats">
      {scopeChips}

      <section className="emo-card emo-hero" style={css(tone(top))}>
        <small className="emo-eyebrow">{eyebrow}</small>
        {days.length === 0 ? <p className="muted">{t("emo.y.emptyScope")}</p> : !enough ? <p className="muted">{t("emo.hFew", { n: days.length, m: MIN_PORTRAIT_DAYS })}</p> : (
          <>
            <p className="emo-big">{big}</p>
            <div className="emo-words">
              {words.map(([id, n]) => <span key={id} style={css(toneOfWord(id))}>{wordText(id, lang)}<em>{n}</em></span>)}
            </div>
            {also && <p className="emo-soft">{also}</p>}
            {scope === "month" && mon.days >= MIN_PORTRAIT_DAYS && <div className="emo-foot"><Button type="button" size="sm" variant="ghost" onClick={saveCard}>{t("emo.shareBtn")}</Button></div>}
          </>
        )}
      </section>

      {enough && pairs.length > 0 && (
        <section className="emo-card emo-c-pairs" style={css("var(--c5)")}>
          <h3>{t("emo.y.pairs")}</h3>
          <ul className="emo-pairs">
            {pairs.map((p) => (
              <li key={p.a + p.b}>
                <b style={css(toneOfWord(p.a))}>{wordText(p.a, lang)}</b><span>+</span><b style={css(toneOfWord(p.b))}>{wordText(p.b, lang)}</b>
                <em>{t("emo.y.nDays", { n: p.days })}</em>
              </li>
            ))}
          </ul>
        </section>
      )}

      {enough && whys && (
        <section className="emo-card emo-c-why" style={css("var(--c3)")}>
          <h3>{t("emo.y.why")}</h3>
          {whys.length ? <div className="emo-whys">{whys.map(whyRow)}</div> : <p className="emo-soft">{t("emo.y.whyNone")}</p>}
          <small className="muted">{t("emo.cNote")}</small>
        </section>
      )}

      {enough && (
        <section className="emo-card emo-c-days" style={css("var(--c2)")}>
          <h3>{t("emo.y.days")}</h3>
          <p className="emo-soft">{t("emo.y.daysHint")}</p>
          <div className="emo-pick">
            {fams.slice(0, 6).map((f) => (
              <button type="button" key={f.family} style={css(tone(f.family))} onClick={() => { setFocus(f.family); window.scrollTo?.({ top: 0 }); }}>
                {familyById(f.family)?.[lang]}<small>{t("emo.y.nDays", { n: f.dates.length })}</small>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
