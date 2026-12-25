import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, ChevronRight, Plus } from "lucide-react";
import { isReturn, useApp, type Sale } from "../context/AppContext";
import { useKept } from "../context/Trail";
import AddShopSheet from "../components/AddShopSheet";
import CustomPeriodSheet, { daysText } from "../components/CustomPeriodSheet";
import { lastDays, periodRange, type Period } from "../components/PeriodSheet";
import PlainPage, { BarRow, UTabs, plain } from "../components/PlainPage";
import SendStockSheet from "../components/SendStockSheet";
import { syncOthers } from "../sync/cloud";
import { readRecords } from "../sync/engine";
import { getSession } from "../utils/auth";
import { inRange, recordTime } from "../utils/erpCalculations";
import { nameOfShop, shopsFor } from "../utils/shops";
import { openShop, openShopId, recordsOf } from "../utils/shopStore";

type Span = "day" | "week" | "month" | "custom";

/** All the owner's shops on this phone: what each sold, one tap to open another, a new one, and stock from one to another. */
export default function Shops({ lang, setScreen }: { lang: "en" | "bn"; setScreen: (s: string) => void }) {
  const { sales, settings, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  const here = openShopId();
  const [span, setSpan] = useKept<Span>("shops.span", "day");
  const [custom, setCustom] = useKept<Period>("shops.days", () => lastDays(7));
  const [picking, setPicking] = useState(false);
  const [sheet, setSheet] = useState<"add" | "send" | null>(null);
  /** Goes up when the records of the other shops may be newer than what is on the page. */
  const [news, setNews] = useState(0);

  useEffect(() => {
    let on = true;
    void syncOthers().then(() => on && setNews(n => n + 1));
    return () => {
      on = false;
    };
  }, []);

  const shops = useMemo(
    () =>
      shopsFor(getSession()).map(s => ({
        id: s.id,
        name: s.id === here ? settings.shopName : nameOfShop(s),
        sales: s.id === here ? sales : ((readRecords(recordsOf(s.id), ["sales"]).sales || []) as Sale[]),
      })),
    [news, here, sales, settings.shopName]
  );
  const days = span === "custom" ? custom : lastDays(span === "day" ? 1 : span === "week" ? 7 : 30);
  const rows = useMemo(() => {
    const range = periodRange(days);
    return shops
      .map(s => {
        const mine = s.sales.filter(x => inRange(recordTime(x), range));
        return { ...s, total: mine.reduce((sum, x) => sum + x.grandTotal, 0), count: mine.filter(x => !isReturn(x)).length };
      })
      .sort((a, b) => b.total - a.total);
  }, [shops, days.from, days.to]);
  const total = rows.reduce((sum, r) => sum + r.total, 0);
  const most = Math.max(1, ...rows.map(r => r.total));
  const salesWord = (n: number) => (isBn ? `Tɔn ${tNum(n)}` : `${tNum(n)} ${n === 1 ? "sale" : "sales"}`);

  const open = (id: string) => {
    if (id === here) return setScreen("dashboard");
    // The owner is already at the phone: the other shop does not ask who it is again
    sessionStorage.setItem(`haid-user:${id}`, JSON.stringify("owner"));
    // It opens on its Home, whatever page the address asked for when the app started
    window.history.replaceState(window.history.state, "", window.location.pathname);
    openShop(id);
  };

  return (
    <PlainPage>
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
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <span className={plain.label}>{isBn ? "Dukan nyinaa tɔn" : "Sales, all shops"}</span>
          <span className={`num ${plain.label}`}>{salesWord(rows.reduce((sum, r) => sum + r.count, 0))}</span>
        </div>
        <div className={`${plain.big} mt-[3px] truncate`}>{formatTaka(total)}</div>
      </div>
      <div className="flex flex-col gap-4">
        {rows.map(r => (
          <BarRow
            key={r.id}
            label={r.name}
            value={formatTaka(r.total)}
            share={(Math.max(0, r.total) / most) * 100}
            sub={
              <span className="num">
                {salesWord(r.count)}
                {r.id === here ? (isBn ? " · Abue" : " · Open now") : ""}
              </span>
            }
            onClick={() => open(r.id)}
          />
        ))}
      </div>
      <div className={plain.list}>
        {rows.length > 1 && (
          <button onClick={() => setSheet("send")} className={`${plain.row} cursor-pointer`}>
            <span className="flex items-center gap-3">
              <ArrowLeftRight size={20} strokeWidth={1.8} className="text-em-700" aria-hidden />
              {isBn ? "Fa akorae kɔ" : "Send stock"}
            </span>
            <ChevronRight size={15} className="text-ink/30" />
          </button>
        )}
        <button onClick={() => setSheet("add")} className={`${plain.row} cursor-pointer`}>
          <span className="flex items-center gap-3">
            <Plus size={20} strokeWidth={1.8} className="text-em-700" aria-hidden />
            {isBn ? "Dukan foforɔ" : "Add a shop"}
          </span>
          <ChevronRight size={15} className="text-ink/30" />
        </button>
      </div>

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
      {sheet === "send" && <SendStockSheet isBn={isBn} shops={rows.filter(r => r.id !== here)} onClose={() => setSheet(null)} />}
      {sheet === "add" && (
        <AddShopSheet
          isBn={isBn}
          onClose={() => setSheet(null)}
          onAdded={() => {
            setSheet(null);
            setNews(n => n + 1);
          }}
        />
      )}
    </PlainPage>
  );
}
