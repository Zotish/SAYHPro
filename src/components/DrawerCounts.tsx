import { useApp, type DrawerCount } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { MONEY, moneyName } from "./DrawerSheet";
import PlainSheet, { Hero, Row } from "./SheetKit";

/** The counts already made, newest first. */
export default function DrawerCounts({ isBn, onCount }: { isBn: boolean; onCount: () => void }) {
  const { drawerCounts, can, tNum, formatTaka } = useApp();
  const [openId, setOpenId] = useKept<string | null>("money.count", null);
  const open = drawerCounts.find(c => c.id === openId);

  const dayOf = (c: DrawerCount) => new Date(c.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const timeOf = (c: DrawerCount) => new Date(c.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const offOf = (c: DrawerCount) => Math.round((c.counted - c.expected) * 100) / 100;
  const offWord = (off: number) => (off < 0 ? (isBn ? "Asua" : "Short") : off > 0 ? (isBn ? "Aboro so" : "Over") : isBn ? "Ɛyɛ pɛ" : "Correct");

  if (drawerCounts.length === 0) {
    return (
      <div className="p-10 text-center text-sm text-ink/55">
        <div>{isBn ? "Wonkanee da" : "Not counted yet"}</div>
        {can("drawer") && (
          <button type="button" onClick={onCount} className="mt-2 py-1.5 text-[13px] font-medium text-em-700 cursor-pointer">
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
          <button key={c.id} type="button" onClick={() => setOpenId(c.id)} className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-nv-50 cursor-pointer">
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-ink truncate">{dayOf(c)}</span>
              <span className="block text-xs text-ink/50 truncate mt-0.5">{[timeOf(c), c.by].filter(Boolean).join(" · ")}</span>
            </span>
            <span className="text-right flex-shrink-0">
              <span className="block num text-sm font-bold text-ink">{formatTaka(c.counted)}</span>
              <span className="block num text-[11px] font-semibold text-ink">
                {offWord(off)} {off ? formatTaka(Math.abs(off)) : ""}
              </span>
            </span>
          </button>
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
        </PlainSheet>
      )}
    </>
  );
}
