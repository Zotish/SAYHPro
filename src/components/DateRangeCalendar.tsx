import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Midnight of the day a stamp falls in — the one number a calendar day is kept as. */
export const dayStart = (stamp: number) => {
  const d = new Date(stamp);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** How many days a range covers, both ends counted: Dec 1 → Dec 1 is 1 day. */
export const daysInRange = (from: number, to: number) => Math.round((dayStart(to) - dayStart(from)) / DAY_MS) + 1;

/** "Dec 4" / "Dec 4, 2025" — the year only when it is not this one. */
export const dayText = (stamp: number, now: number = Date.now()) =>
  new Date(stamp).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(new Date(stamp).getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }),
  });

/** "23 Dec", and "23 Dec 2025" when it is not this year: how a date is written on a sheet. */
export const shortDay = (stamp: number, now: number = Date.now()) =>
  new Date(stamp).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(new Date(stamp).getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }),
  });

/** "1 – 15 Dec", "25 Nov – 8 Dec", or one day alone. */
export const rangeText = (from: number, to: number) => {
  if (dayStart(from) === dayStart(to)) return shortDay(from);
  const a = new Date(from);
  const b = new Date(to);
  const sameMonth = a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
  return `${sameMonth ? a.getDate() : shortDay(from)} – ${shortDay(to)}`;
};

export const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

interface Props {
  /** First day of the range (a midnight stamp), or null when no day is chosen yet. */
  from: number | null;
  /** Last day, or null while the second day is still being chosen. */
  to: number | null;
  /** A day was tapped. */
  onPick: (day: number) => void;
  /** The latest day that can be picked; later days are shown but dead. */
  max: number;
  /** The earliest day that can be picked, when there is one. */
  min?: number;
}

/**
 * A month at a time, tap one day for the start and another for the end.
 * Tapping a day before the start moves the start instead.
 */
export default function DateRangeCalendar({ from, to, onPick, max, min }: Props) {
  // Opens on the month of the last day, or of the first one when the days are still to come
  const anchor = new Date((min === undefined ? to : from) ?? from ?? Date.now());
  const [view, setView] = useState({ year: anchor.getFullYear(), month: anchor.getMonth() });

  const first = new Date(view.year, view.month, 1);
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();
  const blanks = first.getDay();
  const today = dayStart(Date.now());
  const maxDay = dayStart(max);
  const atMax = view.year === new Date(maxDay).getFullYear() && view.month === new Date(maxDay).getMonth();
  const minDay = min === undefined ? -Infinity : dayStart(min);
  const atMin = min !== undefined && first.getTime() <= minDay;

  const step = (by: number) => {
    const d = new Date(view.year, view.month + by, 1);
    setView({ year: d.getFullYear(), month: d.getMonth() });
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={atMin}
          aria-label="Previous month"
          className="w-9 h-9 rounded-full hover:bg-nv-100 flex items-center justify-center text-ink/70 cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed disabled:hover:bg-transparent"
        >
          <ChevronLeft size={18} />
        </button>
        <span className="text-sm font-medium text-ink">
          {first.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
        </span>
        <button
          type="button"
          onClick={() => step(1)}
          disabled={atMax}
          aria-label="Next month"
          className="w-9 h-9 rounded-full hover:bg-nv-100 flex items-center justify-center text-ink/70 cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed disabled:hover:bg-transparent"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      <div className="grid grid-cols-7 text-[11px] text-ink/45 text-center mb-0.5">
        {WEEKDAYS.map((w, i) => (
          <span key={i} className="h-5 leading-5">
            {w}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-1">
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = new Date(view.year, view.month, i + 1).getTime();
          const dead = day > maxDay || day < minDay;
          const isStart = day === from;
          const isEnd = to !== null && day === to;
          const between = from !== null && to !== null && day > from && day < to;
          const edge = isStart || isEnd;
          const round = isStart && (to === null || isEnd) ? "rounded-lg" : isStart ? "rounded-l-lg" : isEnd ? "rounded-r-lg" : "";
          return (
            <button
              key={day}
              type="button"
              onClick={() => !dead && onPick(day)}
              disabled={dead}
              aria-pressed={edge || between}
              className={`h-9 w-full text-[13px] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed ${round} ${
                edge
                  ? "bg-em-700 text-white font-medium"
                  : between
                    ? "bg-em-50 text-ink"
                    : dead
                      ? "text-ink/25"
                      : day === today
                        ? "text-em-700 font-medium hover:bg-nv-100 rounded-lg"
                        : "text-ink hover:bg-nv-100 rounded-lg"
              }`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}
