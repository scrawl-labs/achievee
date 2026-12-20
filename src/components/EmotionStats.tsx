"use client";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { addDays, dow } from "@/lib/dates";
import { emoLang, familyById, wordText } from "@/lib/emotions";
import { MIN_PORTRAIT_DAYS, monthSummary } from "@/lib/emotionContext";
import { EVENT_DAYS, eventWindows, factPages } from "@/lib/emotionLoad";
import { bloomOf, commonOf, familyAdj, groupByMain, mainFamily, whyOf, type Common, type EmotionDayFacts, type WhyInput } from "@/lib/emotionWhy";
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
const ALL_FIRST = 3;     // "all time": days shown per feeling before "more"
const ALL_STEP = 10;
const BLOOM_MONTHS = 12; // all time: months shown as flowers before "earlier"
/** one soft colour per family: warm for the light ones, cool for the heavy ones */
const TONE: Record<string, string> = {
  joy: "var(--c2)", calm: "var(--c3)", warm: "var(--c1)", moved: "var(--c4)", surprise: "var(--c2)",
  sad: "var(--c6)", hurt: "var(--c6)", lonely: "var(--c6)", weary: "var(--c6)",
  anx: "var(--c5)", mixed: "var(--c5)", envy: "var(--c5)", shame: "var(--c4)", anger: "var(--c1)",
};
/** the same tones, deep enough to read as text on a light background */
const INK: Record<string, string> = { "var(--c1)": "#c8582f", "var(--c2)": "#a8730c", "var(--c3)": "#23885a", "var(--c4)": "#c83a78", "var(--c5)": "#7a55d4", "var(--c6)": "#3567d0" };
const tone = (fam?: string | null) => (fam && TONE[fam]) || "var(--c5)";
const css = (v: string) => ({ ["--tone" as string]: v, ["--tone-ink" as string]: INK[v] ?? "inherit" });
const PETALS = [0, 1, 2, 3, 4, 5].map((i) => [22 + 11 * Math.cos((i * Math.PI) / 3), 22 + 11 * Math.sin((i * Math.PI) / 3)]);
const MARK = "\u0001";

/** A month as the logo's flower: six petals in its feelings' colours, its most frequent feeling in the centre. */
function Bloom({ petals, top, size = 52 }: { petals: string[] | null; top: string | null; size?: number }) {
  return (
    <svg className={top ? "emo-fl emo-bloom" : "emo-fl none"} width={size} height={size} viewBox="0 0 44 44" aria-hidden>
      {PETALS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="7.5" style={petals ? css(tone(petals[i])) : undefined} />)}
      <circle className="c" cx="22" cy="22" r="10" style={top ? css(tone(top)) : undefined} />
    </svg>
  );
}

/** Loads one URL and hands the answer up; one per piece, so the number of pieces can grow. */
function Load({ url, onData }: { url: string; onData: (url: string, data: unknown) => void }) {
  const { data } = useApi<unknown>(url);
  useEffect(() => { if (data !== undefined && data !== null) onData(url, data); }, [url, data, onData]);
  return null;
}

/** The logo's flower in one feeling's colour; an outline when there is no feeling that day. */
function Flower({ fam, size = 28 }: { fam: string | null; size?: number }) {
  return (
    <svg className={fam ? "emo-fl" : "emo-fl none"} style={fam ? css(tone(fam)) : undefined} width={size} height={size} viewBox="0 0 44 44" aria-hidden>
      {PETALS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="7.5" />)}<circle cx="22" cy="22" r="11" />
    </svg>
  );
}

/**
 * "My emotions": one sentence on what you have been feeling, a strip of days coloured by each day's main feeling,
 * then the days themselves under each feeling — the diary, what was on the calendar, workouts and spending — with a
 * line on what those days had in common. Nothing to open: it reads top to bottom.
 */
