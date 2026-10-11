import { useState, useMemo } from "react";
import { ArrowLeft, Clock, Search, Calendar, ChevronRight, AlertCircle } from "lucide-react";
import { useApp, cleanProductName, cleanProductNameBn } from "../context/AppContext";
import { calculateStockMovements, StockMovementStatus } from "../utils/erpCalculations";

interface StockVelocityProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

export default function StockVelocity({ lang, setScreen, onBack }: StockVelocityProps) {
  const { products, sales, tNum } = useApp();
  const isBn = lang === "bn";

  const [periodPreset, setPeriodPreset] = useState<"7" | "30" | "90" | "custom">("30");
  const [customDays, setCustomDays] = useState<number>(45);
  const [statusFilter, setStatusFilter] = useState<"all" | StockMovementStatus>("all");
  const [search, setSearch] = useState("");

  const activePeriodDays = periodPreset === "custom" ? customDays : Number(periodPreset);

  const movementList = useMemo(() => {
    return calculateStockMovements({
      products,
      sales,
      periodDays: activePeriodDays,
    });
  }, [products, sales, activePeriodDays]);

  const filteredList = useMemo(() => {
    return movementList.filter(item => {
      const matchStatus = statusFilter === "all" || item.status === statusFilter;
      const q = search.toLowerCase().trim();
      const matchSearch =
        !q ||
        item.productName.toLowerCase().includes(q) ||
        (item.productNameBn && item.productNameBn.toLowerCase().includes(q));
      return matchStatus && matchSearch;
    });
  }, [movementList, statusFilter, search]);

  const fastCount = movementList.filter(i => i.status === "Fast Moving").length;
  const normalCount = movementList.filter(i => i.status === "Normal").length;
  const slowCount = movementList.filter(i => i.status === "Slow Moving").length;
  const noMovementCount = movementList.filter(i => i.status === "No Movement").length;

  const handleBack = () => {
    if (onBack) onBack();
    else setScreen("inventory");
  };

  const statusBadge = (status: StockMovementStatus) => {
    switch (status) {
      case "Fast Moving":
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-em-50 text-em-800 border border-em-200">⚡ Fast Moving</span>;
      case "Normal":
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-nv-100 text-ink border border-nv-200">● Normal</span>;
      case "Slow Moving":
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">🐢 Slow Moving</span>;
      case "No Movement":
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-nv-100 text-nv-500 border border-nv-200">○ No Movement</span>;
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-3 sm:p-5 space-y-4 pb-28 lg:pb-12 select-none">
      {/* Header */}
      <div className="flex items-center justify-between bg-white px-4 py-3 rounded-2xl border border-nv-200 shadow-2xs">
        <div className="flex items-center gap-3">
          <button
            onClick={handleBack}
            className="w-9 h-9 rounded-full bg-nv-100 hover:bg-nv-200 active:bg-nv-300 flex items-center justify-center text-ink transition-colors cursor-pointer"
            title={isBn ? "San Kɔ Akyi" : "Go Back"}
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h1 className="font-display font-bold text-base text-ink">
              {isBn ? "Nnoɔma Kɔ Ntɛm (Stock Movement Rates)" : "Rates of Stock Movement"}
            </h1>
            <p className="text-[11px] text-ink/60">
              {isBn ? "Hwɛ nnoɔma a ɛrekɔ ntɛm ne deɛ agyina hɔ" : "Track how quickly each inventory product is selling in real numbers"}
            </p>
          </div>
        </div>

        {/* Period Selector: 7D / 30D / 90D / Custom */}
        <div className="flex items-center gap-1 bg-nv-100 p-1 rounded-xl">
          {(["7", "30", "90"] as const).map(p => (
            <button
              key={p}
              onClick={() => setPeriodPreset(p)}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                periodPreset === p ? "bg-white text-ink shadow-2xs" : "text-ink/60 hover:text-ink"
              }`}
            >
              {p}D
            </button>
          ))}
          <button
            onClick={() => setPeriodPreset("custom")}
            className={`px-2 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
              periodPreset === "custom" ? "bg-white text-ink shadow-2xs" : "text-ink/60 hover:text-ink"
            }`}
          >
            {isBn ? "Pɔtee" : "Custom"}
          </button>
        </div>
      </div>

      {/* Custom Days Input if Custom is active */}
      {periodPreset === "custom" && (
        <div className="bg-white p-3 rounded-2xl border border-nv-200 shadow-2xs flex items-center gap-3 text-xs">
          <span className="font-semibold text-ink">Custom Period:</span>
          <input
            type="number"
            min="1"
            max="365"
            value={customDays}
            onChange={e => setCustomDays(Math.max(1, Number(e.target.value)))}
            className="w-20 px-2 py-1 bg-nv-50 border border-nv-200 rounded-lg text-ink font-bold text-center"
          />
          <span className="text-ink/60">days</span>
        </div>
      )}

      {/* Number Benchmark Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
        <button
          onClick={() => setStatusFilter(statusFilter === "Fast Moving" ? "all" : "Fast Moving")}
          className={`bg-white p-3 rounded-2xl border text-left shadow-2xs transition-all cursor-pointer ${
            statusFilter === "Fast Moving" ? "border-em-500 ring-2 ring-em-500/20" : "border-nv-200"
          }`}
        >
          <span className="text-[11px] text-ink/60 font-semibold block">⚡ Fast Moving</span>
          <span className="num font-extrabold text-xl text-em-700">{tNum(fastCount)}</span>
          <span className="text-[10px] text-ink/50 block">≤ 10 days duration</span>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === "Normal" ? "all" : "Normal")}
          className={`bg-white p-3 rounded-2xl border text-left shadow-2xs transition-all cursor-pointer ${
            statusFilter === "Normal" ? "border-nv-500 ring-2 ring-nv-500/20" : "border-nv-200"
          }`}
        >
          <span className="text-[11px] text-ink/60 font-semibold block">● Normal</span>
          <span className="num font-extrabold text-xl text-ink">{tNum(normalCount)}</span>
          <span className="text-[10px] text-ink/50 block">11–30 days duration</span>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === "Slow Moving" ? "all" : "Slow Moving")}
          className={`bg-white p-3 rounded-2xl border text-left shadow-2xs transition-all cursor-pointer ${
            statusFilter === "Slow Moving" ? "border-amber-500 ring-2 ring-amber-500/20" : "border-nv-200"
          }`}
        >
          <span className="text-[11px] text-ink/60 font-semibold block">🐢 Slow Moving</span>
          <span className="num font-extrabold text-xl text-amber-800">{tNum(slowCount)}</span>
          <span className="text-[10px] text-ink/50 block">&gt; 30 days duration</span>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === "No Movement" ? "all" : "No Movement")}
          className={`bg-white p-3 rounded-2xl border text-left shadow-2xs transition-all cursor-pointer ${
            statusFilter === "No Movement" ? "border-nv-400 ring-2 ring-nv-400/20" : "border-nv-200"
          }`}
        >
          <span className="text-[11px] text-ink/60 font-semibold block">○ No Movement</span>
          <span className="num font-extrabold text-xl text-nv-500">{tNum(noMovementCount)}</span>
          <span className="text-[10px] text-ink/50 block">0 sold in {activePeriodDays} days</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-3 rounded-2xl border border-nv-200 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-2.5">
        <div className="relative w-full sm:w-72">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={isBn ? "Hwehwɛ nnoɔma..." : "Search products..."}
            className="w-full pl-9 pr-3 py-1.5 bg-nv-50 border border-nv-200 rounded-xl text-xs text-ink focus:border-em-600 focus:outline-hidden"
          />
        </div>

        <div className="flex items-center gap-1 w-full sm:w-auto overflow-x-auto text-xs">
          <span className="text-ink/60 text-[11px] font-semibold mr-1">Status:</span>
          {(["all", "Fast Moving", "Normal", "Slow Moving", "No Movement"] as const).map(st => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                statusFilter === st ? "bg-em-700 text-white" : "bg-nv-100 text-ink hover:bg-nv-200"
              }`}
            >
              {st === "all" ? (isBn ? "Nyinaa" : "All") : st}
            </button>
          ))}
        </div>
      </div>

      {/* Numerical Data Table */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
        {filteredList.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <AlertCircle size={28} className="mx-auto text-nv-400" />
            <p className="text-xs font-semibold text-ink">
              {sales.length === 0
                ? "No sales history is available yet. Stock movement data will appear after sales are recorded."
                : "No products match your selected filter."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-nv-50/75 border-b border-nv-200 text-[11px] font-bold text-ink/70 uppercase tracking-wider">
                  <th className="py-2.5 px-3.5">Product Name</th>
                  <th className="py-2.5 px-3">Current Stock</th>
                  <th className="py-2.5 px-3">Sold ({activePeriodDays}D)</th>
                  <th className="py-2.5 px-3">Avg / Day</th>
                  <th className="py-2.5 px-3">Avg / Week</th>
                  <th className="py-2.5 px-3">Last Sale Date</th>
                  <th className="py-2.5 px-3">Est. Duration</th>
                  <th className="py-2.5 px-3.5 text-right">Movement Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nv-100">
                {filteredList.map(item => (
                  <tr key={item.productId} className="hover:bg-nv-50/60 transition-colors">
                    <td className="py-3 px-3.5 font-bold text-ink">
                      <div>{cleanProductName(item.productName)}</div>
                      {item.productNameBn && (
                        <div className="text-[10px] text-ink/50 font-normal">{cleanProductNameBn(item.productNameBn)}</div>
                      )}
                    </td>
                    <td className="py-3 px-3 font-semibold text-ink">
                      {tNum(item.currentStock)} {item.unit}
                    </td>
                    <td className="py-3 px-3 font-bold text-ink">
                      {tNum(item.quantitySold)} {item.unit}
                    </td>
                    <td className="py-3 px-3 num font-medium text-ink">
                      {tNum(item.avgUnitsPerDay)} /day
                    </td>
                    <td className="py-3 px-3 num font-medium text-ink">
                      {tNum(item.avgUnitsPerWeek)} /wk
                    </td>
                    <td className="py-3 px-3 text-ink/70">
                      {item.lastSaleDate || "—"}
                    </td>
                    <td className="py-3 px-3">
                      {item.estimatedStockDurationDays !== null ? (
                        <span className="font-semibold text-ink">
                          ~{tNum(item.estimatedStockDurationDays)} days
                        </span>
                      ) : (
                        <span className="text-ink/40">Insufficient sales</span>
                      )}
                    </td>
                    <td className="py-3 px-3.5 text-right">
                      {statusBadge(item.status)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
