import { useMemo } from "react";
import { Search, ChevronRight } from "lucide-react";
import { useApp, cleanProductName, cleanProductNameBn } from "../context/AppContext";
import { calculateStockMovements, StockMovementStatus, recordTime, itemMatchesProduct, inRange } from "../utils/erpCalculations";
import { useKept } from "../context/Trail";
import PeriodTabs, { type PeriodChoice } from "../components/PeriodTabs";
import { periodRange } from "../components/PeriodSheet";
import { daysInRange } from "../components/DateRangeCalendar";
import BottomSheet from "../components/BottomSheet";
import ProductThumb from "../components/ProductThumb";

interface StockVelocityProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

const STATUS_TEXT: Record<StockMovementStatus, { en: string; bn: string; tone: string }> = {
  "Fast Moving": { en: "Fast", bn: "Ntɛm", tone: "text-em-700" },
  Normal: { en: "Normal", bn: "Daa", tone: "text-ink/60" },
  "Slow Moving": { en: "Slow", bn: "Brɛoo", tone: "text-ink" },
  "No Movement": { en: "Not selling", bn: "Ɛntɔn", tone: "text-ink" },
};

const FILTERS: Array<{ id: "all" | StockMovementStatus; en: string; bn: string }> = [
  { id: "all", en: "All", bn: "Nyinaa" },
  { id: "Fast Moving", en: "Fast", bn: "Ntɛm" },
  { id: "Normal", en: "Normal", bn: "Daa" },
  { id: "Slow Moving", en: "Slow", bn: "Brɛoo" },
  { id: "No Movement", en: "Not selling", bn: "Ɛntɔn" },
];

