"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import type { Face } from "./MallowPhoto";
import { BEAD_COLOURS, Line, MallowPhoto, parse, startPlace, useTypewriter } from "./EmotionBuddy";
import type { MallowPlace } from "@/lib/mallowScene";
import { useI18n } from "./I18n";

type Load = { s: "loading" } | { s: "ok"; pages: string[] } | { s: "error" };
const FACES: Face[] = ["happy", "think", "happy", "joy", "think"]; // the last page is always "joy"
export const letterReadKey = (ym: string) => `achievee:letterRead:${ym}`;

/**
 * Mallow's monthly letter, on the same 3D stage as the question game: Mallow greets you, then reads the letter
 * one speech bubble at a time (tap to go on). The letter is fetched while the greeting plays.
 */
export default function MallowLetter({ ym, onClose }: { ym: string; onClose: () => void }) {
  const { t, fmt, locale } = useI18n();
  const { data: session } = useSession();
  const root = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<MallowPlace>("meadow");
  useEffect(() => { setPlace(startPlace()); }, []);
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const [load, setLoad] = useState<Load>({ s: "loading" });
  const [i, setI] = useState(0); // 0 is the greeting; 1.. are the letter's pages
  const [beat, setBeat] = useState(0);

  const req = useRef(0); // only the latest request's answer is shown
  const fetchLetter = useCallback(async () => {
    const id = ++req.current;
    setLoad({ s: "loading" });
    const ask = () => fetch("/api/letter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ym, locale }) });
    try {
      let res = await ask();
      // "busy": another request is writing this letter right now (or just did); wait, then it is there to read
      if (res.status === 429) { await new Promise((r) => setTimeout(r, 5500)); if (id !== req.current) return; res = await ask(); }
      const j = res.ok ? await res.json() : null;
      if (id !== req.current) return;
      setLoad(Array.isArray(j?.pages) && j.pages.length ? { s: "ok", pages: j.pages } : { s: "error" });
    } catch { if (id === req.current) setLoad({ s: "error" }); }
  }, [ym, locale]);
  useEffect(() => { void fetchLetter(); return () => { req.current++; }; }, [fetchLetter]);

  // take over the screen like the game: no page scroll, Esc closes, focus inside
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", onKey);
    root.current?.focus();
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, []);

  const raw = session?.user?.name?.trim() ?? "";
  const name = raw ? (/\s/.test(raw) && !/[぀-ヿ㐀-鿿가-힯]/.test(raw) ? raw.split(/\s+/)[0] : raw) : t("buddy.friend");
  const pages = load.s === "ok" ? load.pages : [];
  const last = pages.length; // index of the last page
  const waiting = i > 0 && load.s === "loading";
  const failed = i > 0 && load.s === "error";
  const line = i === 0 ? t("letter.hi", { name, m: fmt.month(ym) })
    : waiting ? t("letter.wait") : failed ? t("letter.fail") : pages[i - 1];
  const end = load.s === "ok" && i === last;
  const face: Face = i === 0 ? "happy" : waiting ? "think" : failed ? "sad" : end ? "joy" : FACES[(i - 1) % FACES.length];
  useEffect(() => { if (end) try { localStorage.setItem(letterReadKey(ym), "1"); } catch { /* storage blocked */ } }, [end, ym]);

  const segs = useMemo(() => parse(ready ? line : ""), [line, ready]);
  const plain = useMemo(() => segs.map((s) => s.s).join(""), [segs]);
  const { shown, done, finish } = useTypewriter(plain, false);
  const go = (n: number) => { setI(n); setBeat((b) => b + 1); };
  const next = () => {
    if (!done) { finish(); return; }
    if (waiting || failed || end) return;
    go(i + 1);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") { e.preventDefault(); next(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  // once the letter arrives while Mallow is saying "just a moment", the first page follows on its own
  useEffect(() => { if (i > 0 && load.s === "ok") setBeat((b) => b + 1); }, [load.s, i]);

  const beads = Math.max(1, last || 4) + 1;
  return (
    <div className="bdg bd ml" ref={root} role="dialog" aria-modal="true" aria-label={t("letter.title", { m: fmt.month(ym) })} tabIndex={-1}>
      <MallowPhoto place={place} face={face} talking={!done && ready} beat={beat} onReady={onReady} />
      <div className={`bdg-loading${ready ? " out" : ""}`} aria-hidden={ready} role="status">
        <img src="/mallow/mallow.webp" alt="" width={120} height={120} />
        <b>{t("letter.loading")}<span className="bdg-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></b>
      </div>
      <div className="bdg-vignette" aria-hidden="true" />

      <div className="bdg-top">
        <button type="button" className="bd-mini bdg-close" onClick={onClose} aria-label={t("common.close")}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        <span className="bd-route" aria-label={`${i + 1} / ${beads}`}>
          {Array.from({ length: beads }, (_, k) => {
            const state = k < i ? "on" : k === i ? "now" : "";
            return <img key={k} className={state} src={`/mallow/ui/orb-${state ? BEAD_COLOURS[k % BEAD_COLOURS.length] : "off"}.webp`} alt="" width={48} height={48} draggable={false} />;
          })}
        </span>
        <span className="bdg-right ml-title">{t("letter.title", { m: fmt.month(ym) })}</span>
      </div>

      <div className="bdg-hud">
        <div className="bdg-talk">
          {failed && (
            <div className={`bd-choices bd-choices-row${done ? " on" : ""}`} key="c-fail">
              <button type="button" className="bd-choice bd-choice-main" onClick={() => void fetchLetter()}>{t("letter.retry")}</button>
              <button type="button" className="bd-choice" onClick={onClose}>{t("buddy.leave")}</button>
            </div>
          )}
          {end && (
            <div className={`bd-choices bd-choices-row${done ? " on" : ""}`} key="c-end">
              <button type="button" className="bd-choice bd-choice-main" onClick={onClose}>{t("letter.thanks")}</button>
              <button type="button" className="bd-choice" onClick={() => go(1)}>{t("letter.again")}</button>
            </div>
          )}
          <div className="bd-box" onClick={next} role="group" aria-label={t("buddy.name")}>
            <span className="bd-tag">{t("buddy.name")}</span>
            <p className="bd-text" aria-live="polite"><Line segs={segs} shown={shown} />{waiting && done && <span className="bdg-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>}</p>
            <span className="sr-only">{plain}</span>
            <button type="button" className="sr-only" onClick={next}>{t("letter.next")}</button>
            <svg className={`bd-next${done && !waiting && !failed && !end ? " on" : ""}`} viewBox="0 0 20 14" aria-hidden="true"><path d="M2.5 2.5h15q1.8 0 .9 1.6l-7.3 8q-1.1 1.2-2.2 0l-7.3-8q-.9-1.6.9-1.6z" /></svg>
          </div>
        </div>
      </div>
    </div>
  );
}
