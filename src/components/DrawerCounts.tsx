import { paymentLabel, useApp, type DrawerCount } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { usePrintedPages } from "../utils/printPages";
import { shiftReport } from "../utils/shiftReport";
import { printShiftReport } from "../utils/tickets";
import { MONEY, moneyName } from "./DrawerSheet";
import { ListRow, plain } from "./PlainPage";
import PlainSheet, { Hero, Part, Row, greenLink } from "./SheetKit";

/** The counts already made, newest first. */
export default function DrawerCounts({ isBn, onCount }: { isBn: boolean; onCount: () => void }) {
  const { drawerCounts, sales, settings, can, tNum, formatTaka } = useApp();
  const [openId, setOpenId] = useKept<string | null>("money.count", null);
  const open = drawerCounts.find(c => c.id === openId);
  const shift = open && shiftReport(open, drawerCounts, sales);
  usePrintedPages();

  const dayOf = (c: { at: string | number }) => new Date(c.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const timeOf = (c: { at: string | number }) => new Date(c.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const offOf = (c: DrawerCount) => Math.round((c.counted - c.expected) * 100) / 100;
  const offWord = (off: number) => (off < 0 ? (isBn ? "Asua" : "Short") : off > 0 ? (isBn ? "Aboro so" : "Over") : isBn ? "Ɛyɛ pɛ" : "Correct");

  if (drawerCounts.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-ink/55">
        <div>{isBn ? "Wonkanee da" : "Not counted yet"}</div>
        {can("drawer") && (
          <button type="button" onClick={onCount} className={`${plain.link} mt-1 py-2 px-3`}>
            {isBn ? "Kan sika adaka no" : "Count drawer"}
          </button>
        )}
      </div>
    );
  }
  return (
    <>
      {drawerCounts.map(c => {
        const off = offOf(c);
        return (
          <ListRow
            key={c.id}
            name={dayOf(c)}
            sub={[timeOf(c), c.by].filter(Boolean).join(" · ")}
            value={formatTaka(c.counted)}
            valueSub={`${offWord(off)}${off ? ` ${formatTaka(Math.abs(off))}` : ""}`}
            onClick={() => setOpenId(c.id)}
          />
        );
      })}
      {open && (
        <PlainSheet isBn={isBn} onClose={() => setOpenId(null)} title={isBn ? "Sika adaka" : "Drawer count"}>
          <Hero label={isBn ? "Sika a wɔkanee" : "Cash counted"}>{formatTaka(open.counted)}</Hero>
          <Row label={isBn ? "Nwoma no kyerɛ" : "Should be"}>{formatTaka(open.expected)}</Row>
          <Row label={offOf(open) ? offWord(offOf(open)) : isBn ? "Nsonsonoeɛ" : "Difference"}>{formatTaka(Math.abs(offOf(open)))}</Row>
          <Row label={isBn ? "Da" : "Date"}>
            {dayOf(open)} · {timeOf(open)}
          </Row>
          {open.by ? <Row label={isBn ? "Deɛ ɔkanee" : "Counted by"}>{open.by}</Row> : null}
          {open.note ? <Row label={isBn ? "Nkyerɛkyerɛmu" : "Note"}>{open.note}</Row> : null}
          {open.notes
            ? MONEY.filter(n => open.notes?.[String(n)]).map(n => (
                <Row key={n} label={moneyName(n)}>
                  {tNum(open.notes![String(n)])}
                </Row>
              ))
            : null}
          {shift ? (
            <>
              <Part>{isBn ? "Shift amanneɛbɔ" : "Shift report"}</Part>
              <Row label={isBn ? "Efi" : "From"}>
                {dayOf({ at: shift.from })} · {timeOf({ at: shift.from })}
              </Row>
              <Row label={isBn ? "Tɔn" : "Sales"}>{tNum(shift.count)}</Row>
              {shift.paid.map(p => (
                <Row key={p.id} label={p.id === "due" ? (isBn ? "Bosea" : "On credit") : paymentLabel(p.id)}>
                  {formatTaka(p.amount)}
                </Row>
              ))}
              {shift.discounts ? <Row label={isBn ? "Boɔ so teɛ" : "Discounts"}>{formatTaka(shift.discounts)}</Row> : null}
              {shift.returns ? <Row label={isBn ? "Asan aba" : "Returned"}>{formatTaka(shift.returns)}</Row> : null}
              {shift.drawerIn === undefined ? null : <Row label={isBn ? "Akɔ adaka mu" : "Into the drawer"}>{formatTaka(shift.drawerIn)}</Row>}
              {shift.drawerOut === undefined ? null : <Row label={isBn ? "Afiri adaka mu" : "Out of the drawer"}>{formatTaka(shift.drawerOut)}</Row>}
              <Row label={isBn ? "Tɔn nyinaa" : "Total sales"} sum end>
                {formatTaka(shift.total)}
              </Row>
              <button type="button" onClick={() => printShiftReport(open, shift, settings)} className={`${greenLink} h-11 pr-6`}>
                {isBn ? "Tintim" : "Print"}
              </button>
            </>
          ) : null}
        </PlainSheet>
      )}
    </>
  );
}
