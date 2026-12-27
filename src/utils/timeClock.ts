/** When staff came to work and when they left. */

export interface TimeEntry {
  id: string;
  employeeId: number;
  /** ISO */
  in: string;
  /** ISO. Missing while they are at work. */
  out?: string;
}

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

/** At work now: the entry that was not closed yet. */
export const atWork = (entries: TimeEntry[], employeeId: number): TimeEntry | undefined => entries.find(e => e.employeeId === employeeId && !e.out);

/** How long an entry lasted (ms), up to now while it is open. */
export const lengthOf = (e: TimeEntry, now: number): number => Math.max(0, (e.out ? Date.parse(e.out) : now) - Date.parse(e.in));

/** What someone worked in a period. A shift counts for the day it began, also when it ended after midnight. */
export function workedIn(entries: TimeEntry[], employeeId: number | null, range: { start: number; end: number } | null, now: number): number {
  return entries
    .filter(e => (employeeId === null || e.employeeId === employeeId) && (!range || (Date.parse(e.in) >= range.start && Date.parse(e.in) < range.end)))
    .reduce((sum, e) => sum + lengthOf(e, now), 0);
}

/** "7 h 35 min", "35 min", "8 h". */
export function hoursText(ms: number): string {
  const all = Math.floor(ms / MINUTE);
  const h = Math.floor(all / 60);
  const m = all % 60;
  return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`;
}

/** "08:05" → that time on the day of `day`; the next day when it would be before `after`. */
export function timeOn(day: number, text: string, after?: number): number {
  const got = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!got || Number(got[1]) > 23 || Number(got[2]) > 59) return NaN;
  const d = new Date(day);
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Number(got[1]), Number(got[2])).getTime();
  return after !== undefined && t <= after ? t + DAY : t;
}

/** The way a time field wants it: "08:05". */
export const clockText = (iso?: string): string => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
