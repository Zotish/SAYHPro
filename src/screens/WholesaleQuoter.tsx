import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Check, Search } from "lucide-react";
import { useApp, Product, cleanProductName } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { toast } from "../components/Toast";
import BottomSheet from "../components/BottomSheet";
import PlainPage, { BarRow, Seg, plain } from "../components/PlainPage";
import ProductThumb from "../components/ProductThumb";
import PlainSheet, { OtherAmount, Steps, Tap, TapHead, mainButton } from "../components/SheetKit";
import { productMarginHistory, priceForMargin, MarginHistory } from "../utils/erpCalculations";

interface WholesaleQuoterProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

type Basis = "lowest" | "average" | "current" | "custom";

/** Cedi prices are quoted in 50 pesewa steps; round up so the margin is kept. */
const roundUpHalf = (n: number) => Math.ceil(n * 2 - 1e-9) / 2;
const marginOf = (cost: number, price: number) => (price > 0 ? ((price - cost) / price) * 100 : 0);

const BASES: Array<{ id: Basis; label: string; labelBn: string; hint: string; hintBn: string }> = [
  { id: "lowest", label: "Lowest past profit", labelBn: "Mfasoɔ a ɛba fam dada", hint: "Safest. Never earn less than before", hintBn: "Ɛyɛ dwoodwoo. Mfa nnya kakra sen kan no" },
  { id: "average", label: "Usual profit", labelBn: "Mfasoɔ a ɛtaa ba", hint: "What you normally earn on this item", hintBn: "Deɛ wotaa nya" },
  { id: "current", label: "Today's profit", labelBn: "Seesei mfasoɔ", hint: "What today's price earns at the old cost", hintBn: "Seesei boɔ ne tɔ boɔ dada" },
  { id: "custom", label: "My own %", labelBn: "Me ankasa %", hint: "One profit % for every item", hintBn: "Mfasoɔ % baako ma nneɛma nyinaa" },
];

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";

/**
 * Feature 6 — when buying costs move, what should each item sell for so you keep
 * at least the margin you used to make? Margin history comes from past sales made
 * before the current cost.
 */
