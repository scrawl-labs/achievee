"use client";
import type { Key } from "@/lib/i18n";
import { type Growth, type Metric } from "@/lib/growth";
import { monthEnd } from "@/lib/dates";
import { todayStr } from "@/lib/clientTime";
import { useI18n } from "./I18n";
import { useApi } from "./useApi";
import { LetterButton } from "./LetterEntry";

const SHOWN: Metric[] = ["todos", "workouts", "diary", "words", "goals", "saved"];
const OPTIONAL = new Set<Metric>(["goals", "saved"]); // shown only once there is something in them
const BAR = 44; // px, the tallest month
const SOFAR_ORDER: Metric[] = ["todos", "diary", "workouts", "words", "goals"];
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);

/**
 * "December me": the month next to the five before it. One sentence on what grew (never on what shrank), round
 * numbers reached this month, then a tile per thing done with a small six-month bar and the total so far.
 */
export default function GrowthView({ ym }: { ym: string }) {
  const { t, fmt } = useI18n();
  const g = useApi<Growth>(`/api/growth?ym=${ym}`).data;
  if (!g || g.ym !== ym) return <section className="gr gr-loading" aria-busy="true" />;

  const cur = g.months[g.months.length - 1];
  const value = (m: Metric, n: number) => m === "saved" ? fmt.money(n) : t(m === "workouts" ? "gr.u.times" : m === "diary" ? "gr.u.days" : "gr.u.n", { n });
  const empty = SHOWN.every((m) => g.total[m] === 0);

  let headline: string;
  if (empty) headline = t("gr.empty");
  else if (g.grew.length) {
    const top = g.grew[0];
    headline = t(`gr.up.${top.metric}` as Key, { n: top.diff, m: fmt.money(top.diff) });
  } else {
    const m = SOFAR_ORDER.find((k) => g.total[k] > 0) ?? "todos";
    headline = t(`gr.sofar.${m}` as Key, { n: g.total[m] });
  }
  const today = todayStr();
  const days = g.since ? daysBetween(g.since, ym >= today.slice(0, 7) ? today : monthEnd(`${ym}-01`)) + 1 : 0; // counting the first day
  const tiles = SHOWN.filter((m) => !OPTIONAL.has(m) || g.total[m] > 0);
  const hours = (min: number) => (min >= 60 ? t("foc.dur", { h: Math.floor(min / 60), m: min % 60 }) : t("foc.min", { m: min }));

  return (
    <section className="gr" aria-label={t("gr.title", { m: fmt.month(ym) })}>
      <header className="gr-head">
        <small>{t("gr.title", { m: fmt.month(ym) })}</small>
        <h2>{headline}</h2>
        {g.milestones.length > 0 && (
          <ul className="gr-miles">
            {g.milestones.map(({ metric, at }) => <li key={metric}>{t(`gr.mile.${metric}` as Key, { n: at })}</li>)}
          </ul>
        )}
        {!empty && <LetterButton ym={ym} />}
      </header>

      {!empty && (
        <div className={`gr-tiles n${tiles.length}`}>
          {tiles.map((m) => {
            const max = Math.max(1, ...g.months.map((p) => p[m]));
            const prev = g.months[g.months.length - 2]?.[m] ?? 0;
            const up = cur[m] - prev;
            return (
              <div className="gr-tile" key={m}>
                <span className="gr-label">{t(`gr.m.${m}` as Key)}</span>
                <span className="gr-valrow"><b className="gr-val">{value(m, cur[m])}</b>{m === "workouts" && cur.minutes > 0 && <span className="gr-sub">{hours(cur.minutes)}</span>}</span>
                <span className="gr-delta">{up > 0 ? t("gr.vsUp", { v: m === "saved" ? fmt.money(up) : String(up) }) : " "}</span>
                <div className="gr-bars" aria-hidden="true">
                  {g.months.map((p, i) => (
                    <div key={p.ym} className={i === g.months.length - 1 ? "on" : ""}>
                      <i style={{ height: p[m] ? Math.max(4, Math.round((p[m] / max) * BAR)) : 2 }} />
                      <span>{fmt.monthShort(p.ym)}</span>
                    </div>
                  ))}
                </div>
                <span className="gr-total">{t("gr.total", { v: value(m, g.total[m]) })}</span>
              </div>
            );
          })}
        </div>
      )}

      {g.since && <p className="gr-since">{t("gr.since", { d: fmt.date(g.since), n: days })}</p>}
    </section>
  );
}
