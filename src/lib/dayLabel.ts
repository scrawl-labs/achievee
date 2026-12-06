import { addDays, dow } from "./dates";

type Fmt = { monthDay: (iso: string) => string; weekdayShort: (d: number) => string };

/** The heading over one day's rows: "Today · December 6 (Sun)", "Yesterday · …", or just the date and weekday. */
export function dayLabel(date: string, today: string, fmt: Fmt, words: { today: string; yesterday: string }): string {
  const plain = `${fmt.monthDay(date)} (${fmt.weekdayShort(dow(date))})`;
  if (date === today) return `${words.today} · ${plain}`;
  if (date === addDays(today, -1)) return `${words.yesterday} · ${plain}`;
  return plain;
}
