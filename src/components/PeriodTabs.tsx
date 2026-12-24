import { useState } from "react";
import CustomPeriodSheet, { daysText } from "./CustomPeriodSheet";
import { lastDays, type Period } from "./PeriodSheet";

export interface PeriodOption {
  days: number;
  label: string;
  labelBn: string;
}

/** A usual span by its number of days, or the two days picked under "Custom". */
export type PeriodChoice = number | Period;

interface PeriodTabsProps {
  lang: "en" | "bn";
  options: PeriodOption[];
  value: PeriodChoice;
  onChange: (choice: PeriodChoice) => void;
  /** Stretch the control across its container with equal-width segments. */
  fullWidth?: boolean;
}

/**
 * The home screen's Day / Week / Month / Custom segmented control, shared so
 * every period picker in the app looks and behaves the same way.
 */
export default function PeriodTabs({ lang, options, value, onChange, fullWidth = false }: PeriodTabsProps) {
  const isBn = lang === "bn";
  const custom = typeof value === "number" ? null : value;
  // The calendar opens on the days picked last; the last 15 until the owner picks their own
  const [picked, setPicked] = useState<Period>(() => custom ?? lastDays(15));
  const [open, setOpen] = useState(false);

  return (
    <div>
      <div
        className={`${fullWidth ? "flex w-full justify-between" : "inline-flex items-center"} gap-4 border-b border-nv-200`}
      >
        {options.map(o => (
          <button
            key={o.days}
            type="button"
            onClick={() => onChange(o.days)}
            className={`pb-2 -mb-px text-xs whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
              value === o.days ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"
            }`}
          >
            {isBn ? o.labelBn : o.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`pb-2 -mb-px text-xs whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
            custom ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"
          }`}
        >
          {custom ? daysText(custom, isBn) : isBn ? "Pɔtee" : "Custom"}
        </button>
      </div>

      {open && (
        <CustomPeriodSheet
          isBn={isBn}
          value={picked}
          onShow={days => {
            setPicked(days);
            onChange(days);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
