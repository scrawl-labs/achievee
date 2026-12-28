"use client";
import { hm } from "@/lib/weekPlan";
import { useI18n } from "./I18n";

/** Minutes as "2시간", "1시간 30분" or "45분" in the shown language. */
export function useDur() {
  const { t } = useI18n();
  return (minutes: number) => {
    const x = hm(minutes);
    return x.h && x.m ? t("foc.dur", { h: x.h, m: x.m }) : x.h ? t("plan.dur.h", { h: x.h }) : t("foc.min", { m: x.m });
  };
}
