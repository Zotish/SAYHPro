import { useMemo } from "react";
import { useApp, cleanProductName, cleanProductNameBn } from "../context/AppContext";
import { calculateStockMovements, StockMovementStatus, recordTime, itemMatchesProduct, inRange } from "../utils/erpCalculations";
import { useKept } from "../context/Trail";
import usePageSearch from "../components/PageSearch";
import PeriodTabs, { type PeriodChoice } from "../components/PeriodTabs";
import PlainPage, { CutBar, Figure, HBar, Legend, Split, Thumb, plain } from "../components/PlainPage";
import { periodRange } from "../components/PeriodSheet";
import { daysInRange } from "../components/DateRangeCalendar";
import PlainSheet, { Hero, Row, mainButton } from "../components/SheetKit";
import TitleBar from "../components/TitleBar";

interface StockVelocityProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

const SPEEDS: Array<{ id: StockMovementStatus; en: string; bn: string; tone: string }> = [
  { id: "Fast Moving", en: "Fast", bn: "Ntɛm", tone: "bg-em-700" },
  { id: "Normal", en: "Normal", bn: "Daa", tone: "bg-em-300" },
  { id: "Slow Moving", en: "Slow", bn: "Brɛoo", tone: "bg-nv-300" },
  { id: "No Movement", en: "Not selling", bn: "Ɛntɔn", tone: "bg-ink" },
];

