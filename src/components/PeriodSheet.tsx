import { useState } from "react";
import { useApp } from "../context/AppContext";
import type { DateRange } from "../utils/erpCalculations";
import DateRangeCalendar, { dayStart, daysInRange, rangeText } from "./DateRangeCalendar";
import PlainSheet, { Row, Words, mainButton } from "./SheetKit";

/** Whole days, both ends included, each kept as its midnight. */
export interface Period {
  from: number;
  to: number;
}

const PRESETS = [7, 15, 30];

/** The last `days` days, today included. */
export const lastDays = (days: number): Period => {
  const to = dayStart(Date.now());
  const from = new Date(to);
  from.setDate(from.getDate() - (days - 1));
  return { from: from.getTime(), to };
};

/** 7, 15 or 30 when the period is that many days up to today, otherwise null. */
const presetOf = (p: Period) => PRESETS.find(d => lastDays(d).from === p.from && lastDays(d).to === p.to) ?? null;

/** The same days as a range of time, for filtering records. */
export const periodRange = (p: Period): DateRange => {
  const end = new Date(p.to);
  end.setDate(end.getDate() + 1);
  return { start: p.from, end: end.getTime() };
};

/** "Last 30 days", or the dates themselves. `short` is for a button: "Last 30D". */
export const periodLabel = (p: Period, isBn: boolean, short = false) => {
  const days = presetOf(p);
  if (!days) return rangeText(p.from, p.to);
  return isBn ? `Nna ${days}` : short ? `Last ${days}D` : `Last ${days} days`;
};

interface PeriodSheetProps {
  isBn: boolean;
  value: Period;
  /** The money shown for the days being chosen. */
  amountOf: (p: Period) => number;
  /** What that money is, when the page does not make it plain. */
  amountName?: string;
  onShow: (p: Period) => void;
  onClose: () => void;
}

/** Which days a page shows: a usual span in one tap, or any two days on the calendar. */
export default function PeriodSheet({ isBn, value, amountOf, amountName, onShow, onClose }: PeriodSheetProps) {
  const { tNum, formatTaka } = useApp();
  const [tab, setTab] = useState(String(presetOf(value) ?? "dates"));
  const [draft, setDraft] = useState<{ from: number; to: number | null }>(value);
  /** Goes up when a span is tapped, so the calendar turns back to today's month. */
  const [turn, setTurn] = useState(0);

  const chosen: Period = { from: draft.from, to: draft.to ?? draft.from };
  const days = daysInRange(chosen.from, chosen.to);

  const choose = (id: string) => {
    setTab(id);
    if (id === "dates") return;
    setDraft(lastDays(Number(id)));
    setTurn(turn + 1);
  };
  // First tap sets the start, the next one the end. A day before the start moves the start.
  const pickDay = (day: number) => {
    setTab("dates");
    setDraft(d => (d.to !== null || day < d.from ? { from: day, to: null } : { from: d.from, to: day }));
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Kyerɛ" : "Show"}
      footer={
        <button onClick={() => onShow(chosen)} className={mainButton}>
          {isBn ? `Kyerɛ nna ${tNum(days)}` : `Show ${tNum(days)} ${days === 1 ? "day" : "days"}`}
        </button>
      }
    >
      <Words
        fit
        value={tab}
        onChange={choose}
        items={[...PRESETS.map(d => ({ id: String(d), label: isBn ? `Nna ${d}` : `${d} days` })), { id: "dates", label: isBn ? "Da" : "Dates" }]}
      />
      <div className="h-3" />
      <DateRangeCalendar key={turn} from={draft.from} to={draft.to} onPick={pickDay} max={Date.now()} />
      <div className="h-2" />
      <Row label={amountName ? `${amountName} ${rangeText(chosen.from, chosen.to)}` : rangeText(chosen.from, chosen.to)} sum end>
        {formatTaka(amountOf(chosen))}
      </Row>
    </PlainSheet>
  );
}
