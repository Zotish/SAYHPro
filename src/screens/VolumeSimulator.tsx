import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useApp, Product, cleanProductName } from "../context/AppContext";
import { predictVolumeScenario, productSalesRate, VolumeScenarioResult } from "../utils/erpCalculations";
import { lastCost } from "../utils/averageCost";
import { useKept } from "../context/Trail";
import CustomPeriodSheet, { daysText } from "../components/CustomPeriodSheet";
import { dayStart, daysInRange } from "../components/DateRangeCalendar";
import type { Period } from "../components/PeriodSheet";
import PlainPage, { Split, UTabs, plain } from "../components/PlainPage";
import PlainSheet, { NumberLine, Row, Stepper, greenLink, mainButton } from "../components/SheetKit";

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

/** `cost`: what one of them costs at the wholesaler now. */
const rowOf = (p: Product, packs: number, key: number, cost: number): ScenarioRow => {
  const unitsPerPack = Math.max(1, p.packSize || 1);
  return { key, productId: p.id, packs, unitsPerPack, costPerPack: Math.round(cost * unitsPerPack * 100) / 100, sellPrice: p.sellPrice };
};

/** `days` days from today on. */
const daysAhead = (days: number): Period => {
  const from = dayStart(Date.now());
  const to = new Date(from);
  to.setDate(to.getDate() + days - 1);
  return { from, to: to.getTime() };
};

const RISK_TONE: Record<VolumeScenarioResult["risk"], string> = {
  low: "text-em-700",
  medium: "text-ink",
  high: "text-ink",
  unknown: "text-ink/55",
};

/**
 * Feature 2 — "what happens to my business if I buy X cartons of this at the
 * wholesaler?" Compare quantities of one item, or different items side by side.
 */
