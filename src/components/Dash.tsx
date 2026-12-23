import type { ReactNode } from "react";

/** A dashboard panel: a title bar with an optional note or control, the body, and an optional row of summary numbers. Styles: `.st-panel` in globals.css. */
export function Panel({ title, meta, foot, className = "", children }: { title: ReactNode; meta?: ReactNode; foot?: [string, ReactNode][]; className?: string; children: ReactNode }) {
  return (
    <section className={`st-panel ${className}`}>
      <header className="st-ph"><h3>{title}</h3>{meta}</header>
      <div className="st-pb">{children}</div>
      {foot && <div className="st-foot num">{foot.map(([k, v]) => <div key={k}><small>{k}</small><b>{v}</b></div>)}</div>}
    </section>
  );
}

/** A number card: label, the number, and a quiet line under it. */
export function Kpi({ label, value, sub }: { label: ReactNode; value: ReactNode; sub?: ReactNode }) {
  return <div className="st-kpi static"><small>{label}</small><b className="st-v">{value}</b>{sub && <span className="st-d">{sub}</span>}</div>;
}
