"use client";
import { dow } from "@/lib/dates";
import { useI18n } from "./I18n";

/** The week's days as small dots: the days it was done are filled; days still to come can't be ticked yet. */
export default function KeepDots({ title, days, today, has, onTick }: { title: string; days: readonly string[]; today: string; has: (d: string) => boolean; onTick: (d: string) => void }) {
  const { fmt, t } = useI18n();
  return (
    <span className="keep-dots">
      {days.map((d) => (
        <button key={d} type="button" className={`${has(d) ? "on" : ""}${d === today ? " today" : ""}`} aria-pressed={has(d)} disabled={d > today}
          aria-label={t("plan.keepDay", { t: title, d: fmt.weekdayLong(dow(d)) })} onClick={() => onTick(d)}>
          {fmt.weekdayShort(dow(d))}
        </button>
      ))}
    </span>
  );
}