export default function WholesaleQuoter({ lang }: WholesaleQuoterProps) {
  const { products, sales, updateProduct, formatTaka, tNum } = useApp();
  const isBn = lang === "bn";
  const stocked = useMemo(() => products.filter(p => p.type !== "service"), [products]);

  const [view, setView] = useKept<"one" | "all">("prices.view", "one");
  const [basis, setBasis] = useKept<Basis>("prices.basis", "lowest");
  const [customMargin, setCustomMargin] = useKept("prices.margin", 20);
  const [basisOpen, setBasisOpen] = useState(false);

  const history = useMemo(() => {
    const map = new Map<number, MarginHistory>();
    stocked.forEach(p => map.set(p.id, productMarginHistory(p, sales, { excludeCost: p.buyPrice })));
    return map;
  }, [stocked, sales]);

  /** The margin to protect for a product under the chosen basis. */
  const marginFor = (p: Product): number => {
    const h = history.get(p.id);
    const current = marginOf(p.buyPrice, p.sellPrice);
    if (basis === "custom") return customMargin;
    if (basis === "lowest") return h?.lowestPct ?? current;
    if (basis === "average") return h?.averagePct ?? current;
    return current;
  };

  /** Everything the screen shows for one item at a given buying cost. */
  const calc = (p: Product, cost: number) => {
    const keep = marginFor(p);
    const exact = priceForMargin(cost, keep);
    const suggested = roundUpHalf(exact);
    return {
      keep,
      exact,
      suggested,
      marginNow: marginOf(cost, p.sellPrice),
      profit: p.sellPrice - cost,
      below: p.sellPrice + 0.001 < suggested,
    };
  };

  // ---------- one item ----------
  const [productId, setProductId] = useKept<number>("prices.item", () => stocked[0]?.id ?? 0);
  const product = stocked.find(p => p.id === productId) || stocked[0];
  const [newCostInput, setNewCostInput] = useKept<string>("prices.cost", "");
  const newCost = newCostInput !== "" ? Math.max(0, Number(newCostInput) || 0) : product?.buyPrice ?? 0;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");

  // ---------- all items ----------
  const [batchCosts, setBatchCosts] = useKept<Record<number, string>>("prices.costs", {});
  const [onlyFlagged, setOnlyFlagged] = useKept("prices.flagged", true);
  const [rowId, setRowId] = useState<number | null>(null);
  /** The items being repriced one after another, as they stood when the button was tapped. */
  const [repricing, setRepricing] = useState<PriceRow[] | null>(null);

  const costFor = (p: Product) =>
    batchCosts[p.id] !== undefined && batchCosts[p.id] !== "" ? Math.max(0, Number(batchCosts[p.id]) || 0) : p.buyPrice;
  const batchRows = stocked.map(p => ({ p, cost: costFor(p), ...calc(p, costFor(p)) }));
  const flagged = batchRows.filter(r => r.below);
  const shownRows = onlyFlagged ? flagged : batchRows;
  const priced = batchRows.filter(r => r.p.sellPrice > 0);
  const avgMargin = priced.length ? priced.reduce((s, r) => s + r.marginNow, 0) / priced.length : 0;
  const rowProduct = rowId !== null ? stocked.find(p => p.id === rowId) : undefined;

  const basisInfo = BASES.find(b => b.id === basis)!;
  const basisText = basis === "custom" ? `${customMargin}%` : isBn ? basisInfo.labelBn : basisInfo.label;

  const apply = (p: Product, cost: number, price: number, quiet = false) => {
    updateProduct(p.id, { buyPrice: cost, sellPrice: price });
    if (!quiet)
      toast({ type: "success", title: isBn ? "Boɔ Foforɔ Akora" : "Price updated", message: `${cleanProductName(p.name)}: ${formatTaka(price)} (cost ${formatTaka(cost)})` });
  };

  const finishRepricing = (changed: PriceRow[]) => {
    setRepricing(null);
    if (changed.length === 0) return;
    const [only] = changed;
    toast({
      type: "success",
      title: isBn ? "Boɔ Foforɔ Akora" : changed.length === 1 ? "Price updated" : "Prices updated",
      message: changed.length === 1 ? `${cleanProductName(only.p.name)}: ${formatTaka(only.price)}` : `${changed.length} ${isBn ? "nneɛma" : "items repriced"}`,
    });
  };

  const pct = (n: number) => `${tNum(Number(n.toFixed(1)))}%`;

  /** Three quick facts in one row: price now · profit now · profit per item. */
  const facts = (p: Product, cost: number) => {
    const c = calc(p, cost);
    const cells = [
      { k: isBn ? "Seesei boɔ" : "Selling now", v: formatTaka(p.sellPrice) },
      { k: isBn ? "Mfasoɔ seesei" : "Profit now", v: pct(c.marginNow) },
      { k: isBn ? "Mfasoɔ baako" : "Per item", v: formatTaka(Math.round(c.profit * 100) / 100) },
    ];
    return (
      <div className="grid grid-cols-3 divide-x divide-nv-100 rounded-xl border border-nv-200">
        {cells.map(x => (
          <div key={x.k} className="px-3 py-2.5 min-w-0">
            <div className="text-[11px] text-ink/50 truncate">{x.k}</div>
            <div className="num text-sm font-bold text-ink mt-0.5 truncate">{x.v}</div>
          </div>
        ))}
      </div>
    );
  };

  /** The answer: the price to sell at, big, with one plain status line. */
  const answer = (p: Product, cost: number) => {
    const c = calc(p, cost);
    return (
      <div className="rounded-2xl bg-em-50 border border-em-100 p-4 sm:p-5">
        <div className="text-xs font-medium text-ink/60">{isBn ? "Tɔn no" : "Sell it for"}</div>
        <div className="num text-4xl font-bold text-ink mt-1.5 leading-none">{formatTaka(c.suggested)}</div>
        <div className="text-xs text-ink/60 mt-2">
          {isBn ? "Mfasoɔ a ɛkora" : "Profit kept"} <span className="num font-semibold text-ink">{pct(c.keep)}</span>
        </div>
        <div className={`mt-3 pt-3 border-t border-em-100 text-sm font-semibold ${c.below ? "text-ink" : "text-em-700"}`}>
          {c.below
            ? isBn
              ? `Wo boɔ ${formatTaka(p.sellPrice)} ba fam dodo`
              : `Your price ${formatTaka(p.sellPrice)} is too low`
            : isBn
              ? "Wo boɔ no yɛ"
              : "Your price is fine"}
        </div>
      </div>
    );
  };

  /** Main action: raise the price when it's too low, otherwise just save a changed cost. */
  const actionButton = (p: Product, cost: number, onDone: () => void) => {
    const c = calc(p, cost);
    if (c.below)
      return (
        <button
          onClick={() => {
            apply(p, cost, c.suggested);
            onDone();
          }}
          className={plain.btn}
        >
          {isBn ? "Fa" : "Use"} {formatTaka(c.suggested)}
        </button>
      );
    if (Math.abs(cost - p.buyPrice) >= 0.005)
      return (
        <button
          onClick={() => {
            apply(p, cost, p.sellPrice);
            onDone();
          }}
          className="w-full h-12 flex-shrink-0 rounded-xl bg-white border border-nv-200 hover:bg-nv-50 text-ink text-[15px] font-medium cursor-pointer"
        >
          {isBn ? "Kora tɔ boɔ foforɔ" : "Save new cost"} {formatTaka(cost)}
        </button>
      );
    return null;
  };

  const costInput = (value: string | number, onChange: (v: string) => void, id: string) => (
    <div>
      <label htmlFor={id} className={label}>
        {isBn ? "Tɔ boɔ foforɔ" : "New buying cost"}
      </label>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/45 text-lg">₵</span>
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={value}
          onChange={e => onChange(e.target.value)}
          className="num w-full h-14 pl-8 pr-3 bg-nv-50 border border-nv-200 rounded-xl font-bold text-ink focus:bg-white focus:border-em-600 focus:outline-hidden"
          style={{ fontSize: 24 }}
        />
      </div>
    </div>
  );

  const pickerList = stocked.filter(p => cleanProductName(p.name).toLowerCase().includes(pickerQuery.trim().toLowerCase()));

  /** One item, drawn: the price to sell at split into cost and profit, then its profit rate beside the average. */
  const priceView = (p: Product, cost: number) => {
    const c = calc(p, cost);
    const price = c.suggested;
    const profitAt = Math.max(0, price - cost);
    const costShare = price > 0 ? Math.min(100, (cost / price) * 100) : 0;
    return (
      <>
        <div className="flex flex-col gap-2">
          <div className={plain.section}>
            <span>
              {isBn ? "Tɔn no" : "Sell for"} <span className="num text-ink">{formatTaka(price)}</span>
            </span>
            <span className={c.below ? "text-ink" : "text-em-700"}>
              {c.below ? (isBn ? "Wo boɔ ba fam dodo" : "Price is too low") : isBn ? "Wo boɔ no yɛ" : "Price is fine"}
            </span>
          </div>
          <div className="flex gap-0.5 h-7 rounded-md overflow-hidden" aria-hidden>
            <span className="bg-em-200" style={{ width: `${costShare}%` }} />
            <span className="flex-1 bg-em-700" />
          </div>
          <div className="flex items-center justify-between gap-3 text-[13px] text-ink/55">
            <span>
              {isBn ? "Tɔ boɔ" : "Cost"} <span className="num text-ink">{formatTaka(cost)}</span>
            </span>
            <span>
              {isBn ? "Mfasoɔ" : "Profit"}{" "}
              <span className="num text-em-700">
                {formatTaka(Math.round(profitAt * 100) / 100)} · {pct(price > 0 ? (profitAt / price) * 100 : 0)}
              </span>
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className={plain.section}>{isBn ? "Mfasoɔ dodoɔ" : "Profit rate"}</div>
          <div className="flex flex-col gap-2.5">
            <BarRow label={isBn ? "Adeɛ yi" : "This item"} value={pct(c.marginNow)} share={c.marginNow} />
            <BarRow label={isBn ? "Nyinaa mu" : "Average"} value={pct(avgMargin)} share={avgMargin} light />
          </div>
        </div>
      </>
    );
  };

  return (
    <PlainPage>
      <Seg
        items={[
          { id: "one", label: isBn ? "Baako" : "One item" },
          {
            id: "all",
            label: (
              <>
                {isBn ? "Nyinaa" : "All items"}
                {flagged.length > 0 && (
                  <>
                    {" "}
                    · <span className="num">{tNum(flagged.length)}</span>
                  </>
                )}
              </>
            ),
          },
        ]}
        value={view}
        onChange={setView}
      />

      {view === "one" && product && (
        <>
          <button
            onClick={() => {
              setPickerQuery("");
              setPickerOpen(true);
            }}
            className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white border border-nv-200 rounded-xl text-left hover:bg-nv-50 cursor-pointer"
          >
            <span className="min-w-0">
              <span className="block text-[15px] text-ink truncate">{cleanProductName(product.name)}</span>
              <span className="block num text-[13px] text-ink/55 truncate">
                {isBn ? "Tɔ" : "Cost"} {formatTaka(product.buyPrice)} · {isBn ? "Tɔn" : "Sells"} {formatTaka(product.sellPrice)}
              </span>
            </span>
            <ChevronDown size={18} className="text-ink/40 flex-shrink-0" />
          </button>

          <div className="flex flex-col gap-2">
            <label htmlFor="pa-one-cost" className={plain.label}>
              {isBn ? "Tɔ boɔ foforɔ" : "New buying cost"}
            </label>
            <div className="flex items-center gap-2 h-[46px] px-3.5 bg-white border border-nv-200 rounded-xl focus-within:border-ink">
              <span className="text-[15px] text-ink/45">₵</span>
              <input
                id="pa-one-cost"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={newCostInput === "" ? product.buyPrice : newCostInput}
                onChange={e => setNewCostInput(e.target.value)}
                className="num flex-1 min-w-0 h-full bg-transparent text-[15px] font-medium text-ink focus:outline-hidden focus:shadow-none!"
              />
            </div>
          </div>

          {priceView(product, newCost)}
          {actionButton(product, newCost, () => setNewCostInput(""))}

          <div className={plain.list}>
            <button onClick={() => setView("all")} className={`${plain.row} cursor-pointer`}>
              <span>{isBn ? "Boɔ a ɛba fam" : "Prices too low"}</span>
              <span className="flex items-center gap-1 flex-shrink-0">
                <span className="num font-medium">{tNum(flagged.length)}</span>
                <ChevronRight size={15} className="text-ink/30" />
              </span>
            </button>
            <button onClick={() => setBasisOpen(true)} className={`${plain.row} cursor-pointer`}>
              <span className="min-w-0 truncate">{basisText}</span>
              <span className={`${plain.link} flex items-center gap-0.5 flex-shrink-0`}>
                {isBn ? "Sesa" : "Change"} <ChevronRight size={15} className="text-ink/30" />
              </span>
            </button>
          </div>
        </>
      )}

      {view === "all" && (
        <>
          <div className={plain.section}>
            <span>
              {isBn ? "Mfasoɔ a ɛtaa ba" : "Average profit"} <span className="num text-ink">{pct(avgMargin)}</span>
            </span>
            <span className="flex gap-3">
              {(
                [
                  { id: true, label: isBn ? "Ɛba fam" : "Too low" },
                  { id: false, label: isBn ? "Nyinaa" : "All" },
                ] as const
              ).map(f => (
                <button
                  key={String(f.id)}
                  onClick={() => setOnlyFlagged(f.id)}
                  className={`cursor-pointer ${onlyFlagged === f.id ? "text-ink" : "text-ink/45 hover:text-ink"}`}
                >
                  {f.label}
                </button>
              ))}
            </span>
          </div>

          {shownRows.length === 0 ? (
            <p className="py-8 text-center text-sm font-medium text-em-700">{isBn ? "Boɔ nyinaa yɛ" : "All prices are fine"}</p>
          ) : (
            <div className={`${plain.list} -mt-2.5`}>
              {shownRows.map(r => (
                <button key={r.p.id} onClick={() => setRowId(r.p.id)} className={`${plain.row} cursor-pointer`}>
                  <span className="min-w-0">
                    <span className="block truncate">{cleanProductName(r.p.name)}</span>
                    <span className={`block truncate num ${plain.sub}`}>
                      {isBn ? "Seesei" : "Now"} {formatTaka(r.p.sellPrice)} · {isBn ? "Mfasoɔ" : "Profit"}{" "}
                      <span className={r.below ? "text-ink font-medium" : ""}>{pct(r.marginNow)}</span>
                    </span>
                  </span>
                  <span className="flex items-center gap-1 flex-shrink-0">
                    <span className="text-right">
                      <span className={`block num font-medium ${r.below ? "text-ink" : "text-ink/45"}`}>{formatTaka(r.suggested)}</span>
                      <span className={`block text-[13px] ${r.below ? "text-ink/55" : "text-em-700 font-medium"}`}>
                        {r.below ? (isBn ? "Boɔ foforɔ" : "New price") : isBn ? "Ɛyɛ" : "Fine"}
                      </span>
                    </span>
                    <ChevronRight size={15} className="text-ink/30" />
                  </span>
                </button>
              ))}
            </div>
          )}

          {flagged.length > 0 && (
            <button onClick={() => setRepricing(flagged.map(r => ({ p: r.p, cost: r.cost, price: r.suggested })))} className={plain.btn}>
              {isBn ? `Sesa boɔ ${flagged.length}` : `Update ${flagged.length} ${flagged.length === 1 ? "price" : "prices"}`}
            </button>
          )}
        </>
      )}

      {/* Which profit to keep */}
      <BottomSheet
        open={basisOpen}
        onClose={() => setBasisOpen(false)}
        title={isBn ? "Mfasoɔ bɛn na wobɛkora?" : "Which profit to keep?"}
        footer={
          <button
            onClick={() => setBasisOpen(false)}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer"
          >
            {isBn ? "Wie" : "Done"}
          </button>
        }
      >
        <div className="divide-y divide-nv-100 -my-2">
          {BASES.map(b => (
            <button
              key={b.id}
              onClick={() => setBasis(b.id)}
              className="w-full py-3 flex items-center gap-3 text-left cursor-pointer"
            >
              <div className="flex-1 min-w-0">
                <div className={`text-sm ${basis === b.id ? "font-semibold text-ink" : "font-medium text-ink"}`}>{isBn ? b.labelBn : b.label}</div>
                <div className="text-xs text-ink/50">{isBn ? b.hintBn : b.hint}</div>
              </div>
              <span
                className={`w-5 h-5 rounded-full border flex items-center justify-center flex-shrink-0 ${
                  basis === b.id ? "bg-em-700 border-em-700 text-white" : "border-nv-300"
                }`}
              >
                {basis === b.id && <Check size={12} strokeWidth={3} />}
              </span>
            </button>
          ))}
        </div>
        {basis === "custom" && (
          <div className="mt-4">
            <label htmlFor="pa-custom" className={label}>
              {isBn ? "Mfasoɔ a wopɛ (%)" : "Profit to keep (%)"}
            </label>
            <input
              id="pa-custom"
              type="number"
              inputMode="numeric"
              min="1"
              max="95"
              value={customMargin}
              onChange={e => setCustomMargin(Math.max(1, Math.min(95, Number(e.target.value) || 1)))}
              className={`${field} num font-bold`}
            />
          </div>
        )}
      </BottomSheet>

      {/* Pick an item */}
      <BottomSheet open={pickerOpen} onClose={() => setPickerOpen(false)} title={isBn ? "Yi nnoɔma" : "Choose an item"}>
        <div className="relative mb-2">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
          <input
            value={pickerQuery}
            onChange={e => setPickerQuery(e.target.value)}
            placeholder={isBn ? "Hwehwɛ..." : "Search items"}
            className={`${field} pl-9`}
          />
        </div>
        <div className="divide-y divide-nv-100">
          {pickerList.map(p => (
            <button
              key={p.id}
              onClick={() => {
                setProductId(p.id);
                setNewCostInput("");
                setPickerOpen(false);
              }}
              className="w-full py-2.5 flex items-center gap-3 text-left cursor-pointer"
            >
              <ProductThumb src={p.image} alt={p.name} className="w-10 h-10 rounded-lg object-contain bg-white p-1 border border-nv-200/70 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <div className={`text-sm truncate ${p.id === product?.id ? "font-semibold text-em-700" : "font-medium text-ink"}`}>{cleanProductName(p.name)}</div>
                <div className="num text-xs text-ink/50">
                  {isBn ? "Tɔ" : "Cost"} {formatTaka(p.buyPrice)} · {isBn ? "Tɔn" : "Sells"} {formatTaka(p.sellPrice)}
                </div>
              </div>
              {p.id === product?.id && <Check size={16} className="text-em-700 flex-shrink-0" />}
            </button>
          ))}
          {pickerList.length === 0 && <div className="py-8 text-center text-sm text-ink/55">{isBn ? "Biribiara nni hɔ" : "No items found"}</div>}
        </div>
      </BottomSheet>

      {/* One row from the All items list */}
      <BottomSheet
        open={!!rowProduct}
        onClose={() => setRowId(null)}
        title={rowProduct ? cleanProductName(rowProduct.name) : ""}
        footer={
          rowProduct
            ? actionButton(rowProduct, costFor(rowProduct), () => {
                setBatchCosts(prev => {
                  const next = { ...prev };
                  delete next[rowProduct.id];
                  return next;
                });
                setRowId(null);
              })
            : undefined
        }
      >
        {rowProduct && (
          <div className="space-y-4">
            {costInput(batchCosts[rowProduct.id] ?? rowProduct.buyPrice, v => setBatchCosts(prev => ({ ...prev, [rowProduct.id]: v })), "pa-row-cost")}
            {answer(rowProduct, costFor(rowProduct))}
            {facts(rowProduct, costFor(rowProduct))}
          </div>
        )}
      </BottomSheet>

      {repricing && <PriceSheet rows={repricing} isBn={isBn} onChange={r => apply(r.p, r.cost, r.price, true)} onClose={finishRepricing} />}
    </PlainPage>
  );
}

