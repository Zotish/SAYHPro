import { useMemo, useState } from "react";
import { Plus, Minus, X } from "lucide-react";
import { useApp, Product, cleanProductName } from "../context/AppContext";
import { predictVolumeScenario, productSalesRate, VolumeScenarioResult } from "../utils/erpCalculations";
import PeriodTabs from "../components/PeriodTabs";
import BottomSheet from "../components/BottomSheet";

interface VolumeSimulatorProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

interface ScenarioRow {
  key: number;
  productId: number;
  packs: number;
  unitsPerPack: number;
  costPerPack: number;
  sellPrice: number;
}

const rowFor = (p: Product, packs: number, key: number): ScenarioRow => {
  const unitsPerPack = Math.max(1, p.packSize || 1);
  return { key, productId: p.id, packs, unitsPerPack, costPerPack: Math.round(p.buyPrice * unitsPerPack * 100) / 100, sellPrice: p.sellPrice };
};

const RISK_TONE: Record<VolumeScenarioResult["risk"], string> = {
  low: "text-em-700",
  medium: "text-ink",
  high: "text-ink",
  unknown: "text-ink/45",
};

const field = "num w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm font-semibold text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";

/**
 * Feature 2 — "what happens to my business if I buy X cartons of this at the
 * wholesaler?" Compare quantities of one item, or different items side by side.
 */
