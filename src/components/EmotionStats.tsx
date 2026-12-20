"use client";
import { Button, Chip, ChipRow } from "@achievee/ui";
import { useMemo, useState } from "react";
import { dow } from "@/lib/dates";
import { VALENCE, WORDS, emoLang, familyById, wordById, wordText } from "@/lib/emotions";
import { MIN_PORTRAIT_DAYS, monthSummary, portrait } from "@/lib/emotionContext";
import EmotionContext from "./EmotionContext";
import { todayStr } from "@/lib/clientTime";
import { drawMonthCard, shareCard } from "@/lib/monthCard";
import { useI18n } from "./I18n";
import { useApi } from "./useApi";

type Day = { date: string; mood: string | null; ids: string[] };
const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];
const monIdx = (date: string) => (dow(date) + 6) % 7; // Monday = 0
const MIN_WEEKDAY = 3;   // days a weekday needs before its feel is shown (same rule as the portrait)
const MIN_PEAK = 3;      // uses a word needs before "it often comes on X" means anything
/** one soft colour per family: warm for the light ones, cool for the heavy ones */
const TONE: Record<string, string> = {
  joy: "var(--c2)", calm: "var(--c3)", warm: "var(--c1)", moved: "var(--c4)", surprise: "var(--c2)",
  sad: "var(--c6)", hurt: "var(--c6)", lonely: "var(--c6)", weary: "var(--c6)",
  anx: "var(--c5)", mixed: "var(--c5)", envy: "var(--c5)", shame: "var(--c4)", anger: "var(--c1)",
};
const tone = (fam?: string) => (fam && TONE[fam]) || "var(--c5)";

