"use client";
import { useEffect, useState, type ReactNode } from "react";
import { clearPersistedCache } from "./useApi";
import { signIn } from "next-auth/react";
import { GOOGLE_HL, type Key } from "@/lib/i18n";
import Footer from "./Footer";
import GoogleG from "./GoogleG";
import Icon, { type IconName } from "./Icon";
import Logo from "./Logo";
import { PETALS } from "./EmoFlower";
import { useI18n } from "./I18n";
import "./landing.css";

const LANDING_BG = "#fbf7f3"; // the page colour: the phone's status bar takes it, so the top of the page does not start with a black strip

type Shot = "home" | "quick" | "sched" | "money" | "week" | "emo" | "stats";
const ALT: Record<Shot, Key> = {
  home: "land.alt.home", quick: "land.alt.quick", sched: "land.alt.sched", money: "land.alt.money",
  week: "land.alt.week", emo: "land.alt.emo", stats: "land.alt.stats",
};

/** The real app, taken with sample data (Korean for Korean, English for everyone else), in a plain window frame. */
function AppShot({ shot, eager }: { shot: Shot; eager?: boolean }) {
  const { t, locale } = useI18n();
  return (
    <div className="ld-win">
      <div className="ld-win-bar" aria-hidden="true"><i /><i /><i /></div>
      <div className="ld-win-img">
        <img src={`/landing/${shot}-${locale === "ko" ? "ko" : "en"}.webp`} alt={t(ALT[shot])} width={2000} height={1250}
          loading={eager ? "eager" : "lazy"} decoding="async" fetchPriority={eager ? "high" : undefined} />
      </div>
    </div>
  );
}

/** The logo's flower, scattered as decoration in the pastel feeling colours. */
function Petal({ c, size, x, y, r = 0, o = 1, keep }: { c: number; size: number; x: string; y: string; r?: number; o?: number; keep?: boolean }) {
  return (
    <svg className={keep ? "ld-petal keep" : "ld-petal"} style={{ left: x, top: y, width: size, height: size, rotate: `${r}deg`, opacity: o, ["--c" as string]: `var(--land-c${c})` }} viewBox="0 0 44 44" aria-hidden="true">
      {PETALS.map(([px, py], i) => <circle key={i} cx={px} cy={py} r="7.5" />)}<circle cx="22" cy="22" r="11" />
    </svg>
  );
}

const PARTS: [IconName, Key][] = [["book", "land.i.diary"], ["calendar", "land.i.sched"], ["check", "land.i.todo"], ["wallet", "land.i.money"], ["activity", "land.i.wo"]];
const BACK: [Shot, Key][] = [["week", "wk.tab"], ["emo", "emo.statsTab"], ["stats", "nav.stats"]];

export default function Landing() {
  const { t, locale } = useI18n();
  const go = () => signIn("google", undefined, { hl: GOOGLE_HL[locale] });
  const gbtn = <button type="button" className="ld-gbtn" onClick={go}><GoogleG size={18} />{t("login.cta")}</button>;
  const [back, setBack] = useState<Shot>("week");

  // signed out: drop the schedule kept for quick launches, so the next account never sees it
  useEffect(() => { clearPersistedCache(); }, []);
  // the page is light (cream), so the browser chrome around it must be too; the app's own dark/light colours come back when leaving
  useEffect(() => {
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    const before = metas.map((m) => m.content);
    metas.forEach((m) => { m.content = LANDING_BG; });
    return () => metas.forEach((m, i) => { m.content = before[i]; });
  }, []);

  const panel = (id: string, tone: string, k: Key, title: Key, desc: Key, stage: ReactNode) => (
    <section id={id} className={`ld-panel ${tone}`} aria-labelledby={`${id}-t`}>
      <div className="ld-copy">
        <small>{t(k)}</small>
        <h2 id={`${id}-t`}>{t(title)}</h2>
        <p>{t(desc)}</p>
      </div>
      <div className="ld-stage">{stage}</div>
    </section>
  );

  return (
    <div className="land">
      <section className="ld-hero" aria-labelledby="ld-hero-title">
        <nav className="ld-nav" aria-label="Achievee">
          <span className="ld-brand"><Logo height={22} /></span>
          <span className="ld-links">
            <a href="#ld-ai">{t("land.ai.k")}</a><a href="#ld-sc">{t("land.sc.k")}</a><a href="#ld-mo">{t("land.mo.k")}</a><a href="#ld-bk">{t("land.bk.k")}</a>
          </span>
          <button type="button" className="ld-login" onClick={go}>{t("land.nav.login")}</button>
          <button type="button" className="ld-start" onClick={go}>{t("land.nav.start")}</button>
        </nav>
        <Petal c={4} size={260} x="-5%" y="13%" r={10} o={0.55} keep />
        <Petal c={5} size={90} x="17%" y="27%" r={15} o={0.5} />
        <Petal c={6} size={120} x="6%" y="45%" o={0.6} />
        <Petal c={2} size={150} x="85%" y="10%" r={-8} o={0.75} keep />
        <Petal c={1} size={70} x="78%" y="28%" o={0.7} />
        <Petal c={3} size={200} x="86%" y="35%" r={20} o={0.55} />
        <div className="ld-hero-copy">
          <h1 id="ld-hero-title">{t("land.h.title")}</h1>
          <p>{t("land.h.sub")}</p>
          {gbtn}
        </div>
        <div className="ld-stage"><AppShot shot="home" eager /></div>
      </section>

      <section className="ld-all" aria-labelledby="ld-all-t">
        <h2 id="ld-all-t">{t("land.all")}</h2>
        <ul>{PARTS.map(([icon, k]) => <li key={k}><Icon name={icon} size={28} />{t(k)}</li>)}</ul>
      </section>

      {panel("ld-ai", "blue", "land.ai.k", "land.ai.t", "land.ai.d", <>
        <div className="ld-say" aria-hidden="true">{t("land.ai.say")}</div>
        <AppShot shot="quick" />
      </>)}
      {panel("ld-sc", "lav", "land.sc.k", "land.sc.t", "land.sc.d", <AppShot shot="sched" />)}
      {panel("ld-mo", "peach", "land.mo.k", "land.mo.t", "land.mo.d", <AppShot shot="money" />)}
      {panel("ld-bk", "green", "land.bk.k", "land.bk.t", "land.bk.d", <>
        <div className="ld-tabs" role="group" aria-label={t("land.bk.k")}>
          {BACK.map(([s, k]) => <button key={s} type="button" aria-pressed={back === s} onClick={() => setBack(s)}>{t(k)}</button>)}
        </div>
        <AppShot shot={back} />
      </>)}

      <section id="privacy" className="ld-trust" aria-label={t("legal.privacy")}>
        {([["land.tr.1t", "land.tr.1d"], ["land.tr.2t", "land.tr.2d"], ["land.tr.3t", "land.tr.3d"]] as const).map(([h, d]) => (
          <div key={h}><b>{t(h)}</b><p>{t(d)}</p></div>
        ))}
      </section>

      <section className="ld-end" aria-labelledby="ld-end-title">
        <Petal c={6} size={90} x="10%" y="14%" o={0.55} />
        <Petal c={4} size={220} x="-3%" y="46%" r={10} o={0.5} keep />
        <Petal c={2} size={140} x="82%" y="10%" r={-8} o={0.7} keep />
        <Petal c={3} size={120} x="88%" y="60%" r={20} o={0.6} />
        <h2 id="ld-end-title">{t("land.end")}</h2>
        {gbtn}
      </section>

      <Footer theme={false} />
    </div>
  );
}
