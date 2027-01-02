export type TaskItem = { title: string; done: boolean };
export type EventItem = { title: string; time: string | null }; // "HH:mm", or null for all-day
export type DayData = { date: string; done: number; total: number; events: number; tasks: TaskItem[]; eventList: EventItem[] };
export type MonthData = { ym: string; days: Record<string, DayData>; google?: "revoked" | "none" };
export type Stats = {
  doneTotal: number; taskTotal: number; rate: number;
  byWeekday: { rate: number }[] // Monday first;
  bestDay: DayData | null;
};

export type DayEvent = {
  id: string; date: string; title: string; calendar: string; color: string; link?: string; location?: string;
  allDay: boolean; startMin: number; endMin: number; // minutes from 00:00, clamped to the day
  meeting?: boolean;       // has another person on the invite, or a video-call link
  source?: "google" | "native"; // where it comes from; absent = google
  kind?: "appointment" | "plan"; // own events only: a plan block stays out of Upcoming
  outcome?: "done" | "over" | "missed" | "skipped"; extraMin?: number; // own plan blocks: how it went, once told (extraMin with "over")
  /** An event over several days: its first and last day (inclusive). Each day still gets its own entry. */
  spanFrom?: string; spanTo?: string;
  /** Own events only: put in by a routine. */
  routine?: boolean;
};