/** How fast every stocked item sells over a period, from real sales. */
export default function StockVelocity({ lang, setScreen }: StockVelocityProps) {
  const { products, sales, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [period, setPeriod] = useKept<PeriodChoice>("movement.period", 30);
  const [statusFilter, setStatusFilter] = useKept<"all" | StockMovementStatus>("movement.status", "all");
  const [search, setSearch] = useKept("movement.search", "");
  const [openId, setOpenId] = useKept<number | null>("movement.open", null);

  const activePeriodDays = typeof period === "number" ? period : daysInRange(period.from, period.to);
  // The days picked under "Custom" count only their own sales; a usual span runs up to now
  const picked = useMemo(() => (typeof period === "number" ? null : periodRange(period)), [period]);
  const periodSales = useMemo(() => (picked ? sales.filter(s => inRange(recordTime(s), picked)) : sales), [sales, picked]);

  const movementList = useMemo(
    () =>
      calculateStockMovements({
        products,
        sales: periodSales,
        periodDays: activePeriodDays,
        referenceDate: picked ? new Date(picked.end) : undefined,
      }).sort((a, b) => b.quantitySold - a.quantitySold || a.productName.localeCompare(b.productName)),
    [products, periodSales, activePeriodDays, picked]
  );

  const filteredList = useMemo(() => {
    const q = search.toLowerCase().trim();
    return movementList.filter(item => {
      const matchStatus = statusFilter === "all" || item.status === statusFilter;
      const matchSearch =
        !q || item.productName.toLowerCase().includes(q) || (item.productNameBn && item.productNameBn.toLowerCase().includes(q));
      return matchStatus && matchSearch;
    });
  }, [movementList, statusFilter, search]);

  const count = (s: StockMovementStatus) => movementList.filter(i => i.status === s).length;
  const fastCount = count("Fast Moving");
  const stuckCount = count("Slow Moving") + count("No Movement");
  const unitsSold = movementList.reduce((s, i) => s + i.quantitySold, 0);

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
          ? d.toLocaleDateString("en-GB", { weekday: "short" })
          : step === 7
            ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
            : d.toLocaleDateString("en-GB", { month: "short" });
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

  const line = (l: string, v: string, tone = "text-ink") => (
    <div className="flex items-baseline justify-between gap-3 py-2.5">
      <span className="text-sm text-ink/60">{l}</span>
      <span className={`num text-sm font-semibold text-right ${tone}`}>{v}</span>
    </div>
  );

  return (
    <div className="max-w-3xl mx-auto p-3 sm:p-5 space-y-4 pb-6 lg:pb-8">
      {/* Period */}
      <div className="flex items-center justify-between gap-3 px-1">
        <span className="text-sm font-semibold text-ink">{isBn ? "Bere" : "Period"}</span>
        <PeriodTabs
          lang={lang}
          value={period}
          onChange={setPeriod}
          options={[
            { days: 7, label: "Week", labelBn: "Dapɛn" },
            { days: 30, label: "Month", labelBn: "Bosome" },
            { days: 90, label: "3 Months", labelBn: "Bosome 3" },
          ]}
        />
      </div>

      {/* Summary — the item count already sits on the list header below */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
        <div className="grid grid-cols-3 divide-x divide-nv-100">
          {[
            { l: isBn ? "Ɛtɔn ntɛm" : "Selling fast", v: tNum(fastCount) },
            {
              l: isBn ? "Ɛtɔn brɛoo" : "Selling slow",
              v: tNum(stuckCount),
              sub: stuckValue > 0 ? { l: isBn ? "Akorae" : "Stock", v: formatTaka(Math.round(stuckValue)) } : null,
            },
            { l: isBn ? "Wɔatɔn" : "Units sold", v: tNum(r1(unitsSold)) },
          ].map(c => (
            <div key={c.l} className="p-3.5 sm:p-5 min-w-0">
              <div className="text-[13px] font-medium text-ink/60 truncate">{c.l}</div>
              <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{c.v}</div>
              {"sub" in c && c.sub && (
                <div className="text-xs text-ink/55 mt-1 truncate">
                  {c.sub.l} <span className="num font-semibold text-ink">{c.sub.v}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* List */}
      <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
        <div className="p-3 space-y-2.5 border-b border-nv-100">
          <div className="flex items-baseline justify-between px-1">
            <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Nneɛma" : "Items"}</h3>
            <span className="num text-xs text-ink/50">{tNum(filteredList.length)}</span>
          </div>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={isBn ? "Hwehwɛ nnoɔma..." : "Search items"}
              className="w-full h-11 pl-9 pr-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden"
            />
          </div>
          <div className="overflow-x-auto -mx-3 px-3" style={{ scrollbarWidth: "none" }}>
            <div className="inline-flex items-center gap-4 border-b border-nv-200">
              {FILTERS.map(f => (
                <button
                  key={f.id}
                  onClick={() => setStatusFilter(f.id)}
                  className={`pb-2 -mb-px text-xs whitespace-nowrap border-b-2 cursor-pointer ${
                    statusFilter === f.id ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"
                  }`}
                >
                  {isBn ? f.bn : f.en}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredList.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink/55">
            {sales.length === 0
              ? isBn
                ? "Tɔn biara nni hɔ. Sɛ woatɔn a, ɛbɛba ha."
                : "No sales yet. Movement shows up here once you start selling."
              : isBn
                ? "Biribiara nni ha."
                : "No items here."}
          </div>
        ) : (
          <div className="divide-y divide-nv-100">
            {filteredList.map(item => {
              const p = products.find(x => x.id === item.productId);
              const t = STATUS_TEXT[item.status];
              return (
                <button
                  key={item.productId}
                  onClick={() => setOpenId(item.productId)}
                  className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer"
                >
                  <ProductThumb
                    src={p?.image}
                    alt={item.productName}
                    className="w-11 h-11 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                    sizeClass="text-xl"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-ink truncate">{nameOf(item.productName, item.productNameBn)}</div>
                    <div className="text-xs text-ink/50 truncate mt-0.5">
                      <span className={`font-semibold ${t.tone}`}>{isBn ? t.bn : t.en}</span> · {isBn ? "Aka" : "Left"} {tNum(r1(item.currentStock))}
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className="num text-sm font-bold text-ink">
                      {isBn ? "Atɔn" : "Sold"} {tNum(r1(item.quantitySold))}
                    </div>
                    <div className="num text-xs text-ink/50">
                      {item.currentStock <= 0 ? (
                        <span className="text-ink">{isBn ? "Asa" : "Out of stock"}</span>
                      ) : item.estimatedStockDurationDays !== null ? (
                        `${isBn ? "ɛbɛtena" : "lasts"} ~${tNum(item.estimatedStockDurationDays)} ${isBn ? "nna" : item.estimatedStockDurationDays === 1 ? "day" : "days"}`
                      ) : (
                        "—"
                      )}
                    </div>
                  </div>
                  <ChevronRight size={16} className="text-ink/25 flex-shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </div>

      <BottomSheet
        open={!!open}
        onClose={() => setOpenId(null)}
        title={open ? nameOf(open.productName, open.productNameBn) : ""}
        footer={
          open && open.status === "Fast Moving" ? (
            <button
              onClick={() => setScreen("advisory")}
              className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 text-white text-sm font-bold cursor-pointer"
            >
              {isBn ? "Hwɛ deɛ wobɛtɔ" : "See what to buy"}
            </button>
          ) : null
        }
      >
        {open && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 divide-x divide-nv-100 rounded-2xl border border-nv-200">
              <div className="p-4">
                <div className="text-xs text-ink/55">{isBn ? "Wɔatɔn" : "Sold"}</div>
                <div className="num text-xl font-bold text-ink mt-1">
                  {tNum(r1(open.quantitySold))} <span className="text-sm font-medium text-ink/50">{open.unit}</span>
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-ink/55">{isBn ? "Ɛbɛtena" : "Stock lasts"}</div>
                <div className="num text-xl font-bold text-ink mt-1">
                  {open.currentStock <= 0
                    ? isBn
                      ? "Asa"
                      : "Out of stock"
                    : open.estimatedStockDurationDays !== null
                      ? `~${tNum(open.estimatedStockDurationDays)} ${isBn ? "nna" : open.estimatedStockDurationDays === 1 ? "day" : "days"}`
                      : "—"}
                </div>
              </div>
            </div>
            {openBars.length > 1 && (
              <div>
                <div className="flex items-baseline justify-between mb-2">
                  <span className="text-xs font-semibold text-ink/70">{isBn ? "Deɛ wɔatɔn" : "Sold"}</span>
                  <span className="text-xs text-ink/45">{barStep}</span>
                </div>
                <div className="flex items-end gap-1 h-24">
                  {openBars.map((b, i) => (
                    <div key={i} className="flex-1 h-full flex flex-col justify-end items-center min-w-0" title={`${b.label}: ${b.qty}`}>
                      {b.qty > 0 && openBars.length <= 8 && <span className="num text-[10px] text-ink/50 mb-0.5">{tNum(r1(b.qty))}</span>}
                      <div
                        className={`w-full max-w-7 rounded-t ${b.qty > 0 ? "bg-em-600" : "bg-nv-100"}`}
                        style={{ height: b.qty > 0 ? `${Math.max(6, (b.qty / barMax) * 82)}%` : "3px" }}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex gap-1 mt-1.5">
                  {openBars.map((b, i) => (
                    <div key={i} className="flex-1 min-w-0 text-center text-[10px] text-ink/45 truncate">
                      {openBars.length <= 8 || i % Math.ceil(openBars.length / 6) === 0 ? b.label : ""}
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="divide-y divide-nv-100 border-y border-nv-100">
              {line(isBn ? "Aka wɔ dwaberem" : "In stock", `${tNum(r1(open.currentStock))} ${open.unit}`)}
              {line(isBn ? "Da biara" : "Per day", `${tNum(open.avgUnitsPerDay)} ${open.unit}`)}
              {line(isBn ? "Dapɛn biara" : "Per week", `${tNum(open.avgUnitsPerWeek)} ${open.unit}`)}
              {line(isBn ? "Mpɛn a wɔatɔ" : "Times sold", `${tNum(open.timesSold)}× · ${tNum(open.salesPerWeek)}/${isBn ? "dapɛn" : "wk"}`)}
              {open.freeQuantity > 0 && line(isBn ? "Kwa a wɔde maeɛ" : "Given free", `${tNum(open.freeQuantity)} ${open.unit}`)}
              {line(isBn ? "Tɔn a ɛtwa toɔ" : "Last sale", lastSaleDate || (isBn ? "Ɛntɔn da" : "None yet"))}
              {openProduct && line(isBn ? "Tɔn boɔ" : "Sell price", formatTaka(openProduct.sellPrice))}
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
