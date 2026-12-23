"use client";
import { type ReactNode, useCallback, useRef, useState } from "react";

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

/** A number card: label, the number, and a quiet line under it. */
export function Kpi({ label, value, sub }: { label: ReactNode; value: ReactNode; sub?: ReactNode }) {
  return <div className="st-kpi static"><small>{label}</small><b className="st-v">{value}</b>{sub && <span className="st-d">{sub}</span>}</div>;
}