/** How fast every stocked item sells over a period, from real sales. */
export default function StockVelocity({ lang, setScreen }: StockVelocityProps) {
  const { products, sales, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [period, setPeriod] = useKept<PeriodChoice>("movement.period", 30);
  const [statusFilter, setStatusFilter] = useKept<"all" | StockMovementStatus>("movement.status", "all");
  const [search, setSearch] = useKept("movement.search", "");
  const { searchIcon, searchBelow, searchField } = usePageSearch({ isBn, value: search, onChange: setSearch, placeholder: isBn ? "Hwehwɛ nnoɔma" : "Search items" });
  const [openId, setOpenId] = useKept<number | null>("movement.open", null);

  const activePeriodDays = typeof period === "number" ? period : daysInRange(period.from, period.to);
  // The days picked under "Custom" count only their own sales; a usual span runs up to now
  const picked = useMemo(() => (typeof period === "number" ? null : periodRange(period)), [period]);
  const periodSales = useMemo(() => (picked ? sales.filter(s => inRange(recordTime(s), picked)) : sales), [sales, picked]);

  const movementList = useMemo(
    () =>
      calculateStockMovements({
        products,
        sales,
        periodDays: activePeriodDays,
        referenceDate: picked ? new Date(picked.end - 1) : undefined,
      }).sort((a, b) => b.quantitySold - a.quantitySold || a.productName.localeCompare(b.productName)),
    [products, sales, activePeriodDays, picked]
  );

  const q = search.toLowerCase().trim();
  const filteredList = useMemo(() => {
    return movementList.filter(item => {
      const matchStatus = statusFilter === "all" || item.status === statusFilter;
      const matchSearch =
        !q || item.productName.toLowerCase().includes(q) || (item.productNameBn && item.productNameBn.toLowerCase().includes(q));
      return matchStatus && matchSearch;
    });
  }, [movementList, statusFilter, q]);

  const speeds = SPEEDS.map(s => ({ id: s.id, label: isBn ? s.bn : s.en, tone: s.tone, value: movementList.filter(i => i.status === s.id).length }));
  const pickedSpeed = speeds.find(s => s.id === statusFilter);
  const unitsSold = movementList.reduce((s, i) => s + i.quantitySold, 0);
  const mostSold = Math.max(1, ...movementList.map(i => i.quantitySold));

  const open = openId !== null ? movementList.find(i => i.productId === openId) : undefined;
  const openProduct = open ? products.find(p => p.id === open.productId) : undefined;
  // The days picked can lie in the past; an item's last sale is still its latest one
  const lastSaleDate =
    picked && openProduct
      ? sales
          .filter(s => !isNaN(recordTime(s)) && s.items.some(i => itemMatchesProduct(i, openProduct)))
          .sort((a, b) => recordTime(b) - recordTime(a))[0]?.date
      : open?.lastSaleDate;
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const nameOf = (en: string, bn?: string) => (isBn && bn ? cleanProductNameBn(bn) : cleanProductName(en));

  // Money sitting on the shelf in items that sell slowly or not at all (at cost).
  const stuckValue = useMemo(
    () =>
      movementList
        .filter(i => i.status === "Slow Moving" || i.status === "No Movement")
        .reduce((s, i) => {
          const p = products.find(x => x.id === i.productId);
          return s + i.currentStock * (p?.buyPrice || 0);
        }, 0),
    [movementList, products]
  );

  // Units of the open item sold per day / week / month across the period, oldest first.
  const openBars = useMemo(() => {
    if (!openProduct) return [];
    const DAY = 86400000;
    const step = activePeriodDays <= 14 ? 1 : activePeriodDays <= 120 ? 7 : 30;
    const n = Math.ceil(activePeriodDays / step);
    const end = new Date();
    end.setHours(24, 0, 0, 0);
    const endMs = picked ? picked.end : end.getTime();
    const bars = Array.from({ length: n }, (_, k) => {
      const start = endMs - (n - k) * step * DAY;
      const d = new Date(picked ? Math.max(start, picked.start) : start);
      const label =
        step === 1
          ? d.toLocaleDateString("en-US", { weekday: "short" })
          : step === 7
            ? d.toLocaleDateString("en-US", { month: "short", day: "numeric" })
            : d.toLocaleDateString("en-US", { month: "short" });
      return { start, label, qty: 0 };
    });
    periodSales.forEach(sale => {
      const t = recordTime(sale);
      if (isNaN(t) || t < bars[0].start || t >= endMs) return;
      const idx = Math.min(n - 1, Math.floor((t - bars[0].start) / (step * DAY)));
      bars[idx].qty += sale.items.filter(i => itemMatchesProduct(i, openProduct)).reduce((s, i) => s + (i.qty || 0), 0);
    });
    return bars;
  }, [openProduct, periodSales, activePeriodDays, picked]);
  const barMax = Math.max(1, ...openBars.map(b => b.qty));
  const barStep = activePeriodDays <= 14 ? (isBn ? "Da biara" : "Per day") : activePeriodDays <= 120 ? (isBn ? "Dapɛn biara" : "Per week") : isBn ? "Bosome biara" : "Per month";

  return (
    <PlainPage bar={searchField}>
      <TitleBar>{searchIcon}</TitleBar>
      {searchBelow}

      <PeriodTabs
        lang={lang}
        value={period}
        onChange={setPeriod}
        options={[
          { days: 7, label: "Week", labelBn: "Dapɛn" },
          { days: 30, label: "30 Days", labelBn: "Nna 30" },
          { days: 90, label: "90 Days", labelBn: "Nna 90" },
        ]}
      />

      <Split
        folded={!!q}
        side={
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-col gap-1.5">
              <Figure big label={isBn ? "Wɔatɔn" : "Units sold"}>
                {tNum(r1(unitsSold))}
              </Figure>
              {stuckValue > 0 && <Figure label={isBn ? "Akorae a ɛtɔn brɛoo" : "Slow stock"}>{formatTaka(Math.round(stuckValue))}</Figure>}
            </div>
            {/* How many items sell at each speed. Tap a word to see only those */}
            <CutBar parts={speeds} />
            <Legend items={speeds.map(s => ({ ...s, value: tNum(s.value) }))} picked={pickedSpeed?.id} onPick={id => setStatusFilter(statusFilter === id ? "all" : id)} />
          </div>
        }
      >
        <section>
          {pickedSpeed && (
            <div className={`${plain.section} mb-2.5`}>
              <h2>
                {pickedSpeed.label} · <span className="num">{tNum(pickedSpeed.value)}</span>
              </h2>
              <button onClick={() => setStatusFilter("all")} className={plain.link}>
                {isBn ? "Hwɛ nyinaa" : "See all"} <span className="num">{tNum(movementList.length)}</span>
              </button>
            </div>
          )}
          {filteredList.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink/55">{sales.length === 0 ? (isBn ? "Tɔn biara nni hɔ" : "No sales yet") : isBn ? "Biribiara nni ha" : "No items here"}</p>
          ) : (
            <div className={plain.list}>
              {filteredList.map(item => (
                <button
                  key={item.productId}
                  onClick={() => setOpenId(item.productId)}
                  className="w-full py-2.5 flex items-center gap-3 border-b border-nv-100 text-left text-[15px] text-ink cursor-pointer"
                >
                  <Thumb src={products.find(x => x.id === item.productId)?.image} />
                  <span className="flex-1 min-w-0">
                    <span className="flex items-baseline justify-between gap-3 leading-5">
                      <span className="min-w-0 truncate">{nameOf(item.productName, item.productNameBn)}</span>
                      <span className="num font-medium flex-shrink-0">{tNum(r1(item.quantitySold))}</span>
                    </span>
                    <span className="block mt-1.5">
                      <HBar share={(item.quantitySold / mostSold) * 100} tone={speeds.find(s => s.id === item.status)?.tone} />
                    </span>
                    <span className="num mt-1 flex justify-between gap-3 text-[13px] leading-[18px] text-ink/55">
                      <span>{isBn ? `Aka ${tNum(r1(item.currentStock))}` : `${tNum(r1(item.currentStock))} left`}</span>
                      <span>
                        {item.currentStock <= 0
                          ? isBn ? "Asa" : "Out of stock"
                          : item.estimatedStockDurationDays === null
                          ? isBn ? "Ɛntɔn" : "Not selling"
                          : isBn
                          ? `Ɛbɛtena nna ${tNum(item.estimatedStockDurationDays)}`
                          : `Lasts ${tNum(item.estimatedStockDurationDays)} ${item.estimatedStockDurationDays === 1 ? "day" : "days"}`}
                      </span>
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </Split>

      {open ? (
        <PlainSheet
          isBn={isBn}
          onClose={() => setOpenId(null)}
          title={nameOf(open.productName, open.productNameBn)}
          footer={
            open.status === "Fast Moving" ? (
              <button onClick={() => setScreen("advisory")} className={mainButton}>
                {isBn ? "Hwɛ deɛ wobɛtɔ" : "See what to buy"}
              </button>
            ) : null
          }
        >
          <Hero label={isBn ? "Wɔatɔn" : "Sold"} right={openBars.length > 1 ? barStep : null}>
            {tNum(r1(open.quantitySold))} <span className="text-base font-normal tracking-normal text-ink/55">{open.unit}</span>
          </Hero>
          {openBars.length > 1 && (
            <div className="pb-2">
              <div className="flex items-end gap-1 h-24">
                {openBars.map((b, i) => (
                  <div key={i} className="flex-1 h-full flex flex-col justify-end items-center min-w-0" title={`${b.label}: ${b.qty}`}>
                    {b.qty > 0 && openBars.length <= 8 && <span className="num text-[11px] text-ink/55 mb-0.5">{tNum(r1(b.qty))}</span>}
                    <div
                      className={`w-full max-w-7 rounded-t ${b.qty > 0 ? "bg-em-700" : "bg-nv-100"}`}
                      style={{ height: b.qty > 0 ? `${Math.max(6, (b.qty / barMax) * 82)}%` : "3px" }}
                    />
                  </div>
                ))}
              </div>
              <div className="flex gap-1 mt-1.5">
                {openBars.map((b, i) => (
                  <div key={i} className="flex-1 min-w-0 text-center text-[11px] text-ink/55 truncate">
                    {openBars.length <= 8 || i % Math.ceil(openBars.length / 6) === 0 ? b.label : ""}
                  </div>
                ))}
              </div>
            </div>
          )}
          <Row label={isBn ? "Ɛbɛtena" : "Stock lasts"}>
            <span className="font-medium">
              {open.currentStock <= 0
                ? isBn
                  ? "Asa"
                  : "Out of stock"
                : open.estimatedStockDurationDays !== null
                  ? `~${tNum(open.estimatedStockDurationDays)} ${isBn ? "nna" : open.estimatedStockDurationDays === 1 ? "day" : "days"}`
                  : "—"}
            </span>
          </Row>
          <Row label={isBn ? "Aka wɔ dwaberem" : "In stock"}>{`${tNum(r1(open.currentStock))} ${open.unit}`}</Row>
          <Row label={isBn ? "Da biara" : "Per day"}>{`${tNum(open.avgUnitsPerDay)} ${open.unit}`}</Row>
          <Row label={isBn ? "Dapɛn biara" : "Per week"}>{`${tNum(open.avgUnitsPerWeek)} ${open.unit}`}</Row>
          <Row label={isBn ? "Mpɛn a wɔatɔ" : "Times sold"}>{`${tNum(open.timesSold)}× · ${tNum(open.salesPerWeek)}/${isBn ? "dapɛn" : "wk"}`}</Row>
          {open.freeQuantity > 0 ? <Row label={isBn ? "Kwa a wɔde maeɛ" : "Given free"}>{`${tNum(open.freeQuantity)} ${open.unit}`}</Row> : null}
          <Row label={isBn ? "Tɔn a ɛtwa toɔ" : "Last sale"} end={!openProduct}>
            {lastSaleDate || (isBn ? "Ɛntɔn da" : "None yet")}
          </Row>
          {openProduct ? (
            <Row label={isBn ? "Tɔn boɔ" : "Sell price"} end>
              {formatTaka(openProduct.sellPrice)}
            </Row>
          ) : null}
        </PlainSheet>
      ) : null}
    </PlainPage>
  );
}