export default function VolumeSimulator({ lang }: VolumeSimulatorProps) {
  const { products, sales, accounts, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  const stocked = useMemo(() => products.filter(p => p.type !== "service"), [products]);

  // Start with the best-selling item, in three quantities
  const starter = useMemo(() => {
    const ranked = stocked
      .map(p => ({ p, rate: productSalesRate(p, sales, 30).ratePerDay }))
      .sort((a, b) => b.rate - a.rate);
    return ranked[0]?.p || stocked[0];
  }, [stocked, sales]);

  const [horizon, setHorizon] = useState(14);
  const [rows, setRows] = useState<ScenarioRow[]>(() =>
    starter ? [rowFor(starter, 1, 1), rowFor(starter, 3, 2), rowFor(starter, 6, 3)] : []
  );
  const [editKey, setEditKey] = useState<number | null>(null);

  const cashOnHand = accounts.reduce((s, a) => s + a.balance, 0);

  const results = rows.map(r => {
    const p = stocked.find(x => x.id === r.productId);
    const rate = p ? productSalesRate(p, sales, 30) : null;
    const result = predictVolumeScenario(
      {
        productName: p ? cleanProductName(p.name) : "—",
        packs: r.packs,
        unitsPerPack: r.unitsPerPack,
        costPerPack: r.costPerPack,
        sellPricePerUnit: r.sellPrice,
        ratePerDay: rate && rate.ratePerDay > 0 ? rate.ratePerDay : null,
      },
      { horizonDays: horizon, cashAvailable: cashOnHand }
    );
    return { row: r, product: p, result };
  });

  // Best = most profit earned inside the horizon, among options that don't lock cash for long
  const bestKey = useMemo(() => {
    const ok = results.filter(x => x.result.risk === "low" || x.result.risk === "medium");
    const pool = ok.length ? ok : results;
    const best = pool.slice().sort((a, b) => b.result.profitInHorizon - a.result.profitInHorizon || a.result.totalInvestment - b.result.totalInvestment)[0];
    return best && best.result.profitInHorizon > 0 ? best.row.key : null;
  }, [results]);
  const bestIdx = results.findIndex(x => x.row.key === bestKey);
  const best = bestIdx >= 0 ? results[bestIdx] : null;

  const update = (key: number, patch: Partial<ScenarioRow>) => setRows(prev => prev.map(r => (r.key === key ? { ...r, ...patch } : r)));
  const changeProduct = (key: number, productId: number) => {
    const p = stocked.find(x => x.id === productId);
    if (p) setRows(prev => prev.map(r => (r.key === key ? rowFor(p, r.packs, key) : r)));
  };
  const addRow = () => {
    const base = stocked.find(p => !rows.some(r => r.productId === p.id)) || starter;
    if (base) setRows(prev => [...prev, rowFor(base, 2, Date.now())]);
  };

  const num = (v: string) => Math.max(0, Number(v) || 0);
  const letter = (i: number) => String.fromCharCode(65 + i);
  const riskLabel = (r: VolumeScenarioResult["risk"]) =>
    r === "low" ? (isBn ? "Bɛtɔn ntɛm" : "Sells in time") : r === "medium" ? (isBn ? "Ɛbɛkyɛ kakra" : "Slower") : r === "high" ? (isBn ? "Sika bɛkyere" : "Cash locked") : isBn ? "Tɔn nsɛm nni hɔ" : "No sales history";
  const unitsWord = isBn ? "nneɛma" : "units";
  const daysWord = isBn ? "nna" : "days";

  const editing = results.find(x => x.row.key === editKey) || null;
  const editIdx = results.findIndex(x => x.row.key === editKey);

  const line = (l: string, v: string, tone = "text-ink") => (
    <div className="flex justify-between items-baseline gap-3 py-2">
      <span className="text-ink/55">{l}</span>
      <span className={`num text-right font-semibold ${tone}`}>{v}</span>
    </div>
  );

  return (
    <div className="max-w-5xl mx-auto p-3 sm:p-5 space-y-4 pb-6 lg:pb-8">
      {/* Summary */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs">
        <div className="px-4 sm:px-5 py-3 border-b border-nv-100">
          <PeriodTabs
            lang={lang}
            value={horizon}
            onChange={setHorizon}
            maxDays={180}
            customPresets={[10, 21, 45, 60, 90]}
            fullWidth
            options={[
              { days: 7, label: "Week", labelBn: "Dapɛn" },
              { days: 14, label: "2 Weeks", labelBn: "Dapɛn 2" },
              { days: 30, label: "Month", labelBn: "Bosome" },
            ]}
          />
        </div>
        <div className="grid grid-cols-2 divide-x divide-nv-100">
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Eyi na eye" : "Best pick"}</div>
            {best ? (
              <>
                <div className="num text-lg sm:text-xl font-medium tracking-tight text-em-700 mt-1 truncate">+{formatTaka(Math.round(best.result.profitInHorizon))}</div>
                <div className="text-xs text-ink/55 mt-1.5 truncate">
                  {isBn ? "Kwan" : "Scenario"} <span className="font-semibold text-ink">{letter(bestIdx)}</span>
                </div>
              </>
            ) : (
              <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink/40 mt-1">—</div>
            )}
          </div>
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Wo sika" : "Your cash"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(Math.round(cashOnHand))}</div>
          </div>
        </div>
      </div>

      {/* Options */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {results.map(({ row, product, result }, idx) => {
          const isBest = bestKey === row.key;
          const packWord = product?.packLabel || (isBn ? "bɔkiso" : "packs");
          return (
            <div key={row.key} className={`bg-white rounded-2xl border overflow-hidden ${isBest ? "border-em-600" : "border-nv-200"}`}>
              {/* Head */}
              <div className="flex items-center justify-between gap-2 px-4 pt-3.5">
                <span className="text-xs font-semibold text-ink/50">
                  {isBn ? "Kwan" : "Scenario"} {letter(idx)}
                  {isBest && <span className="text-em-700"> · {isBn ? "Eyi na eye" : "Best pick"}</span>}
                </span>
                {rows.length > 1 && (
                  <button
                    onClick={() => setRows(prev => prev.filter(r => r.key !== row.key))}
                    className="w-7 h-7 -mr-1.5 rounded-lg flex items-center justify-center text-ink/40 hover:text-ink hover:bg-nv-100 cursor-pointer"
                    aria-label={isBn ? "Yi fi hɔ" : "Remove scenario"}
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              {/* Item + quantity */}
              <div className="px-4 pt-2 pb-4 space-y-3">
                <select
                  value={row.productId}
                  onChange={e => changeProduct(row.key, Number(e.target.value))}
                  className="w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm font-semibold text-ink focus:bg-white focus:border-em-600 focus:outline-hidden cursor-pointer"
                >
                  {stocked.map(p => (
                    <option key={p.id} value={p.id}>
                      {cleanProductName(p.name)}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-3">
                  <div className="flex items-center h-11 bg-nv-50 border border-nv-200 rounded-xl overflow-hidden w-36 flex-shrink-0">
                    <button
                      onClick={() => update(row.key, { packs: Math.max(0, row.packs - 1) })}
                      className="w-10 h-full flex items-center justify-center text-ink active:bg-nv-200 cursor-pointer flex-shrink-0"
                      aria-label={isBn ? "Te so" : "Less"}
                    >
                      <Minus size={15} />
                    </button>
                    <input
                      type="number"
                      min="0"
                      value={row.packs}
                      onChange={e => update(row.key, { packs: num(e.target.value) })}
                      className="num w-full min-w-0 bg-transparent text-center font-bold text-ink outline-none"
                    />
                    <button
                      onClick={() => update(row.key, { packs: row.packs + 1 })}
                      className="w-10 h-full flex items-center justify-center text-ink active:bg-nv-200 cursor-pointer flex-shrink-0"
                      aria-label={isBn ? "Fa ka ho" : "More"}
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                  <div className="min-w-0 text-xs leading-snug">
                    <div className="font-semibold text-ink truncate">{packWord}</div>
                    <div className="num text-ink/50 truncate">
                      {tNum(result.units)} {unitsWord}
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => setEditKey(row.key)}
                  className="w-full flex items-center justify-between gap-2 text-xs text-left cursor-pointer group"
                >
                  <span className="num text-ink/55 truncate">
                    {formatTaka(row.costPerPack)}/{isBn ? "bɔkiso" : "pack"} · {isBn ? "tɔn" : "sell"} {formatTaka(row.sellPrice)}
                  </span>
                  <span className="font-semibold text-em-700 group-hover:underline flex-shrink-0">{isBn ? "Sesa" : "Edit"}</span>
                </button>
              </div>

              {/* Today */}
              <div className="grid grid-cols-2 divide-x divide-nv-100 border-t border-nv-100">
                <div className="px-4 py-3 min-w-0">
                  <div className="text-[11px] text-ink/55">{isBn ? "Sika a ɛbɛfi adi" : "Cash out today"}</div>
                  <div className="num text-base font-bold text-ink truncate">{formatTaka(result.totalInvestment)}</div>
                  {result.cashSharePct !== null && (
                    <div className={`num text-[11px] ${result.cashSharePct > 50 ? "text-ink font-semibold" : "text-ink/50"}`}>
                      {tNum(result.cashSharePct)}% {isBn ? "wo sika" : "of your cash"}
                    </div>
                  )}
                </div>
                <div className="px-4 py-3 min-w-0">
                  <div className="text-[11px] text-ink/55">{isBn ? `Mfasoɔ nna ${horizon} mu` : `Profit in ${horizon} days`}</div>
                  <div className={`num text-base font-bold truncate ${result.risk === "unknown" ? "text-ink/40" : "text-em-700"}`}>
                    {result.risk === "unknown" ? "—" : formatTaka(result.profitInHorizon)}
                  </div>
                  <div className={`text-[11px] font-semibold ${RISK_TONE[result.risk]}`}>{riskLabel(result.risk)}</div>
                </div>
              </div>

              {/* Details */}
              <div className="px-4 py-1 border-t border-nv-100 divide-y divide-nv-100 text-xs">
                {result.risk === "unknown" ? (
                  <p className="py-2.5 text-ink/55 leading-relaxed">
                    {isBn ? "Yɛnnim sɛdeɛ ɛtɔn — tɔn nsɛm nni hɔ nna 30 mu." : "No sales in the last 30 days, so we can't predict how fast it sells."}
                  </p>
                ) : (
                  <>
                    {line(isBn ? "Bɛtɔn" : "Expected to sell", `${tNum(result.unitsSoldInHorizon)} ${unitsWord}`)}
                    {line(
                      isBn ? "Deɛ ɛbɛka" : "Left on the shelf",
                      `${tNum(result.leftoverUnits)} · ${formatTaka(result.capitalTiedAtHorizon)}`,
                      result.capitalTiedAtHorizon > result.totalInvestment * 0.5 ? "text-ink" : "text-ink"
                    )}
                    {line(isBn ? "Bɛtɔn nyinaa wɔ" : "Sells out in", `~${tNum(result.sellOutDays)} ${daysWord}`)}
                  </>
                )}
                {line(isBn ? "Mfasoɔ sɛ wɔtɔn nyinaa" : "Profit if all sold", `${formatTaka(result.expectedGrossProfit)} · ${tNum(result.marginPct)}%`)}
              </div>
            </div>
          );
        })}

        {rows.length < 4 && (
          <button
            onClick={addRow}
            className="rounded-2xl border border-dashed border-nv-300 hover:border-em-600 hover:bg-white text-ink/60 hover:text-em-700 flex items-center md:flex-col justify-center gap-2 h-12 md:h-auto md:min-h-40 px-4 text-sm font-semibold cursor-pointer"
          >
            <Plus size={17} />
            {isBn ? "Fa kwan foforɔ ka ho" : "Add scenario"}
          </button>
        )}
      </div>

      {/* Price & pack editor */}
      <BottomSheet
        open={!!editing}
        onClose={() => setEditKey(null)}
        title={`${isBn ? "Kwan" : "Scenario"} ${editIdx >= 0 ? letter(editIdx) : ""} · ${isBn ? "Boɔ" : "Prices"}`}
        subtitle={editing?.product ? cleanProductName(editing.product.name) : undefined}
        footer={
          <button
            onClick={() => setEditKey(null)}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer"
          >
            {isBn ? "Wie" : "Done"}
          </button>
        }
      >
        {editing && (
          <div className="space-y-4">
            <div>
              <span className={label}>{isBn ? "Mu nneɛma (bɔkiso biara)" : "Units in each pack"}</span>
              <input
                type="number"
                min="1"
                inputMode="numeric"
                value={editing.row.unitsPerPack}
                onChange={e => update(editing.row.key, { unitsPerPack: Math.max(1, num(e.target.value)) })}
                className={field}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className={label}>{isBn ? "Tɔ boɔ / bɔkiso" : "Buy price / pack"}</span>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink/45">₵</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={editing.row.costPerPack}
                    onChange={e => update(editing.row.key, { costPerPack: num(e.target.value) })}
                    className={`${field} pl-7`}
                  />
                </div>
              </div>
              <div>
                <span className={label}>{isBn ? "Tɔn boɔ / baako" : "Sell price / unit"}</span>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink/45">₵</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={editing.row.sellPrice}
                    onChange={e => update(editing.row.key, { sellPrice: num(e.target.value) })}
                    className={`${field} pl-7`}
                  />
                </div>
              </div>
            </div>
            <div className="rounded-xl bg-nv-50 border border-nv-100 px-3.5 text-xs divide-y divide-nv-100">
              {line(isBn ? "Ka baako" : "Cost per unit", formatTaka(Math.round((editing.row.costPerPack / Math.max(1, editing.row.unitsPerPack)) * 100) / 100))}
              {line(
                isBn ? "Mfasoɔ" : "Margin",
                `${tNum(editing.result.marginPct)}%`,
                editing.result.marginPct > 0 ? "text-em-700" : "text-ink"
              )}
            </div>
            {editing.product && (
              <button
                onClick={() => editing.product && changeProduct(editing.row.key, editing.product.id)}
                className="text-xs font-semibold text-ink/55 hover:text-ink cursor-pointer"
              >
                {isBn ? "San fa stock boɔ no" : "Reset to stock prices"}
              </button>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
