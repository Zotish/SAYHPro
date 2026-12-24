import { useState } from "react";
import CustomPeriodSheet, { daysText } from "./CustomPeriodSheet";
import { lastDays, type Period } from "./PeriodSheet";
import { UTabs } from "./PlainPage";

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
}

/**
 * The home screen's Today / Week / Month / Custom row, shared so every period
 * picker in the app looks and behaves the same way. It goes first on a page
 * padded with `p-3 sm:p-5`: on a phone it is white up to the header and its
 * line reaches both edges of the screen, as on the home screen.
 */
export default function PeriodTabs({ lang, options, value, onChange }: PeriodTabsProps) {
  const isBn = lang === "bn";
  const custom = typeof value === "number" ? null : value;
  // The calendar opens on the days picked last; the last 15 until the owner picks their own
  const [picked, setPicked] = useState<Period>(() => custom ?? lastDays(15));
  const [open, setOpen] = useState(false);

  return (
    <div>
      <UTabs
        fit
        className="-mx-3 -mt-3 px-4 pt-3 bg-white sm:-mx-5 sm:-mt-5 sm:px-5 sm:pt-5 md:mx-0 md:mt-0 md:px-0 md:pt-0 md:bg-transparent"
        items={[
          ...options.map(o => ({ id: String(o.days), label: isBn ? o.labelBn : o.label })),
          { id: "custom", label: custom ? daysText(custom, isBn) : isBn ? "Pɔtee" : "Custom" },
        ]}
        value={custom ? "custom" : String(value)}
        onChange={id => (id === "custom" ? setOpen(true) : onChange(Number(id)))}
      />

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
