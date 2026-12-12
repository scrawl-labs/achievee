"use client";
import { useEffect, useState } from "react";
import { clearPersistedCache } from "./useApi";
import { signIn } from "next-auth/react";
import { Button } from "@achievee/ui";
import { GOOGLE_HL, type Key } from "@/lib/i18n";
import { FAMILIES, WORDS, emoLang, suggestWords } from "@/lib/emotions";
import Blob from "./Blob";
import Footer from "./Footer";
import GoogleG from "./GoogleG";
import Logo from "./Logo";
import { useI18n } from "./I18n";
import "./landing.css";

const LANDING_BG = "#fbf7f3"; // the page colour: the phone's status bar takes it, so the top of the page does not start with a black strip

/*
 * The product shown as it really works, with sample data. They are decoration only (aria-hidden): nothing in them is a control.
 */

/** The emotion picker's own questions, answered one after another, ending on the words it really suggests for those answers. */
const ASKS: { q: Key; opts: Key[]; on: number }[] = [
  { q: "emo.q1", opts: ["emo.q1pos", "emo.q1neg", "emo.q1mixed"], on: 0 },
  { q: "emo.q2", opts: ["emo.q2self", "emo.q2other", "emo.q2situation"], on: 0 },
  { q: "emo.q3", opts: ["emo.q3high", "emo.q3low"], on: 1 },
];
const PICKED = suggestWords({ lean: "pos", focus: "self", energy: "low" }, 3);
const STEPS = ASKS.length + 1;