export default function EmotionStats({ ym }: { ym?: string; onDict?: () => void }) {
  const { t, fmt, locale } = useI18n();
  const lang = emoLang(locale);
  const today = todayStr(), thisMonth = today.slice(0, 7);
  const [scope, setScope] = useState<Scope>("recent");
  // a month picked from the all-time flowers; it gives way when the page's own month changes
  const [picked, setPicked] = useState<{ ym?: string; m: string } | null>(null);
  const [allMonths, setAllMonths] = useState(false);
  const month = picked && picked.ym === ym ? picked.m : ym ?? thisMonth;
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const [shownRare, setShownRare] = useState<ReadonlySet<string>>(new Set());
  const [extra, setExtra] = useState<Record<string, number>>({});

  const { data } = useApi<Day[]>("/api/emotions?days=1");
  const { data: ctx } = useApi<Ctx>(`/api/stats/emotion-context?today=${today}`);

  const [from, to] = scope === "recent" ? [addDays(today, -(RECENT_DAYS - 1)), addDays(today, 1)]
    : scope === "month" ? [`${month}-01`, `${addDays(`${month}-28`, 7).slice(0, 7)}-01`]
    : [data?.[0]?.date ?? today, addDays(today, 1)];
  const days = useMemo(() => (data ?? []).filter((d) => d.ids.length && d.date >= from && d.date < to), [data, from, to]);
  const idsOf = useMemo(() => new Map(days.map((d) => [d.date, d.ids])), [days]);

  const groups = useMemo(() => groupByMain(days), [days]);
  const shownOf = (g: { family: string; dates: string[] }) => scope === "all" ? g.dates.slice(0, ALL_FIRST + (extra[g.family] ?? 0)) : g.dates;

  // what happened on the shown days comes in pieces (see emotionLoad): diaries, workouts and spending by date lists,
  // events by fixed windows. "Busy" comparisons use one window: the period's own (or, for all time, the latest one).
  const [got, setGot] = useState<Record<string, unknown>>({});
  const onData = useCallback((u: string, d: unknown) => setGot((g) => (g[u] === d ? g : { ...g, [u]: d })), []);
  const tz = encodeURIComponent(browserTz());
  const evUrl = (w: { from: string; to: string }) => `/api/events?from=${w.from}&to=${w.to}&tz=${tz}`;
  const evTo = to < addDays(today, 1) ? to : addDays(today, 1);
  const evFrom = from > addDays(evTo, -EVENT_DAYS) ? from : addDays(evTo, -EVENT_DAYS);
  const windows = scope === "all" ? eventWindows(groups.flatMap(shownOf), today) : evFrom < evTo ? [{ from: evFrom, to: evTo }] : [];
  const factUrls = factPages(groups, scope === "all" ? { first: ALL_FIRST, step: ALL_STEP, extra } : null).map((xs) => `/api/emotions/days?dates=${xs.join(",")}`);
  const loaded = windows.filter((w) => Array.isArray(got[evUrl(w)]));
  const titlesOf = (evs: DayEvent[]) => {
    const m = new Map<string, string[]>();
    for (const e of evs) (m.get(e.date) ?? m.set(e.date, []).get(e.date)!).push(e.title);
    return m;
  };
  const events = loaded.length ? titlesOf(loaded.flatMap((w) => got[evUrl(w)] as DayEvent[])) : null;
  const evKnown = (d: string) => loaded.some((w) => d >= w.from && d < w.to);
  const base = windows[0] && Array.isArray(got[evUrl(windows[0])]) ? windows[0] : null;
  const input: WhyInput | null = ctx ? {
    exercise: new Set(ctx.exercise), unneeded: new Set(ctx.unneeded),
    busy: base ? new Map([...titlesOf(got[evUrl(base)] as DayEvent[])].map(([d, xs]) => [d, xs.length])) : null, busyFrom: base ? base.from : "",
  } : null;
  const facts = new Map(factUrls.flatMap((u) => (got[u] as EmotionDayFacts[] | undefined) ?? []).map((f) => [f.date, f]));
  const loaders = [...factUrls, ...windows.map(evUrl)].map((u) => <Load key={u} url={u} onData={onData} />);

  if (data && data.length === 0) return <p className="muted">{t("emo.statsEmpty")}</p>;
  if (!data) return null;

  const adj = (f: string) => familyAdj(f, lang);
  const top = groups[0]?.family ?? null;
  const enough = days.length >= MIN_PORTRAIT_DAYS && !!top;
  const lead = (() => {
    if (!top) return null;
    const s = scope === "recent" ? t("emo.y.bigRecent", { a: MARK }) : scope === "month" ? t("emo.y.bigMonth", { m: fmt.monthShort(month), a: MARK }) : t("emo.y.bigAll", { a: MARK });
    const [x, y = ""] = s.split(MARK);
    return <>{x}<em style={css(tone(top))}>{adj(top)}</em>{y}</>;
  })();

  // ---- the strip: two weeks, or the month's days; "all time" is too long for one
  const strip = scope === "recent" ? Array.from({ length: RECENT_DAYS }, (_, i) => addDays(today, i - (RECENT_DAYS - 1)))
    : scope === "month" ? Array.from({ length: 31 }, (_, i) => addDays(`${month}-01`, i)).filter((d) => d.startsWith(month)) : [];
  const jump = (d: string) => requestAnimationFrame(() => document.getElementById(`emo-${d}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));

  // ---- one line on what a feeling's days had in common: a comparison with the other days first, then a shared fact
  const stop = lang === "ja" || lang === "zh" ? "。" : ".";
  const catName = (c: string) => t(`cat.${categoryOf(c)}` as Key);
  const spendLabel = (e: EmotionDayFacts["expenses"][number]) => e.memo.trim() || catName(e.category);
  const noteOf = (fam: string, dates: string[]): string | null => {
    if (!input) return null;
    const a = adj(fam), out: string[] = [];
    const w = whyOf(days, fam, input)[0];
    if (w) out.push(w.kind === "busy" ? t("emo.g.busy", { a, x: w.withAvg, y: w.otherAvg })
      : t(w.kind === "exercise" ? (w.more ? "emo.y.exMore" : "emo.y.exLess") : (w.more ? "emo.y.wsMore" : "emo.y.wsLess"), { a }) + stop);
    const overlap = (c: Common) => !!w && ((w.kind === "busy" && c.kind === "busy3") || (w.kind === "exercise" && (c.kind === "exercise" || c.kind === "noExercise")) || (w.kind === "unneeded" && c.kind === "unneeded"));
    const c = commonOf(dates, input, [...facts.values()], events, spendLabel).find((x) => !overlap(x));
    if (c) {
      const x = c.kind === "busy3" ? t("emo.g.busy3") : c.kind === "exercise" ? t("emo.g.ex") : c.kind === "noExercise" ? t("emo.g.noEx") : c.kind === "unneeded" ? t("emo.g.ws")
        : !("label" in c) ? "" : c.kind === "event" ? t("emo.g.event", { e: c.label }) : t("emo.g.spend", { e: c.label });
      out.push(c.k === c.n ? t("emo.g.all", { n: c.n, x }) : t("emo.g.some", { k: c.k, n: c.n, x }));
    }
    return out.length ? out.join(" ") : null;
  };

  // ---- what else happened that day: events, workouts, spending — one line each, shown once the day is opened
  const meta = (d: string) => {
    const f = facts.get(d), lines: ReactNode[] = [];
    const evs = events && evKnown(d) ? events.get(d) ?? [] : null;
    if (evs) lines.push(evs.length === 0 ? t("emo.m.noEv") : <><b>{t("emo.m.ev", { n: evs.length })}</b> {evs.length > 1 ? t("emo.m.evMore", { x: evs[0] }) : evs[0]}</>);
    if (f) {
      lines.push(f.workouts.length ? f.workouts.slice(0, 2).map((w, i) => <span key={i}><b>{t(`wo.k.${w.kind}` as Key)}</b> {t("foc.min", { m: w.minutes })}</span>) : t("emo.m.noWo"));
      if (f.expenses.length) lines.push([...f.expenses].sort((a, b) => b.amount - a.amount).slice(0, 2).map((e, i) => <span key={i}><b>{spendLabel(e)}</b> {fmt.money(e.amount)}</span>));
    }
    return lines.length ? <div className="emo-meta">{lines.map((l, i) => <div key={i}>{l}</div>)}</div> : null;
  };

  const toggle = (d: string) => setUnfolded((s) => { const n = new Set(s); if (n.has(d)) n.delete(d); else n.add(d); return n; });
  /** the day's feeling words as quiet labels next to the date */
  const labels = (d: string) => (idsOf.get(d) ?? []).map((id) => <span key={id} className="emo-tag">{wordText(id, lang)}</span>);
  // folded: the diary runs on in three lines; opened: as written, with what else happened that day
  const entry = (d: string, withDate = true) => {
    const body = facts.get(d)?.body ?? "", open = unfolded.has(d);
    return (
      <article key={d} id={withDate ? `emo-${d}` : undefined} className="emo-e">
        <button type="button" aria-expanded={open} onClick={() => toggle(d)}>
          <span className="emo-e-d">{withDate && <b>{fmt.monthDay(d)} {fmt.weekdayLong(dow(d))}</b>}{labels(d)}</span>
          {body && <span className={open ? "emo-e-body" : "emo-e-body fold"}>{open ? body : body.replace(/\s*\n\s*/g, " ")}</span>}
        </button>
        {open && meta(d)}
      </article>
    );
  };
  // a feeling that came on one day only: one row; it opens to that day, which folds and unfolds like the others
  const rareRow = (g: { family: string; dates: string[] }) => {
    const d = g.dates[0], open = shownRare.has(d);
    return (
      <div key={d} id={`emo-${d}`} className="emo-r">
        <button type="button" aria-expanded={open} onClick={() => setShownRare((s) => { const n = new Set(s); if (n.has(d)) n.delete(d); else n.add(d); return n; })}>
          <Flower fam={g.family} size={18} /><b>{familyById(g.family)?.[lang]}</b><span>{fmt.monthDay(d)} {fmt.weekdayShort(dow(d))}</span><i aria-hidden>›</i>
        </button>
        {open && <div className="emo-r-body">{entry(d, false)}</div>}
      </div>
    );
  };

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
  const many = groups.filter((g) => g.dates.length > 1), rare = groups.filter((g) => g.dates.length === 1);
  const notes = many.map((g) => noteOf(g.family, g.dates));

  return (
    <div className="emo">
      {loaders}
      <div className="emo-side">
      <div className="emo-range" role="group">
        {([["recent", t("emo.y.scopeRecent")], ["month", fmt.monthShort(month)], ["all", t("emo.all")]] as const).map(([s, label]) => (
          <button key={s} type="button" aria-pressed={scope === s} onClick={() => { setScope(s); setExtra({}); }}>{label}</button>
        ))}
      </div>

      {days.length === 0 ? <p className="emo-sub">{t("emo.y.emptyScope")}</p>
        : enough ? <p className="emo-lead">{lead}</p> : <p className="emo-sub">{t("emo.hFew", { n: days.length, m: MIN_PORTRAIT_DAYS })}</p>}

      {strip.length > 0 && days.length > 0 && (
        <div className="emo-strip">
          {strip.map((d) => {
            const ids = idsOf.get(d), fam = ids ? mainFamily(ids) : null;
            const label = scope === "recent" ? (d === today ? t("common.today") : fmt.weekdayShort(dow(d))) : String(Number(d.slice(8)));
            const cls = d === today ? "today" : d > today ? "later" : undefined;
            return fam
              ? <button key={d} type="button" className={cls} onClick={() => { setShownRare((x) => new Set(x).add(d)); setUnfolded((x) => new Set(x).add(d)); jump(d); }} aria-label={`${fmt.monthDay(d)} ${familyById(fam)?.[lang] ?? ""}`}><Flower fam={fam} /><small>{label}</small></button>
              : <div key={d} className={cls}><Flower fam={null} /><small>{label}</small></div>;
          })}
        </div>
      )}
      {scope === "all" && days.length > 0 && (() => {
        const first = days[0].date.slice(0, 7), months: string[] = [];
        for (let m = thisMonth; m >= first; m = addDays(`${m}-01`, -1).slice(0, 7)) months.push(m);
        const shown = allMonths ? months : months.slice(0, BLOOM_MONTHS), years = new Set(months.map((m) => m.slice(0, 4))).size > 1;
        return (
          <>
            <p className="emo-sub">{t("emo.hDays", { n: days.length })}</p>
            <div className="emo-blooms">
              {shown.map((m, i) => {
                const b = bloomOf(days.filter((d) => d.date.startsWith(m)));
                const year = years && (i === 0 || m.slice(5) === "12") ? <small key={`y${m}`} className="emo-year">{t("emo.b.year", { y: m.slice(0, 4) })}</small> : null;
                const label = <><Bloom petals={b?.petals ?? null} top={b?.top ?? null} /><b>{fmt.monthShort(m)}</b><small>{b ? t("emo.y.nDays", { n: b.n }) : "–"}</small></>;
                return [year, b
                  ? <button key={m} type="button" onClick={() => { setPicked({ ym, m }); setScope("month"); window.scrollTo?.({ top: 0 }); }} aria-label={`${fmt.monthShort(m)} ${familyById(b.top)?.[lang] ?? ""}`}>{label}</button>
                  : <div key={m}>{label}</div>];
              })}
            </div>
            {!allMonths && months.length > BLOOM_MONTHS && <button type="button" className="emo-g-more" onClick={() => setAllMonths(true)}>{t("emo.b.earlier")}</button>}
          </>
        );
      })()}
      </div>

      <div className="emo-main">
      {many.map((g, i) => {
        const list = shownOf(g), rest = g.dates.length - list.length;
        return (
          <section key={g.family} className="emo-g">
            <header><Flower fam={g.family} size={22} /><h3>{familyById(g.family)?.[lang]}</h3><small>{t("emo.y.nDays", { n: g.dates.length })}</small></header>
            {notes[i] && <p className="emo-g-note">{notes[i]}</p>}
            {list.map((d) => entry(d))}
            {rest > 0 && <button type="button" className="emo-g-more" onClick={() => setExtra((x) => ({ ...x, [g.family]: (x[g.family] ?? 0) + ALL_STEP }))}>{t("emo.g.moreDays", { n: Math.min(rest, ALL_STEP) })}</button>}
          </section>
        );
      })}

      {rare.length > 0 && (
        <section className="emo-rare">
          {many.length > 0 && <h4>{t("emo.g.rare")}</h4>}
          {rare.map(rareRow)}
        </section>
      )}

      {days.length > 0 && (
        <footer className="emo-foot">
          {notes.some(Boolean) && <small>{t("emo.cNote")}</small>}
          {scope === "month" && mon.days >= MIN_PORTRAIT_DAYS && <button type="button" onClick={saveCard}>{t("emo.shareBtn")}</button>}
        </footer>
      )}
      </div>
    </div>
  );
}
