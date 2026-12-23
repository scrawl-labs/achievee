"use client";
import { useState } from "react";
import { Tabs } from "@achievee/ui";
import type { StartOverrides } from "@/lib/period";
import { useI18n } from "./I18n";
import ExpenseView from "./ExpenseView";
import MonthCheck from "./MonthCheck";
import SavingGoals from "./SavingGoals";

type Part = "records" | "check" | "goals";

/** The money tab: the records, the month check, and the saving goals, all for the pay period that holds `sel`. */
export default function MoneyView(props: {
  sel: string; setSel: (d: string) => void; startDay: number; overrides: StartOverrides;
  onOverride: (month: string, day: number | null) => void;
}) {
  const { t } = useI18n();
  const [part, setPart] = useState<Part>("records");
  return (
    <>
      <div className="sechead mo-tabs">
        <Tabs value={part} onChange={setPart} items={[{ value: "records", label: t("mo.tab.records") }, { value: "check", label: t("mo.tab.check") }, { value: "goals", label: t("mo.tab.goals") }]} />
      </div>
      {part === "records" ? <ExpenseView {...props} /> : part === "check" ? <MonthCheck sel={props.sel} startDay={props.startDay} /> : <SavingGoals sel={props.sel} startDay={props.startDay} />}
    </>
  );
}
