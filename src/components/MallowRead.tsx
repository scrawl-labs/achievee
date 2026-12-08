"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MAX_EMOTIONS, emoLang, wordById, wordText } from "@/lib/emotions";
import { SUGGEST_MIN_CHARS, type Suggestion } from "@/lib/emotionSuggest";
import { BuddyGame } from "./EmotionBuddy";
import { useI18n } from "./I18n";
import { useApi } from "./useApi";

type State = { s: "idle" } | { s: "reading" } | { s: "done"; r: Suggestion } | { s: "error"; busy: boolean };

/**
 * Under the diary text: "Mallow, read it?" sends the day's text to /api/emotion-suggest (only on that tap), and
 * Mallow answers in a small bubble with up to three words from the dictionary. Tapping a word adds it to the day's
 * words like picking it by hand (the diary saves it as usual); "Not quite" closes the bubble. If none fit, Mallow
 * can ask its four questions instead (the full-screen game).
 */
export default function MallowRead({ text, value, onChange }: { text: string; value: string[]; onChange: (v: string[]) => void }) {
  const { t, locale } = useI18n();
  const lang = emoLang(locale);
  const avail = useApi<{ on: boolean }>("/api/quick").data;
  const [st, setSt] = useState<State>({ s: "idle" });
  const [game, setGame] = useState(false);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  if (!avail?.on) return null;
  const enough = [...text.trim()].length >= SUGGEST_MIN_CHARS;

  const read = async () => {
    setSt({ s: "reading" });
    try {
      const res = await fetch("/api/emotion-suggest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, locale, picked: value }) });
      if (!live.current) return;
      if (!res.ok) { setSt({ s: "error", busy: res.status === 429 }); return; }
      setSt({ s: "done", r: (await res.json()) as Suggestion });
    } catch { if (live.current) setSt({ s: "error", busy: false }); }
  };
  const toggle = (id: string) => {
    if (value.includes(id)) onChange(value.filter((x) => x !== id));
    else if (value.length < MAX_EMOTIONS) onChange([...value, id]);
  };
  const full = value.length >= MAX_EMOTIONS;

  const gameEl = game && createPortal(<BuddyGame value={value} onChange={onChange} onClose={() => setGame(false)} />, document.body);
  const face = <img className="mr-face" src="/mallow/mallow.webp" alt="" width={40} height={40} />;

  if (st.s === "idle") {
    return (
      <div className="mr">
        <button type="button" className="mr-ask" onClick={read} disabled={!enough} title={enough ? undefined : t("mr.short")}>
          {face}<span>{t("mr.ask")}</span>
        </button>
        {gameEl}
      </div>
    );
  }

  const words = st.s === "done" ? st.r.words : [];
  return (
    <div className="mr">
      <div className="mr-row">
        {face}
        <div className={`mr-bubble${st.s === "reading" ? " reading" : ""}`} role="status" aria-live="polite">
          {st.s === "reading" && <p className="mr-line">{t("mr.reading")}<span className="mr-dots" aria-hidden="true"><i /><i /><i /></span></p>}
          {st.s === "error" && <p className="mr-line">{t(st.busy ? "mr.busy" : "mr.fail")}</p>}
          {st.s === "done" && (
            <>
              {st.r.line && <p className="mr-line">{st.r.line}</p>}
              {words.length > 0 ? (
                <>
                  <p className="mr-q">{t("mr.q")}</p>
                  <ul className="mr-words">
                    {words.map(({ id, why }) => {
                      const on = value.includes(id);
                      const w = wordById(id);
                      return (
                        <li key={id}>
                          <button type="button" className={`mr-word${on ? " on" : ""}`} aria-pressed={on} disabled={!on && full} onClick={() => toggle(id)}
                            title={w?.[lang][1]}>
                            <span className="mr-check" aria-hidden="true">{on ? "✓" : "+"}</span>
                            <b>{wordText(id, lang)}</b>
                            {why && <small>{why}</small>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {full && <p className="mr-note">{t("mr.full")}</p>}
                </>
              ) : <p className="mr-q">{t("mr.none")}</p>}
            </>
          )}
          {st.s !== "reading" && (
            <div className="mr-foot">
              <button type="button" className="mr-link" onClick={() => setGame(true)}>{t("mr.game")}</button>
              <span className="mr-foot-r">
                {st.s === "error" ? <button type="button" className="mr-link" onClick={read}>{t("mr.retry")}</button>
                  : <button type="button" className="mr-link" onClick={read} disabled={!enough}>{t("mr.again")}</button>}
                <button type="button" className="mr-link" onClick={() => setSt({ s: "idle" })}>{t("mr.close")}</button>
              </span>
            </div>
          )}
        </div>
      </div>
      {gameEl}
    </div>
  );
}
