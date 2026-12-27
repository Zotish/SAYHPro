import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Check } from "lucide-react";
import { useApp, Product, cleanProductName } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { toast } from "../components/Toast";
import PlainPage, { BarRow, ListRow, Seg, Split, Thumb, plain } from "../components/PlainPage";
import PlainSheet, { Field, Hero, MainButton, NumberLine, OtherAmount, Row, SearchLine, Steps, Tap, TapHead, mainButton, rawAmount } from "../components/SheetKit";
import { lastCost, samePrice } from "../utils/averageCost";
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

const BASES: Array<{ id: Basis; label: string; labelBn: string }> = [
  { id: "lowest", label: "Lowest past profit", labelBn: "Mfasoɔ a ɛba fam dada" },
  { id: "average", label: "Usual profit", labelBn: "Mfasoɔ a ɛtaa ba" },
  { id: "current", label: "Today's profit", labelBn: "Seesei mfasoɔ" },
  { id: "custom", label: "My own %", labelBn: "Me ankasa %" },
];

/**
 * Feature 6 — when buying costs move, what should each item sell for so you keep
 * at least the margin you used to make? Margin history comes from past sales made
 * before the current cost.
 */
export default function WholesaleQuoter({ lang }: WholesaleQuoterProps) {
  const { products, sales, purchases, updateProduct, formatTaka, tNum } = useApp();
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

  /** What each item cost the last time it was bought. The next ones will cost that, whatever the ones on the shelf did on average. */
  const lastCosts = useMemo(() => new Map(stocked.map(p => [p.id, Number(lastCost(p, p.buyPrice, purchases).toFixed(2))])), [stocked, purchases]);
  const costNow = (p: Product) => lastCosts.get(p.id) ?? p.buyPrice;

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
  const newCost = newCostInput !== "" ? Math.max(0, Number(newCostInput) || 0) : product ? costNow(product) : 0;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");

  // ---------- all items ----------
  const [batchCosts, setBatchCosts] = useKept<Record<number, string>>("prices.costs", {});
  const [onlyFlagged, setOnlyFlagged] = useKept("prices.flagged", true);
  const [rowId, setRowId] = useState<number | null>(null);
  /** The items being repriced one after another, as they stood when the button was tapped. */
  const [repricing, setRepricing] = useState<PriceRow[] | null>(null);

  const costFor = (p: Product) =>
    batchCosts[p.id] !== undefined && batchCosts[p.id] !== "" ? Math.max(0, Number(batchCosts[p.id]) || 0) : costNow(p);
  const batchRows = stocked.map(p => ({ p, cost: costFor(p), ...calc(p, costFor(p)) }));
  const flagged = batchRows.filter(r => r.below);
  const shownRows = onlyFlagged ? flagged : batchRows;
  const priced = batchRows.filter(r => r.p.sellPrice > 0);
  const avgMargin = priced.length ? priced.reduce((s, r) => s + r.marginNow, 0) / priced.length : 0;
  const rowProduct = rowId !== null ? stocked.find(p => p.id === rowId) : undefined;

  const basisInfo = BASES.find(b => b.id === basis)!;
  const basisText = basis === "custom" ? `${customMargin}%` : isBn ? basisInfo.labelBn : basisInfo.label;

  const apply = (p: Product, cost: number, price: number, quiet = false) => {
    // Only a cost that was typed here is saved on the item
    updateProduct(p.id, { sellPrice: price, ...(samePrice(cost, costNow(p)) ? {} : { buyPrice: cost }) });
    if (!quiet)
      toast({ type: "success", lead: cleanProductName(p.name), title: `${isBn ? "boɔ foforɔ" : "now"} ${formatTaka(price)}` });
  };

  const finishRepricing = (changed: PriceRow[]) => {
    setRepricing(null);
    if (changed.length === 0) return;
    const [only] = changed;
    toast({
      type: "success",
      ...(changed.length === 1
        ? { lead: cleanProductName(only.p.name), title: `${isBn ? "boɔ foforɔ" : "now"} ${formatTaka(only.price)}` }
        : { title: isBn ? `Boɔ foforɔ akora · ${changed.length}` : `${changed.length} prices updated` }),
    });
  };

  const pct = (n: number) => `${tNum(Number(n.toFixed(1)))}%`;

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
    if (!samePrice(cost, costNow(p)))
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

  /** One item of the list: what it costs now, the price that keeps the profit, and what today's price earns. */
  const rowFacts = (p: Product) => {
    const c = calc(p, costFor(p));
    return (
      <>
        <Hero
          label={isBn ? "Tɔn no" : "Sell it for"}
          right={
            <span className={c.below ? "text-ink" : "text-em-700"}>
              {c.below ? (isBn ? "Wo boɔ ba fam dodo" : "Price is too low") : isBn ? "Wo boɔ no yɛ" : "Price is fine"}
            </span>
          }
        >
          {formatTaka(c.suggested)}
        </Hero>
        <Field
          label={isBn ? "Tɔ boɔ foforɔ" : "New buying cost"}
          money
          value={batchCosts[p.id] ?? rawAmount(costNow(p))}
          onChange={v => setBatchCosts(prev => ({ ...prev, [p.id]: v }))}
        />
        <Row label={isBn ? "Mfasoɔ a ɛkora" : "Profit kept"}>{pct(c.keep)}</Row>
        <Row label={isBn ? "Seesei boɔ" : "Selling now"}>{formatTaka(p.sellPrice)}</Row>
        <Row label={isBn ? "Mfasoɔ seesei" : "Profit now"}>{pct(c.marginNow)}</Row>
        <Row label={isBn ? "Mfasoɔ baako" : "Per item"} end>
          {formatTaka(Math.round(c.profit * 100) / 100)}
        </Row>
      </>
    );
  };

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

  /** Puts the suggested price on every item that sells too low. */
  const updateAll = (look: string) => (
    <button onClick={() => setRepricing(flagged.map(r => ({ p: r.p, cost: r.cost, price: r.suggested })))} className={look}>
      {isBn ? `Sesa boɔ ${flagged.length}` : `Update ${flagged.length} ${flagged.length === 1 ? "price" : "prices"}`}
    </button>
  );

  return (
    <PlainPage bar={view === "all" && flagged.length > 0 ? updateAll(plain.headMain) : null}>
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

      {stocked.length === 0 && <p className="py-8 text-center text-sm text-ink/55">{isBn ? "Nneɛma biara nni hɔ" : "No items yet"}</p>}

      {view === "one" && product && (
        <Split
          after
          side={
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
          }
        >
          <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:gap-x-4 lg:items-end">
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
                  {isBn ? "Tɔ" : "Cost"} {formatTaka(costNow(product))} · {isBn ? "Tɔn" : "Sells"} {formatTaka(product.sellPrice)}
                </span>
              </span>
              <ChevronDown size={18} className="text-ink/40 flex-shrink-0" />
            </button>

            <div className="flex flex-col gap-2">
              <label htmlFor="pa-one-cost" className={plain.label}>
                {isBn ? "Tɔ boɔ foforɔ" : "New buying cost"}
              </label>
              <div className="flex items-center gap-2 h-[46px] px-3.5 bg-white border border-nv-200 rounded-xl focus-within:border-ink">
                <span className="text-[15px] text-ink/55">₵</span>
                <input
                  id="pa-one-cost"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={newCostInput === "" ? costNow(product) : newCostInput}
                  onChange={e => setNewCostInput(e.target.value)}
                  className="num flex-1 min-w-0 h-full bg-transparent text-[15px] font-medium text-ink focus:outline-hidden focus:shadow-none!"
                />
              </div>
            </div>
          </div>

          {priceView(product, newCost)}
          {actionButton(product, newCost, () => setNewCostInput(""))}
        </Split>
      )}

      {view === "all" && stocked.length > 0 && (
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
                  className={`cursor-pointer ${onlyFlagged === f.id ? "text-ink" : "text-ink/55 hover:text-ink"}`}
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
                      <span className={`block num font-medium ${r.below ? "text-ink" : "text-ink/55"}`}>{formatTaka(r.suggested)}</span>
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

          {flagged.length > 0 && updateAll(`${plain.btn} lg:hidden!`)}
        </>
      )}

      {/* Which profit to keep */}
      {basisOpen ? (
        <PlainSheet
          isBn={isBn}
          onClose={() => setBasisOpen(false)}
          title={isBn ? "Mfasoɔ bɛn na wobɛkora?" : "Which profit to keep?"}
          footer={
            <button onClick={() => setBasisOpen(false)} className={mainButton}>
              {isBn ? "Wie" : "Done"}
            </button>
          }
        >
          {BASES.map(b => (
            <Tap key={b.id} label={isBn ? b.labelBn : b.label} on={basis === b.id} onClick={() => setBasis(b.id)} />
          ))}
          {basis === "custom" ? (
            <NumberLine label={isBn ? "Mfasoɔ a wopɛ (%)" : "Profit to keep (%)"} count min={1} value={customMargin} onChange={n => setCustomMargin(Math.min(95, n))} />
          ) : null}
        </PlainSheet>
      ) : null}

      {/* Pick an item */}
      {pickerOpen ? (
        <PlainSheet isBn={isBn} onClose={() => setPickerOpen(false)} title={isBn ? "Yi nnoɔma" : "Choose an item"}>
          <SearchLine isBn={isBn} value={pickerQuery} onChange={setPickerQuery} />
          {pickerList.map(p => (
            <ListRow
              key={p.id}
              tight
              pic={<Thumb src={p.image} size={40} />}
              name={cleanProductName(p.name)}
              sub={`${isBn ? "Tɔ" : "Cost"} ${formatTaka(costNow(p))} · ${isBn ? "Tɔn" : "Sells"} ${formatTaka(p.sellPrice)}`}
              action={p.id === product?.id ? <Check size={18} className="text-em-700 flex-shrink-0" aria-hidden /> : null}
              onClick={() => {
                setProductId(p.id);
                setNewCostInput("");
                setPickerOpen(false);
              }}
            />
          ))}
          {pickerList.length === 0 ? <p className="py-8 text-center text-sm text-ink/55">{isBn ? "Biribiara nni hɔ" : "No items found"}</p> : null}
        </PlainSheet>
      ) : null}

      {/* One row from the All items list */}
      {rowProduct ? (
        <PlainSheet
          isBn={isBn}
          onClose={() => setRowId(null)}
          title={cleanProductName(rowProduct.name)}
          footer={actionButton(rowProduct, costFor(rowProduct), () => {
            setBatchCosts(prev => {
              const next = { ...prev };
              delete next[rowProduct.id];
              return next;
            });
            setRowId(null);
          })}
        >
          {rowFacts(rowProduct)}
        </PlainSheet>
      ) : null}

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
        <MainButton isBn={isBn} onClick={next} need={chosen <= 0 && { say: isBn ? "Kyerɛw boɔ" : "Enter price", at: isBn ? "Foforɔ" : "Other" }}>
          {keeps ? (isBn ? "Kora" : "Keep") : isBn ? "Fa" : "Change to"} {chosen > 0 ? formatTaka(chosen) : ""}
        </MainButton>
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
