"use client";
import { Button } from "@achievee/ui";
import { useRef, useState } from "react";
import type { TaskItem } from "@/lib/types";
import { mergeTasks, taskCounts } from "@/lib/taskList";
import { useI18n } from "./I18n";
import { LoadFail, SkelRows } from "./Dash";
import { useTodos } from "./useTodos";
import GoalInput from "./GoalInput";
import GoalItem from "./GoalItem";
import GoogleTaskRow from "./GoogleTaskRow";
import Icon from "./Icon";
import { TaskPlanLine, useTaskPlans } from "./TaskPlan";

/**
 * The day's tasks as one list: own to-dos (check / edit / delete) and Google tasks (read-only), unfinished first.
 * Layout: a heading with a small done/total ring, the list, then the add button. Same quiet pattern as goals: no tasks shows only the add button, no hint or warning; the server's hard limit is the only block.
 * Callers pass `key={date}` so a new day starts with fresh state.
 */
export default function TodoList({ date, google, label }: { date: string; google: readonly TaskItem[]; label: string }) {
  const { t } = useI18n();
  const { rows, settled, failed, reload, error, add, patch, remove } = useTodos(date);
  const [draft, setDraft] = useState<string | null>(null); // text of the open add-input; null = closed
  const addBtn = useRef<HTMLButtonElement>(null);
  const list = mergeTasks(rows, google);
  const plans = useTaskPlans(date);
  const { done, total } = taskCounts(list); // from the list itself: /api/month's counts already include the own to-dos
  // Close right away for a snappy feel; if the save fails, reopen with the same text so nothing typed is lost.
  const submit = async (text: string) => {
    setDraft(null);
    if (!(await add(text))) setDraft(text);
  };
  return (
    <section className="goals todos" aria-label={label}>
      <div className="dp-h">
        <h4>{label}{total > 0 && <small className="dp-count num" title={t("task.count", { done, total })}>{done}/{total}</small>}</h4>
        {draft === null && <Button variant="ghost" className="goal-add" type="button" ref={addBtn} aria-label={t("task.add")} onClick={() => setDraft("")}><Icon name="plus" size={14} />{t("common.add")}</Button>}
      </div>
      {total > 0 && (
        <ul>
          {list.map((e) => e.source === "own" ? (
            (() => {
              const p = plans.of(e.text);
              return (
                <GoalItem key={e.key} goal={e} toggleKey="todo.toggle" editKey="todo.edit"
                  onToggle={(d) => { void patch(e.id, { done: d }); plans.checked(e.text, d); }} onText={(text) => patch(e.id, { text })} onRemove={() => remove(e.id)}
                  className={p?.live && !e.done && plans.now !== null ? "plan-now" : undefined}
                  below={p && <TaskPlanLine p={p} plans={plans} done={e.done} todoId={e.id} />} />
              );
            })()
          ) : <GoogleTaskRow key={e.key} title={e.text} done={e.done} />)}
        </ul>
      )}
      {failed ? <LoadFail inline onRetry={reload} /> : !settled ? <SkelRows n={2} kind="open" /> : total === 0 && draft === null && <p className="list-hint">{t("todo.empty")}</p>}
      {draft !== null && <GoalInput initial={draft} allowUnchanged label={t("task.new")} placeholder={t("todo.placeholder")} returnFocus={addBtn} onSubmit={submit} onCancel={() => setDraft(null)} />}
      {error && <small className="goal-msg" role="alert">{error === "limit" ? t("todo.limit") : t("goal.failed")}</small>}
    </section>
  );
}