function FeelingFlow() {
  const { t, locale } = useI18n();
  const lang = emoLang(locale);
  const [at, setAt] = useState(STEPS - 1); // the server and reduced motion show the words; the walk-through starts once mounted
  const [paused, setPaused] = useState(false);
  const [still, setStill] = useState(true);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setStill(reduce);
    if (!reduce) setAt(0);
  }, []);
  useEffect(() => {
    if (still || paused) return;
    const id = window.setTimeout(() => setAt((a) => (a + 1) % STEPS), at === STEPS - 1 ? 4200 : 2400);
    return () => window.clearTimeout(id);
  }, [at, still, paused]);
  const ask = ASKS[at];
  return (
    <div className="ld-flow" aria-hidden="true" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="ld-flow-steps">{Array.from({ length: STEPS }, (_, i) => <i key={i} className={i <= at ? "on" : ""} />)}</div>
      {ask ? (
        <div className="ld-flow-body" key={at}>
          <b>{t(ask.q)}</b>
          <div className="ld-flow-opts">{ask.opts.map((o, i) => <span key={o} className={i === ask.on ? "on" : ""}>{t(o)}</span>)}</div>
        </div>
      ) : (
        <div className="ld-flow-body" key="words">
          <b>{t("land.h.words")}</b>
          <ul className="ld-flow-words">
            {PICKED.map((w, i) => <li key={w.id} className={i === 0 ? "on" : ""}><b>{w[lang][0]}</b><small>{w[lang][1]}</small></li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

function QuickMock() {
  const { t } = useI18n();
  const rows: [string, Key, string, string][] = [
    ["exp", "cal.spent", t("land.ai.lunch"), t("land.ai.amt")],
    ["wo", "gr.m.workouts", t("wo.k.gym"), t("foc.min", { m: 60 })],
    ["ev", "nav.google", t("land.ai.dentist"), t("land.ai.when")],
  ];
  return (
    <div className="ld-card ld-quick" aria-hidden="true">
      <div className="ld-say">{t("land.ai.say")}</div>
      <div className="ld-reads">
        {rows.map(([k, label, what, value]) => <div key={k}><span className={`ld-k ld-k-${k}`}>{t(label)}</span><b>{what}</b><em>{value}</em></div>)}
      </div>
      <div className="ld-save">{t("qa.saveN", { n: 3 })}</div>
    </div>
  );
}

function GrowthMock() {
  const { t, locale } = useI18n();
  const lang = emoLang(locale);
  const month = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  const bars = [18, 22, 20, 27, 31, 36];
  const fams: [string, number, number][] = [["calm", 64, 3], ["joy", 48, 2], ["weary", 30, 5]];
  return (
    <div className="ld-card ld-growth" aria-hidden="true">
      <div>
        <small>{t("gr.m.todos")}</small>
        <b>{t("gr.u.n", { n: 48 })} <i>{t("gr.vsUp", { v: 12 })}</i></b>
        <div className="ld-bars">{bars.map((h, i) => <span key={i} style={{ height: h * 1.6 }} className={i === bars.length - 1 ? "on" : ""} />)}</div>
        <div className="ld-months">{bars.map((_, i) => <span key={i}>{month.format(Date.UTC(2026, 5 + i, 1))}</span>)}</div>
      </div>
      <div className="ld-fams">
        <small>{t("land.st.fams")}</small>
        {fams.map(([id, w, c]) => (
          <div key={id}><span>{FAMILIES.find((f) => f.id === id)?.[lang] ?? id}</span><i><u style={{ width: `${w}%`, background: `var(--c${c})` }} /></i></div>
        ))}
      </div>
    </div>
  );
}

const MON = [1, 2, 3, 4, 5, 6, 0];
// A made-up month of flowers (level 0..4, tasks done), Monday first; the last week is still to come.
const MONTH: [number, number][] = [
  [0, 0], [2, 2], [3, 4], [4, 5], [1, 2], [0, 0], [0, 0],
  [3, 3], [4, 5], [4, 6], [3, 4], [4, 5], [2, 3], [0, 0],
  [4, 5], [3, 4], [4, 6], [4, 5], [2, 3], [1, 1], [0, 0],
  [2, 3], [4, 5], [3, 3],
];

function MonthMock() {
  const { fmt } = useI18n();
  return (
    <div className="ld-card ld-month" aria-hidden="true">
      <h4>{fmt.monthYear("2026-11")}</h4>
      <div className="ld-month-head">{MON.map((d) => <span key={d}>{fmt.weekdayShort(d)}</span>)}</div>
      <div className="ld-month-grid">{MONTH.map(([lv, n], i) => <span key={i}><Blob level={lv} label={lv ? n : ""} /></span>)}</div>
    </div>
  );
}

export default function Landing() {
  const { t, locale } = useI18n();
  const go = () => signIn("google", undefined, { hl: GOOGLE_HL[locale] });
  const gbtn = <Button className="gbtn" onClick={go}><GoogleG size={18} />{t("login.cta")}</Button>;

  // signed out: drop the schedule kept for quick launches, so the next account never sees it
  useEffect(() => { clearPersistedCache(); }, []);
  // the page is light (cream), so the browser chrome around it must be too; the app's own dark/light colours come back when leaving
  useEffect(() => {
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    const before = metas.map((m) => m.content);
    metas.forEach((m) => { m.content = LANDING_BG; });
    return () => metas.forEach((m, i) => { m.content = before[i]; });
  }, []);

  return (
    <div className="land">
      <header className="ld-nav">
        <div className="brand"><Logo height={26} /></div>
        <button type="button" className="ld-login" onClick={go}>{t("land.nav.login")}</button>
      </header>

      <section className="ld-hero" aria-labelledby="ld-hero-title">
        <div>
          <h1 id="ld-hero-title">{t("land.h.title")}</h1>
          <p>{t("land.h.sub", { n: WORDS.length })}</p>
          <div className="ld-actions">{gbtn}</div>
        </div>
        <div className="ld-stage end"><FeelingFlow /></div>
      </section>

      <section className="ld-row flip" aria-labelledby="ld-ai-title">
        <div>
          <h2 id="ld-ai-title">{t("land.ai.t")}</h2>
          <p>{t("land.ai.d")}</p>
        </div>
        <div className="ld-stage"><QuickMock /></div>
      </section>

      <section className="ld-row" aria-labelledby="ld-st-title">
        <div>
          <h2 id="ld-st-title">{t("land.st.t")}</h2>
          <p>{t("land.st.d")}</p>
        </div>
        <div className="ld-stage end"><GrowthMock /></div>
      </section>

      <section className="ld-also">
        <p>{t("land.also")}</p>
        <MonthMock />
      </section>

      <section id="privacy" className="ld-trust">
        <p>{t("land.trust")} <a href="/privacy">{t("legal.privacy")}</a></p>
      </section>

      <section className="ld-end" aria-labelledby="ld-end-title">
        <h2 id="ld-end-title">{t("land.end")}</h2>
        {gbtn}
      </section>

      <Footer theme={false} />
    </div>
  );
}
