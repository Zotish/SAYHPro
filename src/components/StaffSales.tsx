import { useMemo, useState } from "react";
import { isReturn, useApp } from "../context/AppContext";
import { useKept } from "../context/Trail";
import CustomPeriodSheet, { daysText } from "./CustomPeriodSheet";
import { BarRow, UTabs, plain } from "./PlainPage";
import { lastDays, periodRange, type Period } from "./PeriodSheet";
import PlainSheet from "./SheetKit";
import { returnMarks, returnWord } from "../utils/returns";
import { salesBySeller } from "../utils/staffSales";

interface StaffSalesProps {
  isBn: boolean;
  setScreen: (s: string) => void;
}

type Span = "day" | "week" | "month" | "custom";

/** Reports > Staff: what each person sold, and their sales behind each bar. */
export default function StaffSales({ isBn, setScreen }: StaffSalesProps) {
  const { sales, settings, employees, setCurrentInvoice, tNum, formatTaka } = useApp();
  const [span, setSpan] = useKept<Span>("staff.span", "week");
  const [custom, setCustom] = useKept<Period>("staff.days", () => lastDays(7));
  const [picking, setPicking] = useState(false);
  const [openId, setOpenId] = useKept<string | null>("staff.person", null);

  const days = span === "custom" ? custom : lastDays(span === "day" ? 1 : span === "week" ? 7 : 30);
  const people = useMemo(() => salesBySeller(sales, periodRange(days)), [sales, days.from, days.to]);
  const marks = useMemo(() => returnMarks(sales), [sales]);
  const top = Math.max(1, ...people.map(p => p.total));

  // Today's name of the person: it may have been corrected since the sale
  const nameOf = (p: { id: string; name: string }) =>
    p.id === "owner"
      ? settings.ownerName || p.name
      : employees.find(e => String(e.id) === p.id)?.[isBn ? "nameBn" : "name"] || p.name || (isBn ? "Din nni ho" : "No name");
  const person = people.find(p => p.id === openId);

  return (
    <div className="flex flex-col gap-5">
      <UTabs
        fit
        className={plain.edge}
        items={[
          { id: "day", label: isBn ? "Ɛnnɛ" : "Today" },
          { id: "week", label: isBn ? "Dapɛn" : "Week" },
          { id: "month", label: isBn ? "Bosome" : "Month" },
          { id: "custom", label: span === "custom" ? daysText(custom, isBn) : "Custom" },
        ]}
        value={span}
        onChange={id => (id === "custom" ? setPicking(true) : setSpan(id))}
      />
      {people.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink/55">{isBn ? "Obiara ntɔnee hwee" : "No sales in these days"}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {people.map(p => (
            <BarRow
              key={p.id}
              label={nameOf(p)}
              value={formatTaka(p.total)}
              share={(Math.max(0, p.total) / top) * 100}
              sub={
                <span className="num">
                  {isBn ? `Tɔn ${tNum(p.count)}` : `${tNum(p.count)} ${p.count === 1 ? "sale" : "sales"}`}
                </span>
              }
              onClick={() => setOpenId(p.id)}
            />
          ))}
        </div>
      )}

      {person && (
        <PlainSheet isBn={isBn} onClose={() => setOpenId(null)} title={nameOf(person)}>
          {person.sales.map((s, i) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setCurrentInvoice(s);
                setScreen("invoice");
              }}
              className={`w-full flex items-center justify-between gap-3 py-3 text-left text-[15px] text-ink cursor-pointer ${i < person.sales.length - 1 ? "border-b border-nv-100" : ""}`}
            >
              <span className="min-w-0">
                <span className="block truncate">{s.customer}</span>
                <span className="block num text-[13px] text-ink/55 truncate">
                  {s.invoiceNo} · {s.date} {s.time}
                </span>
              </span>
              <span className="text-right flex-shrink-0">
                <span className={`block num ${marks.get(s.id) === "all" ? "text-ink/45" : ""}`}>{formatTaka(s.grandTotal)}</span>
                {isReturn(s) || marks.has(s.id) ? <span className="block text-[13px] text-ink/55">{returnWord(marks.get(s.id), isBn)}</span> : null}
              </span>
            </button>
          ))}
        </PlainSheet>
      )}
      {picking && (
        <CustomPeriodSheet
          isBn={isBn}
          value={custom}
          onShow={p => {
            setCustom(p);
            setSpan("custom");
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}
