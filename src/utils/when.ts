/**
 * When something happened, in words worked out the moment they are shown. Kept
 * as words ("Today", "Just now"), they would still say so a month later.
 */

import { dayWithoutYear } from "./erpCalculations.ts";
import { idTime } from "./ids.ts";

const DAY = 86_400_000;
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
const daysAgo = (t: number, now: number) => Math.round((midnight(now) - midnight(t)) / DAY);

/** "Dec 20", with the year when that is not this one. */
const dateText = (t: number, now: number) =>
  new Date(t).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(new Date(t).getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }),
  });

/** "Today", "Yesterday", "Dec 20". */
export function dayText(t: number, isBn = false, now = Date.now()): string {
  if (!(t > 0)) return "";
  const days = daysAgo(t, now);
  return days <= 0 ? (isBn ? "Ɛnnɛ" : "Today") : days === 1 ? (isBn ? "Ɛnnora" : "Yesterday") : dateText(t, now);
}

/** "10:41 PM" today, "Yesterday", "Dec 20". */
export function whenText(t: number, isBn = false, now = Date.now()): string {
  if (!(t > 0)) return "";
  return daysAgo(t, now) <= 0 ? new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : dayText(t, isBn, now);
}

/** The time behind words like "Today 6:32 PM", "3 days ago" or "Dec 5", written on the day `from`. */
export function wordsTime(words: string | undefined, from: number): number {
  if (!words) return NaN;
  const text = words.trim();
  const clock = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(text);
  const at = (day: number) => (clock ? midnight(day) + ((Number(clock[1]) % 12) + (/pm/i.test(clock[3]) ? 12 : 0)) * 3_600_000 + Number(clock[2]) * 60_000 : day);
  if (/yesterday/i.test(text)) return at(from - DAY);
  if (/today|just now/i.test(text)) return at(from);
  const ago = /(\d+|an?)\s*(min|hour|day|week|month)/i.exec(text);
  if (ago && /ago/i.test(text)) {
    const n = Number(ago[1]) || 1;
    return from - n * { min: 60_000, hour: 3_600_000, day: DAY, week: 7 * DAY, month: 30 * DAY }[ago[2].toLowerCase() as "min"];
  }
  return /\d{4}/.test(text) ? Date.parse(text) : dayWithoutYear(text, from, true);
}

/**
 * When a line of the money list or a notification was made. Older ones did not
 * keep it: their id tells it, and the demo's first ones say it in words of the
 * day that demo started.
 */
export function rowTime(row: { id: string | number; at?: string; time?: string }, demoStart: number): number {
  return Date.parse(row.at || "") || idTime(row.id) || wordsTime(row.time, demoStart) || NaN;
}

/** A day kept on a record: as a time, or by older versions in words. `made` is when the record was. */
export const dayKept = (kept: string | undefined, made: number, demoStart: number): number =>
  (/^\d{4}-/.test(kept || "") ? Date.parse(kept!) : wordsTime(kept, made || demoStart)) || NaN;
