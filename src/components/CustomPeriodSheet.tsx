import { useState } from "react";
import { useApp } from "../context/AppContext";
import BottomSheet from "./BottomSheet";
import DateRangeCalendar, { shortDay, daysInRange } from "./DateRangeCalendar";
import type { Period } from "./PeriodSheet";
import { mainButton } from "./SheetKit";

/** "15 days": how a picked period reads on the Custom tab. */
export const daysText = (p: Period, isBn: boolean) => {
  const days = daysInRange(p.from, p.to);
  return isBn ? `Nna ${days}` : `${days} ${days === 1 ? "day" : "days"}`;
};

interface CustomPeriodSheetProps {
  isBn: boolean;
  /** The days picked last time. */
  value: Period;
  onShow: (p: Period) => void;
  onClose: () => void;
  /** Back to the list of usual periods, when it was opened from one. */
  onBack?: () => void;
  /** The days that can be picked: any up to today, unless told otherwise. */
  min?: number;
  max?: number;
}

/** What "Custom" opens wherever a page shows a period: tap the first and the last day on the calendar. */
export default function CustomPeriodSheet({ isBn, value, onShow, onClose, onBack, min, max = Date.now() }: CustomPeriodSheetProps) {
  const { tNum } = useApp();
  // `to` is null between the two taps
  const [draft, setDraft] = useState<{ from: number; to: number | null }>(value);
  const to = draft.to ?? draft.from;
  const days = daysInRange(draft.from, to);

  // First tap sets the start, the next one the end. A day before the start moves the start.
  const pickDay = (day: number) =>
    setDraft(d => (d.to !== null || day < d.from ? { from: day, to: null } : { from: d.from, to: day }));

  return (
    <BottomSheet
      open
      onClose={onClose}
      onBack={onBack}
      title={isBn ? "Bere" : "Custom period"}
      footer={
        <button
          onClick={() => onShow({ from: draft.from, to })}
          className={mainButton}
        >
          {isBn ? `Kyerɛ nna ${tNum(days)}` : `Show ${tNum(days)} ${days === 1 ? "day" : "days"}`}
        </button>
      }
    >
      <div className="space-y-4">
        {/* The line under the day that comes next is green */}
        <div className="grid grid-cols-2 gap-5">
          <div className="border-b border-nv-200 pb-2">
            <div className="text-[13px] text-ink/55">{isBn ? "Firi" : "From"}</div>
            <div className="num mt-0.5 text-[15px] text-ink">{shortDay(draft.from)}</div>
          </div>
          <div className={`border-b pb-2 ${draft.to === null ? "border-em-700 shadow-[0_1px_0_0_var(--color-em-700)]" : "border-nv-200"}`}>
            <div className="text-[13px] text-ink/55">{isBn ? "Kɔsi" : "To"}</div>
            <div className={`mt-0.5 text-[15px] ${draft.to === null ? "text-ink/35" : "text-ink num"}`}>
              {draft.to === null ? (isBn ? "Paw da" : "Pick a day") : shortDay(draft.to)}
            </div>
          </div>
        </div>
        <DateRangeCalendar from={draft.from} to={draft.to} onPick={pickDay} min={min} max={max} />
      </div>
    </BottomSheet>
  );
}
