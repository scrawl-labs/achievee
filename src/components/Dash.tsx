"use client";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { useI18n } from "./I18n";

/** A callback ref and the element's current width, so charts can draw at real pixels. */
export function useWidth() {
  const [w, setW] = useState(0);
  const ro = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLElement | null) => {
    ro.current?.disconnect();
    if (!el) return;
    setW(Math.round(el.getBoundingClientRect().width));
    ro.current = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.current.observe(el);
  }, []);
  return [ref, w] as const;
}

/** A dashboard panel: a title bar with an optional note or control, the body, and an optional row of summary numbers. Styles: `.st-panel` in globals.css. */
export function Panel({ title, meta, foot, bottom, className = "", id, hidden, children }: {
  title: ReactNode; meta?: ReactNode; foot?: [string, ReactNode][]; bottom?: ReactNode; className?: string; id?: string; hidden?: boolean; children: ReactNode;
}) {
  return (
    <section className={`st-panel ${className}`} id={id} hidden={hidden}>
      <header className="st-ph"><h3>{title}</h3>{meta}</header>
      <div className="st-pb">{children}</div>
      {foot && <div className="st-foot num">{foot.map(([k, v]) => <div key={k}><small>{k}</small><b>{v}</b></div>)}</div>}
      {bottom && <div className="st-pf">{bottom}</div>}
    </section>
  );
}

/** A number card: label, the number, and a quiet line under it. `loading`: grey bars in their place, never a 0 that isn't real yet. */
export function Kpi({ label, value, sub, loading }: { label: ReactNode; value: ReactNode; sub?: ReactNode; loading?: boolean }) {
  if (loading) return <div className="st-kpi static" aria-busy="true"><small>{label}</small><Skel w="58%" h={22} /><Skel w="38%" h={10} /></div>;
  return <div className="st-kpi static"><small>{label}</small><b className="st-v">{value}</b>{sub && <span className="st-d">{sub}</span>}</div>;
}

/** A grey bar standing in for text that is still loading. */
export function Skel({ w, h = 12, round }: { w: string | number; h?: number; round?: boolean }) {
  return <span className={`skel${round ? " round" : ""}`} style={{ width: w, height: h }} aria-hidden="true" />;
}

/** Rows of grey bars while a list loads: `panel` rows (icon, two lines, an amount) or `open` rows (a check circle and a line). */
export function SkelRows({ n = 3, kind = "panel" }: { n?: number; kind?: "panel" | "open" }) {
  const w = ["46%", "34%", "52%", "40%"];
  return (
    <div className={`skel-rows ${kind}`} aria-busy="true">
      {Array.from({ length: n }, (_, i) => kind === "panel" ? (
        <div key={i}><Skel w={32} h={32} /><span className="lines"><Skel w={w[i % 4]} /><Skel w="22%" h={10} /></span><Skel w={64} /></div>
      ) : <div key={i}><Skel w={18} h={18} round /><Skel w={w[i % 4]} /></div>)}
    </div>
  );
}

/** A list that could not be loaded: says so in one line and offers to try again. `inline` for open lists, centred for panels. */
export function LoadFail({ what, onRetry, inline }: { what?: string; onRetry: () => void; inline?: boolean }) {
  const { t } = useI18n();
  if (inline) return <p className="load-fail inline" role="alert">{what ?? t("common.loadFailShort")} <button type="button" onClick={onRetry}>{t("common.retry")}</button></p>;
  return (
    <div className="load-fail" role="alert">
      <b>{what ?? t("common.loadFailShort")}</b><small>{t("common.loadFailHint")}</small>
      <button type="button" className="st-btn" onClick={onRetry}>{t("common.retry")}</button>
    </div>
  );
}
