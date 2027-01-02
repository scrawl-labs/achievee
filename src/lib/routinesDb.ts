import { routines } from "./db";
import { addDays } from "./dates";
import { localDate, safeTz } from "./tz";

/** The viewer's today on the server (their timezone when the request says it, else the app's). */
export const serverToday = (tz?: string | null) => localDate(Date.now(), safeTz(tz));

/**
 * Puts the routines' days of a read range in before the read (to-dos, events, the month). Best effort: a failure only means
 * they appear on the next load, so the read itself never fails for it. `to` is inclusive.
 */
export async function fillRoutines(user: string, from: string, to: string, tz?: string | null): Promise<void> {
  try { await routines.fill(user, from, to, serverToday(tz)); } catch { /* the read goes on without them */ }
}

/** For ranges given with an exclusive end (/api/events). */
export const fillRoutinesUntil = (user: string, from: string, toExclusive: string, tz?: string | null) =>
  fillRoutines(user, from, addDays(toExclusive, -1), tz);
