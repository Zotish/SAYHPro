import { useState } from "react";
import { lastDaysRange, monthRange, type DateRange } from "../utils/erpCalculations";
import CustomPeriodSheet, { daysText } from "./CustomPeriodSheet";
import { lastDays, periodRange, type Period } from "./PeriodSheet";
import { UTabs, plain } from "./PlainPage";

export type Span = "day" | "week" | "month" | "all" | "custom";

/** What a page shows: a usual span, or the days picked under "Custom". */
export interface SpanChoice {
  span: Span;
  days: Period;
}

export const startWith = (span: Span): SpanChoice => ({ span, days: lastDays(7) });

/** The time it covers; null is all of it. A month is the calendar month, as on Home. */
export const spanRange = ({ span, days }: SpanChoice): DateRange | null =>
  span === "all" ? null : span === "month" ? monthRange() : span === "custom" ? periodRange(days) : lastDaysRange(span === "day" ? 1 : 7);

/** How it reads behind a figure: "Sales · Dec". */
export const spanName = ({ span, days }: SpanChoice, isBn: boolean): string =>
  span === "day"
    ? isBn ? "ɛnnɛ" : "today"
    : span === "month"
      ? new Date().toLocaleDateString("en-US", { month: "short" })
      : span === "all"
        ? isBn ? "nyinaa" : "all time"
        : daysText(span === "week" ? lastDays(7) : days, isBn);

interface SpanTabsProps {
  isBn: boolean;
  value: SpanChoice;
  onChange: (choice: SpanChoice) => void;
  /** Offers everything on record as well. */
  all?: boolean;
}

/** Home's row of periods for a page of its own: Today, Week, Month, Custom. */
export default function SpanTabs({ isBn, value, onChange, all }: SpanTabsProps) {
  const [picking, setPicking] = useState(false);
  return (
    <>
      <UTabs
        fit
        className={plain.edge}
        items={[
          { id: "day", label: isBn ? "Ɛnnɛ" : "Today" },
          { id: "week", label: isBn ? "Dapɛn" : "Week" },
          { id: "month", label: isBn ? "Bosome" : "Month" },
          ...(all ? [{ id: "all" as const, label: isBn ? "Nyinaa" : "All" }] : []),
          { id: "custom", label: value.span === "custom" ? daysText(value.days, isBn) : isBn ? "Pɔtee" : "Custom" },
        ]}
        value={value.span}
        onChange={(span: Span) => (span === "custom" ? setPicking(true) : onChange({ ...value, span }))}
      />
      {picking && (
        <CustomPeriodSheet
          isBn={isBn}
          value={value.days}
          onShow={days => {
            onChange({ span: "custom", days });
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}
