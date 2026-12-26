import { Fragment, type ReactNode } from "react";
import { useApp } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { startOfDay } from "../utils/erpCalculations";
import { dayText } from "../utils/when";
import { plain } from "./PlainPage";

/** Lines before the rest fold behind "See all". */
const FIRST_LINES = 40;

interface DayRowsProps<T> {
  isBn: boolean;
  /** The list's own name: it is found again as it was left. */
  name: string;
  /** The newest first. */
  rows: T[];
  timeOf: (row: T) => number;
  amountOf: (row: T) => number;
  line: (row: T) => ReactNode;
  empty: string;
}

/** Records under the day they were made on, each day with what it comes to. */
export default function DayRows<T extends { id: string }>({ isBn, name, rows, timeOf, amountOf, line, empty }: DayRowsProps<T>) {
  const { formatTaka, tNum } = useApp();
  const [all, setAll] = useKept(`${name}.all`, false);
  if (!rows.length) return <p className="py-8 text-center text-sm text-ink/55">{empty}</p>;

  const day = (row: T) => {
    const t = timeOf(row);
    return isNaN(t) ? 0 : startOfDay(new Date(t)).getTime();
  };
  // The whole of a day, also when only its first lines show
  const sums = new Map<number, number>();
  for (const row of rows) sums.set(day(row), (sums.get(day(row)) || 0) + amountOf(row));
  const shown = all ? rows : rows.slice(0, FIRST_LINES);
  return (
    <div>
      {shown.map((row, i) => {
        const its = day(row);
        const first = i === 0 || day(shown[i - 1]) !== its;
        return (
          <Fragment key={row.id}>
            {first && (
              <div className={`${plain.section} ${i ? "pt-5" : ""} pb-2 border-b border-nv-100`}>
                <span>{its ? dayText(its, isBn) : "—"}</span>
                <span className="num">{formatTaka(Math.round((sums.get(its) || 0) * 100) / 100)}</span>
              </div>
            )}
            {line(row)}
          </Fragment>
        );
      })}
      {!all && rows.length > FIRST_LINES && (
        <button onClick={() => setAll(true)} className={`${plain.link} block py-3`}>
          {isBn ? "Hwɛ nyinaa" : "See all"} <span className="num">{tNum(rows.length)}</span>
        </button>
      )}
    </div>
  );
}