/** "My emotions": the shape of a month (or of everything so far), told gently from your own diary words. */
export default function EmotionStats({ ym, onDict }: { ym?: string; onDict?: () => void }) {
  const { t, fmt, locale } = useI18n();
  const lang = emoLang(locale);
  const { data } = useApi<Day[]>("/api/emotions?days=1");
  const [all, setAll] = useState(false);

  // the month picked with the date controls (this month by default)
  const thisMonth = todayStr().slice(0, 7), month = ym ?? thisMonth;
  const days = useMemo(() => (data ?? []).filter((d) => all || d.date.startsWith(month)), [data, all, month]);

  const s = useMemo(() => {
    const count = new Map<string, number>(), byWeekday = new Map<string, number[]>(), pairs = new Map<string, number>();
    const fam = new Map<string, number>();
    const wd = Array.from({ length: 7 }, () => ({ sum: 0, n: 0 }));
    for (const d of days) {
      const i = monIdx(d.date);
      for (const id of d.ids) {
        count.set(id, (count.get(id) ?? 0) + 1);
        (byWeekday.get(id) ?? byWeekday.set(id, Array(7).fill(0)).get(id)!)[i]++;
        const f = wordById(id)?.family;
        if (f) fam.set(f, (fam.get(f) ?? 0) + 1);
      }
      if (d.ids.length) { wd[i].sum += d.ids.reduce((a, id) => a + (VALENCE[id] ?? 0), 0) / d.ids.length; wd[i].n++; }
      const ids = [...d.ids].sort();
      for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) pairs.set(`${ids[a]}|${ids[b]}`, (pairs.get(`${ids[a]}|${ids[b]}`) ?? 0) + 1);
    }
    const words = [...count.entries()].sort((a, b) => b[1] - a[1]);
    const families = [...fam.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, n]) => ({
      id, n, words: words.filter(([w]) => wordById(w)?.family === id).slice(0, 3),
    }));
    const peaks = words.slice(0, 5).filter(([, n]) => n >= MIN_PEAK).map(([id, n]) => {
      const w = byWeekday.get(id)!, best = Math.max(...w);
      return { id, n, day: MON_FIRST[w.indexOf(best)], hits: best };
    }).filter((p) => p.hits >= 2 && p.hits / p.n >= 0.3).slice(0, 2); // a weekday that holds a fair share, not one lonely hit
    const feel = wd.map((w) => (w.n >= MIN_WEEKDAY ? w.sum / w.n : null));
    const topPairs = [...pairs.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return { words, families, peaks, feel, topPairs };
  }, [days]);

  if (data && data.length === 0) return <p className="muted">{t("emo.statsEmpty")}</p>;
  if (!data) return null;

  const me = portrait(days);
  const mon = monthSummary(data, month);
  const vocab = new Set(data.flatMap((d) => d.ids)).size;
  const delta = !all && mon.prevPleasant !== null ? mon.portrait.pleasant - mon.prevPleasant : null;
  const drift = delta === null ? null : delta >= 10 ? t("emo.hUp") : delta <= -10 ? t("emo.hDown") : t("emo.hSame");
  const newWords = !all && data.some((d) => d.date < month) ? mon.newWords : [];
  const enough = days.length >= MIN_PORTRAIT_DAYS && !!me.topFamily;
  const famMax = s.families[0]?.n ?? 1;
  const shown = s.feel.filter((v) => v !== null).length;
  // lightest / heaviest from the very circles on screen, so the sentence never disagrees with the colours
  const known = s.feel.map((v, i) => ({ v, d: MON_FIRST[i] })).filter((x): x is { v: number; d: number } => x.v !== null);
  const hi = known.length >= 2 ? known.reduce((a, b) => (b.v > a.v ? b : a)) : null;
  const lo = known.length >= 2 ? known.reduce((a, b) => (b.v < a.v ? b : a)) : null;
  const spread = hi && lo && hi.v - lo.v >= 0.3 ? { hi: hi.d, lo: lo.d } : null;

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
      extra: [...(drift ? [drift] : []), ...(newWords.length ? [t("emo.mNew", { w: newWords.slice(0, 5).map((id) => wordText(id, lang)).join(", ") })] : [])],
      footer: "achievee.space",
    });
    await shareCard(canvas, `achievee-${mon.month}`);
  };

  const lean = [
    { k: "pos", v: me.pleasant, label: t("emo.cardPos") },
    { k: "mid", v: me.between, label: t("emo.cardMid") },
    { k: "neg", v: me.unpleasant, label: t("emo.cardNeg") },
  ].filter((x) => x.v > 0);

  return (
    <div className="estats">
      <ChipRow className="emo-scope" role="group">
        <Chip selected={!all} onClick={() => setAll(false)}>{fmt.monthShort(month)}</Chip>
        <Chip selected={all} onClick={() => setAll(true)}>{t("emo.all")}</Chip>
      </ChipRow>

      <section className="emo-hero" style={{ ["--tone" as string]: tone(me.topFamily ?? undefined) }}>
        <small className="emo-eyebrow">{t("emo.hDays", { n: days.length })}</small>
        {enough ? (
          <>
            <div className="emo-top">
              <small>{t("emo.hTop")}</small>
              <b>{familyById(me.topFamily!)?.[lang]}</b>
            </div>
            <div className="emo-words">
              {s.words.slice(0, 5).map(([id, n]) => (
                <span key={id} style={{ ["--tone" as string]: tone(wordById(id)?.family) }}>{wordText(id, lang)}<em>{n}</em></span>
              ))}
            </div>
            <div className="emo-lean" role="img" aria-label={lean.map((x) => `${x.label} ${x.v}%`).join(", ")}>
              <div>{lean.map((x) => <i key={x.k} className={x.k} style={{ flexGrow: x.v }} />)}</div>
              <p>{lean.map((x) => <span key={x.k} className={x.k}>{x.label} {x.v}%</span>)}</p>
            </div>
            {(drift || newWords.length > 0) && (
              <ul className="emo-notes">
                {drift && <li>{drift}</li>}
                {newWords.length > 0 && <li>{t("emo.mNew", { w: newWords.slice(0, 5).map((id) => wordText(id, lang)).join(", ") })}</li>}
              </ul>
            )}
          </>
        ) : (
          <p className="muted">{t("emo.hFew", { n: days.length, m: MIN_PORTRAIT_DAYS })}</p>
        )}
        <div className="emo-foot">
          <div className="emo-vocab"><span>{t("emo.hVocab", { n: vocab, total: WORDS.length })}</span>{onDict && <button type="button" className="link" onClick={onDict}>{t("emo.dictLink")}</button>}</div>
          {enough && !all && mon.days >= MIN_PORTRAIT_DAYS && <Button type="button" size="sm" variant="ghost" onClick={saveCard}>{t("emo.shareBtn")}</Button>}
        </div>
      </section>

      <div className="emo-bento">
      {enough && (
        <section className="emo-card" style={{ ["--tone" as string]: "var(--c5)" }}>
          <h3>{t("emo.fTitle")}</h3>
          <div className="emo-fams">
            {s.families.map((f) => (
              <div key={f.id} className="emo-fam" style={{ ["--tone" as string]: tone(f.id) }}>
                <b>{familyById(f.id)?.[lang]}</b>
                <div className="bar"><i style={{ width: `${(f.n / famMax) * 100}%` }} /></div>
                <em>{f.n}</em>
                <small>{f.words.map(([id, n]) => <span key={id}>{wordText(id, lang)}<em>{n}</em></span>)}</small>
              </div>
            ))}
          </div>
        </section>
      )}

      {enough && (
        <section className="emo-card" style={{ ["--tone" as string]: "var(--c6)" }}>
          <h3>{t("emo.wTitle")}</h3>
          <div className="emo-week">
            {MON_FIRST.map((d, i) => {
              const v = s.feel[i];
              // valence −2..2: lighter days grow warmer, heavier days grow bluer, a balanced day stays pale
              const fill = v === null ? undefined : `color-mix(in oklab, ${v >= 0 ? "var(--c2)" : "var(--c6)"} ${Math.round(25 + Math.min(Math.abs(v) / 1.5, 1) * 75)}%, var(--surface-2))`;
              return (
                <div key={d} className={v === null ? "none" : ""}>
                  <i style={fill ? { background: fill } : undefined} />
                  <small>{fmt.weekdayShort(d)}</small>
                </div>
              );
            })}
          </div>
          <p className="emo-legend"><span className="h">{t("emo.wHeavy")}</span><span className="l">{t("emo.wLight")}</span></p>
          {spread
            ? <p>{t("emo.wLine", { a: fmt.weekdayLong(spread.hi), b: fmt.weekdayLong(spread.lo) })}</p>
            : shown < 7 && <p className="muted">{t("emo.wFew", { n: MIN_WEEKDAY })}</p>}
          {s.peaks.length > 0 && (
            <ul className="emo-notes">
              {s.peaks.map((p) => <li key={p.id}>{t("emo.wPeak", { w: wordText(p.id, lang), d: fmt.weekdayLong(p.day) })}</li>)}
            </ul>
          )}
        </section>
      )}

      {s.topPairs.length > 0 && (
        <section className="emo-card" style={{ ["--tone" as string]: "var(--c4)" }}>
          <h3>{t("emo.statsPairs")}</h3>
          <div className="emo-pairs">
            {s.topPairs.map(([k, n]) => {
              const [a, b] = k.split("|");
              return (
                <span key={k}>
                  <b style={{ ["--tone" as string]: tone(wordById(a)?.family) }}>{wordText(a, lang)}</b>+
                  <b style={{ ["--tone" as string]: tone(wordById(b)?.family) }}>{wordText(b, lang)}</b>
                  <em>×{n}</em>
                </span>
              );
            })}
          </div>
        </section>
      )}
      <div className="emo-card emo-ctx" style={{ ["--tone" as string]: "var(--c3)" }}><EmotionContext /></div>
      </div>
      <small className="muted estats-foot">{t("emo.statsMin")}</small>
    </div>
  );
}