export default function VolumeSimulator({ lang }: VolumeSimulatorProps) {
  const { products, sales, purchases, accounts, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  const stocked = useMemo(() => products.filter(p => p.type !== "service"), [products]);

  const rowFor = (p: Product, packs: number, key: number) => rowOf(p, packs, key, lastCost(p, p.buyPrice, purchases));

  // Start with the best-selling item, in three quantities
  const starter = useMemo(() => {
    const ranked = stocked
      .map(p => ({ p, rate: productSalesRate(p, sales, 30).ratePerDay }))
      .sort((a, b) => b.rate - a.rate);
    return ranked[0]?.p || stocked[0];
  }, [stocked, sales]);

  const [span, setSpan] = useKept<"7" | "14" | "30" | "custom">("volume.span", "14");
  // The days ahead picked under "Custom": 15 from today until the owner picks their own
  const [custom, setCustom] = useKept<Period>("volume.custom", () => daysAhead(15));
  const horizon = span === "custom" ? daysInRange(custom.from, custom.to) : Number(span);
  const [rows, setRows] = useKept<ScenarioRow[]>("volume.rows", () =>
    starter ? [rowFor(starter, 1, 1), rowFor(starter, 3, 2), rowFor(starter, 6, 3)] : []
  );
  const [editKey, setEditKey] = useState<number | null>(null);
  /** The open sheet changes the item and prices of every scenario, not only one. */
  const [editAll, setEditAll] = useState(false);
  const [pickingItem, setPickingItem] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);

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

  const letter = (i: number) => String.fromCharCode(65 + i);
  const riskLabel = (r: VolumeScenarioResult["risk"]) =>
    r === "low" ? (isBn ? "Bɛtɔn ntɛm" : "Sells in time") : r === "medium" ? (isBn ? "Ɛbɛkyɛ kakra" : "Slower") : r === "high" ? (isBn ? "Sika bɛkyere" : "Cash locked") : isBn ? "Tɔn nsɛm nni hɔ" : "No sales history";
  const unitsWord = isBn ? "nneɛma" : "units";
  const daysWord = isBn ? "nna" : "days";

  const editing = results.find(x => x.row.key === editKey) || null;
  const editIdx = results.findIndex(x => x.row.key === editKey);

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
  const profitIn = isBn ? `Mfasoɔ nna ${horizon} mu` : `Profit in ${horizon} ${horizon === 1 ? "day" : "days"}`;
  /** "1 bale", "3 bales", "2 boxes": the pack's own word, in the right number. */
  const packWordOf = (product: Product | undefined, count: number) => {
    if (isBn) return product?.packLabel || "bɔkiso";
    const one = (product?.packLabel || "pack").toLowerCase();
    return count === 1 ? one : /(s|x|ch|sh)$/.test(one) ? `${one}es` : `${one}s`;
  };

  const canAdd = stocked.length > 0 && rows.length < 4;
  const add = (look: string) => (
    <button onClick={addRow} className={look}>
      {isBn ? "Fa kwan foforɔ ka ho" : "Add scenario"}
    </button>
  );

  return (
    <PlainPage bar={canAdd ? add(plain.headMain) : null}>
      <UTabs
        fit
        className={plain.edge}
        items={[
          { id: "7", label: isBn ? "Dapɛn" : "Week" },
          { id: "14", label: isBn ? "Dapɛn 2" : "2 Weeks" },
          { id: "30", label: isBn ? "Bosome" : "Month" },
          { id: "custom", label: span === "custom" ? daysText(custom, isBn) : isBn ? "Foforɔ" : "Custom" },
        ]}
        value={span}
        onChange={id => (id === "custom" ? setCustomOpen(true) : setSpan(id))}
      />

      <Split
        side={
          <>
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
              <div className={`${plain.big} ${best ? "text-em-700!" : "text-ink/55!"}`}>{best ? `+${formatTaka(Math.round(best.result.profitInHorizon))}` : "—"}</div>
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
          </>
        }
      >
        {/* Each quantity, and what it earns in the period */}
        <div className="flex flex-col gap-2">
          <div className={plain.section}>{profitIn}</div>
          <div className={plain.list}>
            {results.map(({ row, product, result }, idx) => (
              <button key={row.key} onClick={() => openScenario(row.key)} className={`${plain.row} cursor-pointer`}>
                <span className="min-w-0">
                  <span className="block truncate">
                    {letter(idx)} · <span className="num">{tNum(row.packs)}</span> {packWordOf(product, row.packs)}
                    {first && row.productId !== first.row.productId && product ? ` · ${cleanProductName(product.name)}` : ""}
                  </span>
                  <span className={`block num ${plain.sub}`}>
                    {isBn ? "Sika" : "Cash"} {formatTaka(result.totalInvestment)}
                    {result.risk !== "unknown" ? ` · ${isBn ? "bɛtɔn nyinaa" : "sells out"} ~${tNum(result.sellOutDays)} ${result.sellOutDays === 1 && !isBn ? "day" : daysWord}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-1 flex-shrink-0">
                  <span className="text-right">
                    <span className={`block num font-medium ${result.risk === "unknown" ? "text-ink/55" : "text-em-700"}`}>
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

        {!stocked.length ? (
          <p className="pt-2 text-center text-sm text-ink/55">{isBn ? "Nneɛma biara nni hɔ" : "No items yet"}</p>
        ) : canAdd ? (
          add(`${plain.btn} lg:hidden!`)
        ) : null}
      </Split>

      {/* ---------------- One scenario, or the item every scenario shares ---------------- */}
      {editing ? (
        <PlainSheet
          isBn={isBn}
          onClose={() => setEditKey(null)}
          title={editAll ? (isBn ? "Adeɛ & boɔ" : "Item & prices") : `${isBn ? "Kwan" : "Scenario"} ${editIdx >= 0 ? letter(editIdx) : ""}`}
          footer={
            <div className="flex gap-2">
              {!editAll && rows.length > 1 ? (
                <button
                  onClick={() => {
                    setRows(prev => prev.filter(r => r.key !== editing.row.key));
                    setEditKey(null);
                  }}
                  className={plain.side}
                >
                  {isBn ? "Yi fi hɔ" : "Remove"}
                </button>
              ) : null}
              <button onClick={() => setEditKey(null)} className={`${mainButton} flex-1`}>
                {isBn ? "Wie" : "Done"}
              </button>
            </div>
          }
          list={
            pickingItem
              ? {
                  title: isBn ? "Adeɛ" : "Item",
                  value: String(editing.row.productId),
                  items: stocked.map(p => ({ id: String(p.id), label: cleanProductName(p.name) })),
                  onPick: id => {
                    itemForEdited(Number(id));
                    setPickingItem(false);
                  },
                }
              : null
          }
          onPickClose={() => setPickingItem(false)}
        >
          <Row label={isBn ? "Adeɛ" : "Item"} onClick={() => setPickingItem(true)}>
            {editing.product ? cleanProductName(editing.product.name) : "—"}
          </Row>
          {editAll ? null : (
            <div className="flex items-center justify-between gap-4 min-h-[47px] border-b border-nv-100 text-base sm:text-[15px]">
              <span className="min-w-0 truncate text-ink/55">
                {packWordOf(editing.product, editing.row.packs)} · <span className="num">{tNum(editing.result.units)}</span> {unitsWord}
              </span>
              <Stepper value={String(editing.row.packs)} onChange={v => update(editing.row.key, { packs: Number(v) || 0 })} name={isBn ? "Dodoɔ" : "How many"} />
            </div>
          )}
          <NumberLine label={isBn ? "Mu nneɛma" : "Units in each pack"} count min={1} value={editing.row.unitsPerPack} onChange={n => patchEdited({ unitsPerPack: n })} />
          <NumberLine label={isBn ? "Tɔ boɔ / bɔkiso" : "Buy price / pack"} money value={editing.row.costPerPack} onChange={n => patchEdited({ costPerPack: n })} />
          <NumberLine label={isBn ? "Tɔn boɔ / baako" : "Sell price / unit"} money value={editing.row.sellPrice} onChange={n => patchEdited({ sellPrice: n })} />
          <div className="h-3" />
          {editAll ? null : (
            <>
              <Row label={isBn ? "Sika a ɛbɛfi adi" : "Cash out today"}>
                {`${formatTaka(editing.result.totalInvestment)}${editing.result.cashSharePct !== null ? ` · ${tNum(editing.result.cashSharePct)}%` : ""}`}
              </Row>
              {editing.result.risk === "unknown" ? (
                <Row label={isBn ? "Tɔn nsɛm nni hɔ nna 30 mu" : "No sales in the last 30 days"} />
              ) : (
                <>
                  <Row label={profitIn}>
                    <span className="font-medium text-em-700">{formatTaka(editing.result.profitInHorizon)}</span>
                  </Row>
                  <Row label={isBn ? "Bɛtɔn" : "Expected to sell"}>{`${tNum(editing.result.unitsSoldInHorizon)} ${unitsWord}`}</Row>
                  <Row label={isBn ? "Deɛ ɛbɛka" : "Left on the shelf"}>{`${tNum(editing.result.leftoverUnits)} · ${formatTaka(editing.result.capitalTiedAtHorizon)}`}</Row>
                  <Row label={isBn ? "Bɛtɔn nyinaa wɔ" : "Sells out in"}>{`~${tNum(editing.result.sellOutDays)} ${daysWord}`}</Row>
                </>
              )}
              <Row label={isBn ? "Mfasoɔ sɛ wɔtɔn nyinaa" : "Profit if all sold"}>{`${formatTaka(editing.result.expectedGrossProfit)} · ${tNum(editing.result.marginPct)}%`}</Row>
            </>
          )}
          <Row label={isBn ? "Ka baako" : "Cost per unit"} end={!editAll && !editing.product}>
            {formatTaka(Math.round((editing.row.costPerPack / Math.max(1, editing.row.unitsPerPack)) * 100) / 100)}
          </Row>
          {editAll ? (
            <Row label={isBn ? "Mfasoɔ" : "Margin"}>
              <span className={editing.result.marginPct > 0 ? "font-medium text-em-700" : ""}>{tNum(editing.result.marginPct)}%</span>
            </Row>
          ) : null}
          {editing.product ? (
            <button onClick={() => itemForEdited(editing.product!.id)} className={`${greenLink} block mt-2 py-2`}>
              {isBn ? "San fa stock boɔ no" : "Reset to stock prices"}
            </button>
          ) : null}
        </PlainSheet>
      ) : null}

      {/* ---------------- Custom: the days ahead, up to half a year ---------------- */}
      {customOpen && (
        <CustomPeriodSheet
          isBn={isBn}
          value={custom}
          min={Date.now()}
          max={daysAhead(180).to}
          onShow={days => {
            setCustom(days);
            setSpan("custom");
            setCustomOpen(false);
          }}
          onClose={() => setCustomOpen(false)}
        />
      )}
    </PlainPage>
  );
}