/** One item with the cost it is priced from and the price it is to sell at. */
interface PriceRow {
  p: Product;
  cost: number;
  price: number;
}

/** The prices worth looking at: today's, one on the way up, the one that keeps the profit, and the next round one. */
const pricesFor = (now: number, suggested: number) => {
  const step = suggested < 20 ? 0.5 : suggested < 50 ? 1 : suggested < 200 ? 5 : 10;
  const between = Math.floor((now + suggested) / 2 / step) * step;
  const above = (Math.floor(suggested / step) + 1) * step;
  return [now, ...(between > now && between < suggested ? [between] : []), suggested, above];
};

/** One item at a time: pick its price from a short list, with the profit each one leaves. */
function PriceSheet({ rows, isBn, onChange, onClose }: { rows: PriceRow[]; isBn: boolean; onChange: (row: PriceRow) => void; onClose: (changed: PriceRow[]) => void }) {
  const { formatTaka, tNum } = useApp();
  const [at, setAt] = useState(0);
  const [price, setPrice] = useState(rows[0].price);
  /** What is typed on the last line, or null while a price from the list is chosen. */
  const [other, setOther] = useState<string | null>(null);
  const [changed, setChanged] = useState<PriceRow[]>([]);

  const { p, cost, price: suggested } = rows[at];
  const chosen = other === null ? price : Number(other) || 0;
  const keeps = Math.abs(chosen - p.sellPrice) < 0.005;
  const profit = (sells: number) => (sells > 0 ? `${tNum(Number(marginOf(cost, sells).toFixed(1)))}%`.replace("-", "−") : "");

  const next = () => {
    const done = keeps ? changed : [...changed, { p, cost, price: chosen }];
    if (!keeps) onChange({ p, cost, price: chosen });
    if (at === rows.length - 1) return onClose(done);
    setChanged(done);
    setAt(at + 1);
    setPrice(rows[at + 1].price);
    setOther(null);
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={() => onClose(changed)}
      title={cleanProductName(p.name)}
      footer={
        <button onClick={next} disabled={chosen <= 0} className={mainButton}>
          {keeps ? (isBn ? "Kora" : "Keep") : isBn ? "Fa" : "Change to"} {chosen > 0 ? formatTaka(chosen) : ""}
        </button>
      }
    >
      {rows.length > 1 ? <Steps at={at + 1} of={rows.length} /> : null}
      <TapHead left={isBn ? "Boɔ" : "Price"} right={isBn ? "Mfasoɔ" : "Profit"} />
      {pricesFor(p.sellPrice, suggested).map(n => (
        <Tap
          key={n}
          label={formatTaka(n)}
          note={n === p.sellPrice ? (isBn ? "seesei" : "now") : undefined}
          value={profit(n)}
          on={other === null && price === n}
          onClick={() => {
            setPrice(n);
            setOther(null);
          }}
        />
      ))}
      <OtherAmount key={at} label={isBn ? "Foforɔ" : "Other"} value={other ?? ""} onChange={setOther} on={other !== null} onOpen={() => setOther("")} result={profit(chosen)} end />
    </PlainSheet>
  );
}
