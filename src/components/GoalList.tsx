"use client";
import { Button } from "@achievee/ui";
import { useRef, useState } from "react";
import type { GoalScope } from "@/lib/goals";
import { GOAL_HARD_LIMIT } from "@/lib/goals";
import { showSoftHint } from "@/lib/goalsUi";
import { addDays } from "@/lib/dates";
import { todayStr } from "@/lib/clientTime";
import { useI18n } from "./I18n";
import { useGoalChecks } from "./useGoalChecks";
import KeepDots from "./KeepDots";
import { LoadFail, SkelRows } from "./Dash";
import { useGoals } from "./useGoals";
import GoalInput from "./GoalInput";
import GoalItem from "./GoalItem";
import Icon from "./Icon";

type Props = { scope: GoalScope; periodStart: string; label: string };

/**
 * Goals for one day or one week. Never nags: an empty list shows only the add button, and more than a few goals
 * gets a quiet hint (the server's hard limit is the only thing that blocks). Nothing carries over automatically.
 */
export default function GoalList({ scope, periodStart, label }: Props) {
  const { t } = useI18n();
  const { rows, settled, failed, reload, error, add, patch, remove } = useGoals(scope, periodStart);
  const [draft, setDraft] = useState<string | null>(null); // text of the open add-input; null = closed
  const addBtn = useRef<HTMLButtonElement>(null);
  // things kept up day by day (set in the week's plan): no checkbox, the week's days to tick instead
  const keeps = rows.filter((g) => g.kind === "keep");
  const doing = rows.filter((g) => g.kind !== "keep");
  const days = Array.from({ length: 7 }, (_, i) => addDays(periodStart, i));
  const checks = useGoalChecks(scope === "week" ? periodStart : null, days[6]);
  const today = todayStr();
  // Close right away for a snappy feel; if the save fails, reopen with the same text so nothing typed is lost.
  const submit = async (text: string) => {
    setDraft(null);
    if (!(await add(text))) setDraft(text);
  };
  return (
    <section className="goals" aria-label={label}>
      <div className="dp-h">
        <h4>{label}{doing.length > 0 && <small className="dp-count num">{doing.filter((g) => g.done).length}/{doing.length}</small>}</h4>
        {draft === null && <Button variant="ghost" className="goal-add" type="button" ref={addBtn} aria-label={t("goal.add")} onClick={() => setDraft("")}><Icon name="plus" size={14} />{t("common.add")}</Button>}
      </div>
      {rows.length > 0 && (
        <ul>
          {doing.map((g) => (
            <GoalItem key={g.id} goal={g} onToggle={(done) => patch(g.id, { done })} onText={(text) => patch(g.id, { text })} onRemove={() => remove(g.id)} />
          ))}
          {scope === "week" && keeps.map((g) => (
            <GoalItem key={g.id} goal={g} noCheck className="keep" onToggle={() => {}} onText={(text) => patch(g.id, { text })} onRemove={() => remove(g.id)}
              below={<KeepDots title={g.text} days={days} today={today} has={(d) => checks.has(g.id, d)} onTick={(d) => void checks.toggle(g.id, d)} />} />
          ))}
        </ul>
      )}
      {failed ? <LoadFail inline onRetry={reload} /> : !settled ? <SkelRows n={2} kind="open" /> : rows.length === 0 && draft === null && scope === "week" && <p className="list-hint">{t("goal.emptyWeek")}</p>}
      {draft !== null && <GoalInput initial={draft} allowUnchanged label={t("goal.new")} placeholder={t("goal.placeholder")} returnFocus={addBtn} onSubmit={submit} onCancel={() => setDraft(null)} />}
      {showSoftHint(rows.length) && <small className="muted" role="note">{t("goal.softHint")}</small>}
      {error && <small className="goal-msg" role="alert">{error === "limit" ? t("goal.limit", { n: GOAL_HARD_LIMIT }) : t("goal.failed")}</small>}
    </section>
  );
}
