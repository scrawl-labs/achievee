"use client";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { GoalRow } from "@/lib/goals";
import { yearT } from "@/lib/roadmap";
import { useI18n } from "./I18n";
import { useApi } from "./useApi";
import Icon from "./Icon";
import type { RoadData } from "./RoadmapView";

/** The roadmap goals (and dated saving goals) a week's goal can serve, soonest first; finished ones are left out. */
export function useRoadChoices() {
  const api = useApi<RoadData>("/api/roadmap");
  const d = api.data;
  const list = d ? [
    ...d.items.filter((i) => !i.done).map((i) => ({ id: i.id, title: i.title, area: i.area, at: yearT(i.start) })),
    ...d.savings.filter((s) => !s.done).map((s) => ({ id: -s.id, title: s.name, area: "money" as const, at: yearT(`${s.due}-01`) })),
  ].sort((a, b) => a.at - b.at) : [];
  return { list, titleOf: (id: number) => list.find((c) => c.id === id)?.title ?? null };
}

/** "Which roadmap goal is this for?": one pick, or none. */
export default function RoadLink({ goal, onPick, onClose }: { goal: GoalRow; onPick: (road: number) => void; onClose: () => void }) {
  const { t } = useI18n();
  const { list } = useRoadChoices();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  const choose = (id: number) => { onPick(id); onClose(); };
  return createPortal(
    <div className="qa-dim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="qa-sheet rm-link-sheet" role="dialog" aria-modal="true" aria-labelledby="rm-link-title">
        <header className="qa-head">
          <h2 id="rm-link-title">{t("rm.linkTitle")}</h2>
          <button type="button" className="qa-x" onClick={onClose} aria-label={t("common.close")}><Icon name="close" /></button>
        </header>
        <p className="rm-hint">{goal.text}</p>
        {list.length === 0 ? <p className="rm-none">{t("rm.linkNone")}</p> : (
          <ul className="rm-after" role="radiogroup" aria-label={t("rm.forAria", { t: goal.text })}>
            {[{ id: 0, title: t("rm.forNone"), area: null }, ...list].map((c) => (
              <li key={c.id}>
                <label>
                  <input type="radio" name="rm-road" checked={goal.road === c.id} onChange={() => choose(c.id)} />
                  <span>{c.title}</span>{c.area && <small>{t(`rm.a.${c.area}`)}</small>}
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>,
    document.body,
  );
}
