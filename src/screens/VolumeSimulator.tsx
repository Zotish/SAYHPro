import { useMemo, useState } from "react";
import { Plus, Minus, ChevronRight } from "lucide-react";
import { useApp, Product, cleanProductName } from "../context/AppContext";
import { predictVolumeScenario, productSalesRate, VolumeScenarioResult } from "../utils/erpCalculations";
import BottomSheet from "../components/BottomSheet";
import PlainPage, { UTabs, plain } from "../components/PlainPage";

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

const field = "num w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm font-medium text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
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
  /** The open sheet changes the item and prices of every scenario, not only one. */
  const [editAll, setEditAll] = useState(false);
  const [daysOpen, setDaysOpen] = useState(false);
  const [daysInput, setDaysInput] = useState("14");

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
    <div className="flex justify-between items-baseline gap-3 py-2.5 text-sm">
      <span className="text-ink/55">{l}</span>
      <span className={`num text-right font-medium ${tone}`}>{v}</span>
    </div>
  );

  // The item being compared: scenario A's. "Edit" on it changes the item and prices of every scenario.
  const first = results[0] || null;
  const openShared = () => {
    if (!first) return;
    setEditAll(true);
    setEditKey(first.row.key);
  };
  const openScenario = (key: number) => {
    setEditAll(false);
    setEditKey(key);
  };
  const patchEdited = (patch: Partial<ScenarioRow>) =>
    editAll ? setRows(prev => prev.map(r => ({ ...r, ...patch }))) : editing && update(editing.row.key, patch);
  const itemForEdited = (productId: number) => {
    const p = stocked.find(x => x.id === productId);
    if (!p) return;
    if (editAll) setRows(prev => prev.map(r => rowFor(p, r.packs, r.key)));
    else if (editing) changeProduct(editing.row.key, productId);
  };
  const horizonTab = horizon === 7 || horizon === 14 || horizon === 30 ? String(horizon) : "custom";
  const applyDays = (d: number) => {
    setHorizon(Math.max(1, Math.min(180, Math.round(d))));
    setDaysOpen(false);
  };
  /** "1 bale", "3 bales", "2 boxes": the pack's own word, in the right number. */
  const packWordOf = (product: Product | undefined, count: number) => {
    if (isBn) return product?.packLabel || "bɔkiso";
    const one = (product?.packLabel || "pack").toLowerCase();
    return count === 1 ? one : /(s|x|ch|sh)$/.test(one) ? `${one}es` : `${one}s`;
  };

  return (
    <PlainPage>
      <UTabs
        items={[
          { id: "7", label: isBn ? "Dapɛn" : "Week" },
          { id: "14", label: isBn ? "Dapɛn 2" : "2 Weeks" },
          { id: "30", label: isBn ? "Bosome" : "Month" },
          {
            id: "custom",
            label:
              horizonTab === "custom" ? (
                <>
                  <span className="num">{tNum(horizon)}</span> {daysWord}
                </>
              ) : isBn ? "Foforɔ" : "Custom",
          },
        ]}
        value={horizonTab}
        onChange={id => {
          if (id === "custom") {
            setDaysInput(String(horizon));
            setDaysOpen(true);
          } else setHorizon(Number(id));
        }}
      />

      {/* The option that earns most in the period without locking cash for long */}
      <div>
        <div className={plain.label}>
          {isBn ? "Eyi na eye" : "Best pick"}
          {best ? (
            <>
              {" "}
              · {isBn ? "Kwan" : "Scenario"} {letter(bestIdx)}
            </>
          ) : null}
        </div>
        <div className={`${plain.big} ${best ? "text-em-700!" : "text-ink/40!"}`}>{best ? `+${formatTaka(Math.round(best.result.profitInHorizon))}` : "—"}</div>
      </div>

      <div className={plain.list}>
        <div className={plain.row}>
          <span className="text-ink/55">{isBn ? "Wo sika" : "Your cash"}</span>
          <span className="num font-medium">{formatTaka(Math.round(cashOnHand))}</span>
        </div>
        {first && (
          <button onClick={openShared} className={`${plain.row} cursor-pointer`}>
            <span className="min-w-0">
              <span className="block truncate">{first.product ? cleanProductName(first.product.name) : "—"}</span>
              <span className={`block truncate num ${plain.sub}`}>
                {formatTaka(first.row.costPerPack)}/{isBn ? "bɔkiso" : "pack"} · {isBn ? "tɔn" : "sell"} {formatTaka(first.row.sellPrice)}
              </span>
            </span>
            <span className={`${plain.link} flex items-center gap-0.5 flex-shrink-0`}>
              {isBn ? "Sesa" : "Edit"} <ChevronRight size={15} className="text-ink/30" />
            </span>
          </button>
        )}
      </div>

      {/* Each quantity, and what it earns in the period */}
      <div className="flex flex-col gap-2">
        <div className={plain.section}>{isBn ? `Mfasoɔ nna ${horizon} mu` : `Profit in ${horizon} days`}</div>
        <div className={plain.list}>
          {results.map(({ row, product, result }, idx) => (
            <button key={row.key} onClick={() => openScenario(row.key)} className={`${plain.row} cursor-pointer`}>
              <span className="min-w-0">
                <span className="block truncate">
                  {letter(idx)} · <span className="num">{tNum(row.packs)}</span> {packWordOf(product, row.packs)}
                  {first && row.productId !== first.row.productId && product ? ` · ${cleanProductName(product.name)}` : ""}
                </span>
                <span className={`block truncate num ${plain.sub}`}>
                  {isBn ? "Sika" : "Cash"} {formatTaka(result.totalInvestment)}
                  {result.risk !== "unknown" ? ` · ${isBn ? "bɛtɔn nyinaa" : "sells out"} ~${tNum(result.sellOutDays)} ${daysWord}` : ""}
                </span>
              </span>
              <span className="flex items-center gap-1 flex-shrink-0">
                <span className="text-right">
                  <span className={`block num font-medium ${result.risk === "unknown" ? "text-ink/40" : "text-em-700"}`}>
                    {result.risk === "unknown" ? "—" : formatTaka(result.profitInHorizon)}
                  </span>
                  <span className={`block text-[13px] mt-0.5 ${RISK_TONE[result.risk]}`}>{riskLabel(result.risk)}</span>
                </span>
                <ChevronRight size={15} className="text-ink/30" />
              </span>
            </button>
          ))}
        </div>
      </div>

      {rows.length < 4 && (
        <button onClick={addRow} className={plain.btn}>
          {isBn ? "Fa kwan foforɔ ka ho" : "Add scenario"}
        </button>
      )}

      {/* ---------------- One scenario, or the item every scenario shares ---------------- */}
      <BottomSheet
        open={!!editing}
        onClose={() => setEditKey(null)}
        title={editAll ? (isBn ? "Adeɛ & boɔ" : "Item & prices") : `${isBn ? "Kwan" : "Scenario"} ${editIdx >= 0 ? letter(editIdx) : ""}`}
        footer={
          <div className="flex gap-2">
            {!editAll && rows.length > 1 && editing && (
              <button
                onClick={() => {
                  setRows(prev => prev.filter(r => r.key !== editing.row.key));
                  setEditKey(null);
                }}
                className="h-12 px-4 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer"
              >
                {isBn ? "Yi fi hɔ" : "Remove"}
              </button>
            )}
            <button onClick={() => setEditKey(null)} className="flex-1 h-12 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer">
              {isBn ? "Wie" : "Done"}
            </button>
          </div>
        }
      >
        {editing && (
          <div className="space-y-4">
            <div>
              <label htmlFor="vp-item" className={label}>
                {isBn ? "Adeɛ" : "Item"}
              </label>
              <select
                id="vp-item"
                value={editing.row.productId}
                onChange={e => itemForEdited(Number(e.target.value))}
                className="w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden cursor-pointer"
              >
                {stocked.map(p => (
                  <option key={p.id} value={p.id}>
                    {cleanProductName(p.name)}
                  </option>
                ))}
              </select>
            </div>

            {!editAll && (
              <div>
                <span className={label}>{isBn ? "Dodoɔ" : "How many"}</span>
                <div className="flex items-center gap-3">
                  <div className="flex items-center h-11 bg-nv-50 border border-nv-200 rounded-xl overflow-hidden w-36 flex-shrink-0">
                    <button
                      onClick={() => update(editing.row.key, { packs: Math.max(0, editing.row.packs - 1) })}
                      className="w-10 h-full flex items-center justify-center text-ink active:bg-nv-200 cursor-pointer flex-shrink-0"
                      aria-label={isBn ? "Te so" : "Less"}
                    >
                      <Minus size={15} />
                    </button>
                    <input
                      type="number"
                      min="0"
                      value={editing.row.packs}
                      onChange={e => update(editing.row.key, { packs: num(e.target.value) })}
                      aria-label={isBn ? "Dodoɔ" : "How many"}
                      className="num w-full min-w-0 bg-transparent text-center font-medium text-ink outline-none"
                    />
                    <button
                      onClick={() => update(editing.row.key, { packs: editing.row.packs + 1 })}
                      className="w-10 h-full flex items-center justify-center text-ink active:bg-nv-200 cursor-pointer flex-shrink-0"
                      aria-label={isBn ? "Fa ka ho" : "More"}
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                  <div className="min-w-0 text-[13px] leading-snug">
                    <div className="text-ink truncate">{packWordOf(editing.product, editing.row.packs)}</div>
                    <div className="num text-ink/55 truncate">
                      {tNum(editing.result.units)} {unitsWord}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div>
              <span className={label}>{isBn ? "Mu nneɛma (bɔkiso biara)" : "Units in each pack"}</span>
              <input
                type="number"
                min="1"
                inputMode="numeric"
                value={editing.row.unitsPerPack}
                onChange={e => patchEdited({ unitsPerPack: Math.max(1, num(e.target.value)) })}
                className={field}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className={label}>{isBn ? "Tɔ boɔ / bɔkiso" : "Buy price / pack"}</span>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink/45">₵</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={editing.row.costPerPack}
                    onChange={e => patchEdited({ costPerPack: num(e.target.value) })}
                    className={`${field} pl-7`}
                  />
                </div>
              </div>
              <div>
                <span className={label}>{isBn ? "Tɔn boɔ / baako" : "Sell price / unit"}</span>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink/45">₵</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={editing.row.sellPrice}
                    onChange={e => patchEdited({ sellPrice: num(e.target.value) })}
                    className={`${field} pl-7`}
                  />
                </div>
              </div>
            </div>

            <div className="divide-y divide-nv-100 border-y border-nv-100">
              {!editAll && (
                <>
                  {line(
                    isBn ? "Sika a ɛbɛfi adi" : "Cash out today",
                    `${formatTaka(editing.result.totalInvestment)}${editing.result.cashSharePct !== null ? ` · ${tNum(editing.result.cashSharePct)}%` : ""}`
                  )}
                  {editing.result.risk === "unknown" ? (
                    <p className="py-2.5 text-sm text-ink/55">{isBn ? "Tɔn nsɛm nni hɔ nna 30 mu" : "No sales in the last 30 days"}</p>
                  ) : (
                    <>
                      {line(isBn ? `Mfasoɔ nna ${horizon} mu` : `Profit in ${horizon} days`, formatTaka(editing.result.profitInHorizon), "text-em-700")}
                      {line(isBn ? "Bɛtɔn" : "Expected to sell", `${tNum(editing.result.unitsSoldInHorizon)} ${unitsWord}`)}
                      {line(isBn ? "Deɛ ɛbɛka" : "Left on the shelf", `${tNum(editing.result.leftoverUnits)} · ${formatTaka(editing.result.capitalTiedAtHorizon)}`)}
                      {line(isBn ? "Bɛtɔn nyinaa wɔ" : "Sells out in", `~${tNum(editing.result.sellOutDays)} ${daysWord}`)}
                    </>
                  )}
                  {line(isBn ? "Mfasoɔ sɛ wɔtɔn nyinaa" : "Profit if all sold", `${formatTaka(editing.result.expectedGrossProfit)} · ${tNum(editing.result.marginPct)}%`)}
                </>
              )}
              {line(isBn ? "Ka baako" : "Cost per unit", formatTaka(Math.round((editing.row.costPerPack / Math.max(1, editing.row.unitsPerPack)) * 100) / 100))}
              {editAll && line(isBn ? "Mfasoɔ" : "Margin", `${tNum(editing.result.marginPct)}%`, editing.result.marginPct > 0 ? "text-em-700" : "text-ink")}
            </div>
            {editing.product && (
              <button onClick={() => editing.product && itemForEdited(editing.product.id)} className="text-xs font-semibold text-ink/55 hover:text-ink cursor-pointer">
                {isBn ? "San fa stock boɔ no" : "Reset to stock prices"}
              </button>
            )}
          </div>
        )}
      </BottomSheet>

      {/* ---------------- Custom number of days ---------------- */}
      <BottomSheet open={daysOpen} onClose={() => setDaysOpen(false)} title={isBn ? "Nna" : "Days"}>
        <div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="1"
              max="180"
              value={daysInput}
              onChange={e => setDaysInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter" && Number(daysInput) > 0) applyDays(Number(daysInput));
              }}
              aria-label={isBn ? "Nna" : "Days"}
              className={`${field} flex-1 min-w-0`}
            />
            <button
              onClick={() => Number(daysInput) > 0 && applyDays(Number(daysInput))}
              className="h-11 px-4 rounded-xl bg-em-50 border border-em-200 text-em-800 text-sm font-semibold cursor-pointer"
            >
              {isBn ? "Fa" : "Apply"}
            </button>
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            {[10, 21, 45, 60, 90].map(d => (
              <button
                key={d}
                onClick={() => applyDays(d)}
                className={`h-9 px-3 rounded-full border text-[13px] cursor-pointer ${horizon === d ? "border-ink text-ink font-medium" : "border-nv-200 text-ink/70 hover:bg-nv-50"}`}
              >
                <span className="num">{d}</span> {daysWord}
              </button>
            ))}
          </div>
        </div>
      </BottomSheet>
    </PlainPage>
  );
}
