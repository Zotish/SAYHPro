import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ClipboardList, Search, ChevronRight, ShoppingBag, X } from "lucide-react";
import { useApp, PriceChange, Product, Purchase, PurchaseItem, PurchaseOrder, cleanProductName } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { useBuyAdvice } from "../context/useBuyAdvice";
import { lastCost, samePrice } from "../utils/averageCost";
import { priceForMargin, productMarginHistory, recordTime } from "../utils/erpCalculations";
import BatchFields, { NO_BATCH, batchFits, batchOf, batchText, type BatchText } from "../components/BatchFields";
import BuyStockSheet from "../components/BuyStockSheet";
import { dayStart, shortDay } from "../components/DateRangeCalendar";
import EditDelete from "../components/EditDelete";
import ItemSheet from "../components/ItemSheet";
import PlainPage, { ListRow, Seg, Thumb, plain } from "../components/PlainPage";
import PlainSheet, { AmountInput, Ends, Field, Hero, Pair, PairField, Part, Row, Stack, Stepper, Tap, TitleChoice, Words, canType, mainButton, rawAmount } from "../components/SheetKit";
import { BarAdd } from "../components/TitleBar";
import useAccountPick from "../components/useAccountPick";
import { initialsOf, shortName, tradingName } from "../utils/avatar";
import { purchaseMoney } from "../utils/purchaseFix";
import { itemKey, usualItems, withItems } from "../utils/purchaseHistory";
import { cameOf, dayKey, keyDay, orderState, orderText, orderTotal, restOf } from "../utils/purchaseOrders";
import { toWhatsAppNumber } from "../utils/receiptPdf";
import { typedExpiry } from "../utils/stock";

interface PurchasesProps {
  lang: "en" | "bn";
  setScreen?: (screen: string) => void;
  onBack?: () => void;
}

const STATUS_META: Record<string, { label: string; labelBn: string }> = {
  paid: { label: "Paid", labelBn: "Wɔatua" },
  partial: { label: "Part paid", labelBn: "Wɔatua fa" },
  credit: { label: "Unpaid", labelBn: "Wɔntuaeɛ" },
};

type PayMode = "full" | "part" | "credit";
interface Line {
  product: string;
  qty: number;
  cost: number;
}
/** A line while it is typed: what is in the boxes, not yet numbers. */
interface TypedLine {
  product: string;
  qty: string;
  cost: string;
  /** Goods with a date on them. */
  batch?: BatchText;
  /** The line of the saved purchase it is, when that is put right. */
  saved?: PurchaseItem;
}

/** What one costs. The box shows pesewas; a saved cost that was not touched keeps its own decimals. */
const costOf = (l: TypedLine) => (l.saved && l.cost === rawAmount(l.saved.cost) ? l.saved.cost : Number(l.cost) || 0);

/** Orders listed before the rest fold behind "See all". */
const LATEST_ORDERS = 3;

interface Draft {
  supplier: string;
  lines: Line[];
  /** The order these goods came on. */
  orderId?: string;
}

/** When ordered goods should come: "29 Dec", "3 days late". */
const comesText = (o: PurchaseOrder, isBn: boolean) => {
  if (!o.expected) return { text: "", late: false };
  const day = keyDay(o.expected);
  const late = Math.round((dayStart(Date.now()) - day) / (24 * 60 * 60 * 1000));
  if (late <= 0) return { text: shortDay(day), late: false };
  return { text: isBn ? `nna ${late} atwam` : `${late} ${late === 1 ? "day" : "days"} late`, late: true };
};

export default function Purchases({ lang, setScreen }: PurchasesProps) {
  const { purchases, purchaseOrders, suppliers, products, sales, updateProduct, recordSupplierPayment, deletePurchase, askIfShort, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  const goods = useMemo(() => products.filter(p => p.type !== "service"), [products]);

  /** The new purchase being written, with the items it starts from; null while its sheet is closed. */
  const [draft, setDraft] = useState<Draft | null>(null);
  /** An order to a supplier being written: a new one, or one that is changed. */
  const [ordering, setOrdering] = useState<PurchaseOrder | "new" | null>(null);
  const [plannedId, setPlannedId] = useKept<string | null>("purchases.order", null);
  const planned = purchaseOrders.find(o => o.id === plannedId) || null;

  // ---- Lists ----
  const [search, setSearch] = useKept("purchases.search", "");
  const [searching, setSearching] = useState(!!search);
  const [showAll, setShowAll] = useKept("purchases.all", false);
  // The phone app bar's slot for this page's own icons
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  useEffect(() => setBarEl(document.getElementById("mobile-bar-actions")), []);
  const [statusFilter, setStatusFilter] = useKept<"all" | "unpaid" | "paid">("purchases.filter", "all");
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);
  /** The open order is being put right. */
  const [editing, setEditing] = useState(false);
  // Products whose buying cost changed with the last purchase → offer new selling prices
  const [newCosts, setPriceChanges] = useState<PriceChange[]>([]);
  // Undoing the purchase puts the old cost back, and then there is no price left to check
  const priceChanges = newCosts.filter(c => {
    const p = products.find(x => x.id === c.productId);
    return !!p && samePrice(lastCost(p, p.buyPrice, purchases), c.newCost);
  });

  const productByName = (name: string) => goods.find(p => p.name === name);

  const openNewPurchase = () => setDraft({ supplier: suppliers[0]?.name || "", lines: [] });

  /**
   * Same rule as Price Advisory: keep at least the lowest profit % this item made
   * on earlier sales (at older costs). With no such sales, keep the profit it had
   * at the old cost. Rounded up to 50 pesewas.
   */
  const profitToKeep = (c: PriceChange) => {
    const p = products.find(x => x.id === c.productId);
    const h = p ? productMarginHistory(p, sales, { excludeCost: c.newCost }) : null;
    const oldProfit = c.sellPrice > 0 ? ((c.sellPrice - c.oldCost) / c.sellPrice) * 100 : 0;
    return h?.lowestPct ?? oldProfit;
  };
  const suggestedPrice = (c: PriceChange) => Math.ceil(priceForMargin(c.newCost, profitToKeep(c)) * 2 - 1e-9) / 2;

  const q = search.toLowerCase();
  const filtered = purchases.filter(
    p =>
      (statusFilter === "all" || (statusFilter === "unpaid" ? p.due > 0 : p.due <= 0)) &&
      (p.supplier.toLowerCase().includes(q) || p.id.toLowerCase().includes(q) || (p.invoiceNo || "").toLowerCase().includes(q))
  );

  // The same list as on Home and in Restock Advisory
  const { toBuy } = useBuyAdvice();
  const [filling, setFilling] = useState(false);

  const openOrder = purchases.find(p => p.id === openOrderId) || null;

  // What was bought from each supplier (in the orders showing), with the part still owed
  const bySupplier = Object.values(
    filtered.reduce<Record<string, { name: string; total: number; due: number }>>((acc, x) => {
      const row = (acc[x.supplier] ||= { name: x.supplier, total: 0, due: 0 });
      row.total += x.total;
      row.due += x.due;
      return acc;
    }, {})
  ).sort((x, y) => y.total - x.total);
  const topSupplier = Math.max(1, ...bySupplier.map(x => x.total));
  const shownTotal = filtered.reduce((sum, x) => sum + x.total, 0);
  const shownDue = filtered.reduce((sum, x) => sum + x.due, 0);
  const narrowed = !!q || statusFilter !== "all";
  // Ordered, and not (all) here yet: the first to come on top
  const coming = purchaseOrders
    .filter(o => statusFilter === "all" && (o.supplier.toLowerCase().includes(q) || o.id.toLowerCase().includes(q)) && ["open", "part"].includes(orderState(o, purchases)))
    .sort((a, b) => (a.expected || "9").localeCompare(b.expected || "9"));
  const add = [
    { icon: ShoppingBag, label: isBn ? "Tɔ Nnoɔma Foforɔ" : "New purchase", onClick: openNewPurchase },
    { icon: ClipboardList, label: isBn ? "Ahyɛdeɛ foforɔ" : "New order", onClick: () => setOrdering("new") },
  ];
  const orders = showAll || narrowed ? filtered : filtered.slice(0, LATEST_ORDERS);
  const shortDate = (d: string) => d.replace(/,\s*\d{4}$/, "");

  const searchField = (
    <div className="relative">
      <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40" />
      <input
        value={search}
        onChange={e => setSearch(e.target.value)}
        type="text"
        autoFocus={searching && !search}
        aria-label={isBn ? "Hwehwɛ" : "Search"}
        placeholder={isBn ? "Hwehwɛ agorɔfoɔ anaa order" : "Search supplier or order no."}
        className="w-full h-[46px] pl-10 pr-3 text-[15px] bg-white border border-nv-200 rounded-xl placeholder:text-ink/40 focus:border-ink focus:outline-hidden focus:shadow-none!"
      />
    </div>
  );
  const iconBtn = "w-10 h-10 rounded-full flex items-center justify-center text-ink hover:bg-nv-100 active:bg-nv-100 cursor-pointer";

  return (
    <PlainPage>
      {/* Search and New purchase live in the app bar on phones */}
      {barEl &&
        createPortal(
          <>
            <button
              onClick={() => {
                setSearching(v => !v);
                setSearch("");
              }}
              aria-label={isBn ? "Hwehwɛ" : "Search"}
              aria-pressed={searching}
              className={iconBtn}
            >
              {searching ? <X size={19} /> : <Search size={19} />}
            </button>
            <BarAdd items={add} />
          </>,
          barEl
        )}
      {searching ? <div className="lg:hidden">{searchField}</div> : null}
      <div className="hidden lg:flex items-center gap-3">
        <div className="flex-1">{searchField}</div>
        <button onClick={add[1].onClick} className={plain.side}>
          {add[1].label}
        </button>
        <button onClick={add[0].onClick} className={`${plain.btn} w-auto! px-5`}>
          {add[0].label}
        </button>
      </div>

      <Seg
        items={[
          { id: "all", label: isBn ? "Nyinaa" : "All" },
          { id: "unpaid", label: isBn ? "Aka" : "Unpaid" },
          { id: "paid", label: isBn ? "Wɔatua" : "Paid" },
        ]}
        value={statusFilter}
        onChange={setStatusFilter}
      />

      {/* Bought from each supplier: the part paid, and the part still owed */}
      <div className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className={plain.label}>{isBn ? "Nea wotɔeɛ" : "Bought"}</span>
          <span className={plain.mid}>{formatTaka(shownTotal)}</span>
        </div>
        {bySupplier.map(x => (
          <button
            key={x.name}
            onClick={() => {
              setSearch(shortName(x.name));
              setSearching(true);
            }}
            className="block w-full text-left cursor-pointer"
          >
            <span className="flex items-center justify-between gap-3 text-[13px]">
              <span className="min-w-0 truncate text-ink">{shortName(x.name)}</span>
              <span className="num font-medium text-ink flex-shrink-0">{formatTaka(x.total)}</span>
            </span>
            <span className="flex gap-0.5 h-1.5 mt-[5px] rounded-full bg-nv-100 overflow-hidden" aria-hidden>
              {x.total - x.due > 0 && <span className="h-full rounded-full bg-em-700" style={{ width: `${((x.total - x.due) / topSupplier) * 100}%` }} />}
              {x.due > 0 && <span className="h-full rounded-full bg-em-300" style={{ width: `${(x.due / topSupplier) * 100}%` }} />}
            </span>
          </button>
        ))}
        {bySupplier.length > 0 && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink/55">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-xs bg-em-700" />
              {isBn ? "Wɔatua" : "Paid"}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-xs bg-em-300" />
              {isBn ? "Ka" : "Payables"} <span className="num">{formatTaka(shownDue)}</span>
            </span>
          </div>
        )}
      </div>

      {/* Restock prompt: only when something needs buying */}
      {toBuy.length > 0 && (
        <div className={plain.list}>
          <button onClick={() => setFilling(true)} className={`${plain.row} cursor-pointer`}>
            <span>
              {isBn ? "Stock asa" : "Low stock"} <span className="num">{tNum(toBuy.length)}</span>
            </span>
            <span className={`${plain.link} flex items-center gap-0.5 flex-shrink-0`}>
              {isBn ? "Hyehyɛ" : "Auto-fill"} <ChevronRight size={15} />
            </span>
          </button>
        </div>
      )}

      {/* Ordered, still to come */}
      {coming.length > 0 && (
        <>
          <div className={plain.section}>
            <span>{isBn ? "Ɛreba" : "To come"}</span>
            <span className="num">{tNum(coming.length)}</span>
          </div>
          <div className={`${plain.list} -mt-2.5`}>
            {coming.map(o => {
              const when = comesText(o, isBn);
              const came = cameOf(o, purchases).filter((n, i) => n >= o.items[i].qty).length;
              return (
                <button key={o.id} onClick={() => setPlannedId(o.id)} className={`${plain.row} cursor-pointer`}>
                  <span className="flex items-center gap-3 min-w-0">
                    <span className={plain.avatar}>{initialsOf(o.supplier)}</span>
                    <span className="min-w-0">
                      <span className="block truncate">{shortName(o.supplier)}</span>
                      <span className={`num block truncate ${plain.sub}`}>
                        {o.id} ·{" "}
                        {orderState(o, purchases) === "part"
                          ? isBn
                            ? `${tNum(came)} / ${tNum(o.items.length)} aba`
                            : `${tNum(came)} of ${tNum(o.items.length)} came`
                          : `${tNum(o.items.length)} ${isBn ? "nneɛma" : o.items.length === 1 ? "item" : "items"}`}
                      </span>
                    </span>
                  </span>
                  <span className="text-right flex-shrink-0">
                    <span className="block num font-medium">{formatTaka(orderTotal(o.items))}</span>
                    <span className={`block num text-[13px] mt-0.5 ${when.late ? "text-ink font-medium" : "text-ink/55"}`}>{when.text}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Orders */}
      <div className={plain.section}>
        <span>{narrowed ? (isBn ? "Ntɔdeɛ" : "Purchases") : isBn ? "Ntɔdeɛ foforɔ" : "Latest purchases"}</span>
        {!showAll && !narrowed && filtered.length > LATEST_ORDERS ? (
          <button onClick={() => setShowAll(true)} className={plain.link}>
            {isBn ? "Hwɛ nyinaa" : "See all"} <span className="num">{tNum(filtered.length)}</span>
          </button>
        ) : (
          <span className="num">{tNum(filtered.length)}</span>
        )}
      </div>
      {orders.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink/55">{isBn ? "Ntɔdeɛ biara nni hɔ" : "No purchases here"}</p>
      ) : (
        <div className={`${plain.list} -mt-2.5`}>
          {orders.map(x => {
            const m = STATUS_META[x.status] || STATUS_META.paid;
            return (
              <button key={x.id} onClick={() => setOpenOrderId(x.id)} className={`${plain.row} cursor-pointer`}>
                <span className="flex items-center gap-3 min-w-0">
                  <span className={plain.avatar}>{initialsOf(x.supplier)}</span>
                  <span className="min-w-0">
                    <span className="block truncate">{shortName(x.supplier)}</span>
                    <span className={`block truncate ${plain.sub}`}>
                      {shortDate(x.date)} · <span className="num">{tNum(x.itemCount)}</span> {x.itemCount === 1 ? (isBn ? "adeɛ" : "item") : isBn ? "nneɛma" : "items"}
                    </span>
                  </span>
                </span>
                <span className="text-right flex-shrink-0">
                  <span className="block num font-medium">{formatTaka(x.total)}</span>
                  <span className={`block num text-[13px] mt-0.5 ${x.due > 0 ? "text-ink font-medium" : "text-ink/55"}`}>
                    {x.status === "partial" ? `${formatTaka(x.due)} ${isBn ? "aka" : "due"}` : isBn ? m.labelBn : m.label}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {filling && <BuyStockSheet advice={toBuy} isBn={isBn} onClose={() => setFilling(false)} />}

      {draft && (
        <NewPurchaseSheet
          isBn={isBn}
          start={draft}
          // Goods that came on an order: back to that order
          onBack={draft.orderId ? () => setDraft(null) : undefined}
          onClose={() => {
            setDraft(null);
            setPlannedId(null);
          }}
          onSaved={changes => {
            setDraft(null);
            setPlannedId(null);
            setPriceChanges(changes);
          }}
        />
      )}

      {ordering && (
        <NewPurchaseSheet
          isBn={isBn}
          plan={ordering}
          onBack={ordering === "new" ? undefined : () => setOrdering(null)}
          onClose={() => {
            setOrdering(null);
            setPlannedId(null);
          }}
          onSaved={() => setOrdering(null)}
          onOrdered={o => {
            setOrdering(null);
            // Straight to where it is sent to the supplier
            setPlannedId(o.id);
          }}
        />
      )}
      {planned && !ordering && !draft && (
        <PlannedSheet
          order={planned}
          isBn={isBn}
          onClose={() => setPlannedId(null)}
          onEdit={() => setOrdering(planned)}
          onReceive={() =>
            setDraft({
              supplier: planned.supplier,
              lines: restOf(planned, purchases).map(i => ({ product: goods.find(p => p.id === i.productId)?.name ?? i.product, qty: i.qty, cost: i.cost })),
              orderId: planned.id,
            })
          }
        />
      )}

      {openOrder && editing && (
        <NewPurchaseSheet
          isBn={isBn}
          order={openOrder}
          onBack={() => setEditing(false)}
          onClose={() => {
            setEditing(false);
            setOpenOrderId(null);
          }}
          onSaved={changes => {
            setEditing(false);
            setOpenOrderId(null);
            setPriceChanges(changes);
          }}
        />
      )}

      {/* ---------------- Order detail ---------------- */}
      {openOrder && !editing && (
        <OrderSheet
          key={`${openOrder.id}-${openOrder.due}`}
          order={openOrder}
          isBn={isBn}
          onClose={() => setOpenOrderId(null)}
          onPay={(amount, account) =>
            askIfShort(account, amount, () => {
              const sup = suppliers.find(s => s.name === openOrder.supplier);
              if (sup) recordSupplierPayment(sup.id, amount, account, openOrder.id);
              // Left open, the same button would at once offer the rest of the balance to a second tap
              setOpenOrderId(null);
            })
          }
          onEdit={() => setEditing(true)}
          onDelete={() => {
            deletePurchase(openOrder.id);
            setOpenOrderId(null);
          }}
          canPay={suppliers.some(s => s.name === openOrder.supplier)}
          productImage={name => productByName(name)?.image}
          formatTaka={formatTaka}
          tNum={tNum}
        />
      )}

      {/* ---------------- Price check after costs changed ---------------- */}
      <PlainSheet
        isBn={isBn}
        open={priceChanges.length > 0}
        onClose={() => setPriceChanges([])}
        title={isBn ? "Tɔ boɔ asesa" : "Buying cost changed"}
        footer={
          <button onClick={() => setPriceChanges([])} className={`${plain.side} w-full`}>
            {isBn ? "Gyae boɔ no" : "Keep prices"}
          </button>
        }
      >
        {priceChanges.map(c => {
          const price = suggestedPrice(c);
          return (
            <div key={c.productId} className="flex items-center gap-3 py-3 border-b border-nv-100 text-[15px] text-ink">
              <div className="flex-1 min-w-0">
                <div className="truncate leading-5">{cleanProductName(c.name)}</div>
                <div className="num mt-0.5 text-[13px] leading-[18px] text-ink/55">
                  {isBn ? "Tɔ boɔ" : "Cost"} {formatTaka(c.oldCost)} → <span className="text-ink">{formatTaka(c.newCost)}</span> · {isBn ? "tɔn" : "selling"} {formatTaka(c.sellPrice)}
                </div>
                <div className="num text-[13px] leading-[18px] text-ink/55">
                  {isBn ? "Mfasoɔ a ɛkora" : "Profit kept"} {tNum(Number(profitToKeep(c).toFixed(1)))}%
                </div>
              </div>
              {price > c.sellPrice + 0.001 ? (
                <button
                  onClick={() => {
                    updateProduct(c.productId, { sellPrice: price });
                    setPriceChanges(prev => prev.filter(x => x.productId !== c.productId));
                  }}
                  className={`${plain.act} num min-h-11`}
                >
                  {isBn ? "Tɔn" : "Sell at"} {formatTaka(price)}
                </button>
              ) : (
                <span className="text-[13px] text-ink/55 whitespace-nowrap flex-shrink-0">{isBn ? "Boɔ no yɛ" : "Price is fine"}</span>
              )}
            </div>
          );
        })}
      </PlainSheet>
    </PlainPage>
  );
}

interface NewPurchaseProps {
  isBn: boolean;
  /** What a new one starts with. */
  start?: Draft;
  /** Puts this saved purchase right instead. */
  order?: Purchase;
  /** Not a purchase yet but an order to the supplier: nothing came and nothing is paid. "new", or the one that is changed. */
  plan?: PurchaseOrder | "new";
  onOrdered?: (order: PurchaseOrder) => void;
  onBack?: () => void;
  onClose: () => void;
  onSaved: (changes: PriceChange[]) => void;
}

/** What came today: tap + on the supplier's usual items, then how it was paid. */
function NewPurchaseSheet({ isBn, start = { supplier: "", lines: [] }, order, plan, onOrdered, onBack, onClose, onSaved }: NewPurchaseProps) {
  const { purchases, addPurchase, updatePurchase, saveOrder, askIfShort, suppliers, products, batches, accounts, formatTaka } = useApp();
  const goods = useMemo(() => products.filter(p => p.type !== "service"), [products]);
  const productByName = (name: string) => goods.find(p => p.name === name);

  /** What an item cost the last time it was bought. */
  const costNow = (p: Product | undefined) => (p ? lastCost(p, p.buyPrice, purchases) : 0);

  /** The items this supplier usually brings, none of them counted yet. */
  const usualLines = (name: string): TypedLine[] =>
    usualItems(purchases, name)
      .map(item => goods.find(p => itemKey(p.name) === item))
      .filter(p => p !== undefined)
      .map(p => ({ product: p.name, qty: "0", cost: rawAmount(costNow(p)) }));

  /** The lines of the saved purchase, as they are typed. */
  const savedLines = (from: Purchase): TypedLine[] =>
    withItems(from, goods).items.map(i => ({
      product: goods.find(p => p.id === i.productId)?.name ?? i.product,
      qty: String(i.qty),
      cost: rawAmount(i.cost),
      batch: i.batchNo || i.expiry ? { no: i.batchNo || "", expiry: typedExpiry(i.expiry) } : undefined,
      saved: i,
    }));

  const planned = plan && plan !== "new" ? plan : undefined;
  const [supplier, setSupplier] = useState(order?.supplier ?? planned?.supplier ?? (start.supplier || (plan ? suppliers[0]?.name || "" : "")));
  const [lines, setLines] = useState<TypedLine[]>(() => {
    if (order) return savedLines(order);
    const from = planned ? planned.items.map(i => ({ ...i, product: goods.find(p => p.id === i.productId)?.name ?? i.product })) : start.lines;
    return from.length ? from.map(l => ({ product: l.product, qty: String(l.qty), cost: rawAmount(l.cost) })) : usualLines(supplier);
  });
  const [expected, setExpected] = useState<number | null>(planned?.expected ? keyDay(planned.expected) : null);
  const [payMode, setPayMode] = useState<PayMode>(!order || order.due <= 0 ? "full" : order.paid > 0 ? "part" : "credit");
  const [partAmount, setPartAmount] = useState(order && order.due > 0 ? rawAmount(order.paid) : "");
  const [accountId, setAccountId] = useState(order?.paidFrom || accounts[0]?.id || "cash");
  const [day, setDay] = useState(() => dayStart((order && recordTime(order)) || Date.now()));
  const [invoiceNo, setInvoiceNo] = useState(order?.invoiceNo || "");
  const [picking, setPicking] = useState<"supplier" | "item" | "account" | "day" | "expected" | null>(null);
  /** The line whose batch number and date are being typed. */
  const [dating, setDating] = useState<number | null>(null);
  /** The name of an item that is not on the list yet. */
  const [adding, setAdding] = useState<string | null>(null);

  const total = lines.reduce((sum, l) => sum + (Number(l.qty) || 0) * costOf(l), 0);
  const paidNow = payMode === "full" ? total : payMode === "credit" ? 0 : Math.min(total, Number(partAmount) || 0);
  const canSave = total > 0 && !!supplier && (!!plan || payMode !== "part" || paidNow > 0) && lines.every(l => batchFits(l.batch || NO_BATCH));
  const account = accounts.find(a => a.id === accountId);

  const updateLine = (idx: number, patch: Partial<TypedLine>) => setLines(prev => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  const chooseSupplier = (name: string) => {
    setSupplier(name);
    // Keep what is already counted, and offer the new supplier's usual items after it
    setLines(prev => {
      const counted = prev.filter(l => Number(l.qty) > 0);
      return [...counted, ...usualLines(name).filter(u => !counted.some(c => c.product === u.product))];
    });
    setPicking(null);
  };

  const save = () => {
    if (!canSave) return;
    if (plan) {
      const items = lines.filter(l => Number(l.qty) > 0).map(l => ({ product: l.product, productId: productByName(l.product)?.id, qty: Number(l.qty), cost: costOf(l) }));
      onOrdered?.(saveOrder({ id: planned?.id, supplier, items, expected: expected === null ? undefined : dayKey(expected) }));
      return;
    }
    const purchase = {
      orderId: start.orderId,
      supplier,
      invoiceNo: invoiceNo.trim() || `SUP-${Date.now().toString().slice(-4)}`,
      date: new Date(day).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      items: lines
        .filter(l => Number(l.qty) > 0)
        .map(l => ({ product: l.product, productId: l.saved?.productId, qty: Number(l.qty), cost: costOf(l), ...batchOf(l.batch || NO_BATCH) })),
      paid: paidNow,
      paymentMethod: accountId,
    };
    askIfShort(accountId, order ? purchaseMoney(order, paidNow, accountId).out : paidNow, () =>
      onSaved(order ? updatePurchase(order.id, purchase) : addPurchase(purchase))
    );
  };

  if (adding !== null) {
    return (
      <ItemSheet
        isBn={isBn}
        depth={onBack ? 3 : 2}
        bought
        start={{ name: adding }}
        onClose={() => setAdding(null)}
        onAdded={(items, counts) => setLines(prev => [...prev, ...items.map((p, i) => ({ product: p.name, qty: String(counts[i] || 1), cost: rawAmount(p.buyPrice) }))])}
      />
    );
  }

  if (dating !== null && lines[dating]) {
    const line = lines[dating];
    const done = () => setDating(null);
    return (
      <PlainSheet
        isBn={isBn}
        onClose={onClose}
        onBack={done}
        depth={onBack ? 3 : 2}
        title={line.product}
        footer={
          <button onClick={done} disabled={!batchFits(line.batch || NO_BATCH)} className={mainButton}>
            {isBn ? "Ɛyɛ" : "Done"}
          </button>
        }
      >
        <BatchFields open value={line.batch || NO_BATCH} onChange={batch => updateLine(dating, { batch })} isBn={isBn} end />
      </PlainSheet>
    );
  }

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      onBack={onBack}
      title={<TitleChoice onClick={() => setPicking("supplier")}>{supplier ? tradingName(supplier) : isBn ? "Agorɔfoɔ" : "Supplier"}</TitleChoice>}
      footer={
        <button onClick={save} disabled={!canSave} className={mainButton}>
          {plan ? (isBn ? "Kora ahyɛdeɛ" : "Save order") : isBn ? "Kora" : "Save"}
          {total > 0 ? ` · ${formatTaka(total)}` : ""}
        </button>
      }
      list={
        picking === "supplier"
          ? {
              title: isBn ? "Agorɔfoɔ" : "Supplier",
              value: supplier,
              items: suppliers.map(x => ({ id: x.name, label: shortName(x.name) })),
              onPick: chooseSupplier,
              onNew: chooseSupplier,
            }
          : picking === "item"
          ? {
              title: isBn ? "Adeɛ" : "Item",
              items: goods.filter(g => !lines.some(l => l.product === g.name)).map(g => ({ id: g.name, label: g.name, value: formatTaka(costNow(g)) })),
              onPick: name => {
                setLines(prev => [...prev, { product: name, qty: "1", cost: rawAmount(costNow(productByName(name))) }]);
                setPicking(null);
              },
              onNew: name => {
                setAdding(name);
                setPicking(null);
              },
            }
          : picking === "account"
          ? {
              title: isBn ? "Tua fi" : "From",
              value: accountId,
              items: accounts.map(a => ({ id: a.id, label: a.name, value: formatTaka(a.balance) })),
              onPick: id => {
                setAccountId(id);
                setPicking(null);
              },
            }
          : null
      }
      calendar={
        picking === "expected"
          ? {
              title: isBn ? "Da a ɛbɛba" : "Expected",
              day: expected,
              min: dayStart(Date.now()),
              onPick: d => {
                setExpected(d);
                setPicking(null);
              },
              onClear:
                expected === null
                  ? undefined
                  : () => {
                      setExpected(null);
                      setPicking(null);
                    },
            }
          : picking === "day"
          ? {
              title: isBn ? "Da" : "Date",
              day,
              max: Date.now(),
              onPick: d => {
                setDay(d);
                setPicking(null);
              },
            }
          : null
      }
      onPickClose={() => setPicking(null)}
    >
      {lines.map((l, idx) => {
        const item = productByName(l.product);
        const usualCost = l.saved?.cost ?? costNow(item);
        const changed = Math.abs(costOf(l) - usualCost) >= 0.01;
        const dated = batchText(batchOf(l.batch || NO_BATCH));
        // Asked for only on goods that had a date before; on the others a tap on the name opens it
        const asksDate = !plan && !dated && Number(l.qty) > 0 && batches.some(b => b.productId === item?.id);
        return (
          <div key={`${l.product}-${idx}`} className="flex items-center gap-3 min-h-[52px] py-1.5 border-b border-nv-100 text-base sm:text-[15px] text-ink">
            <button type="button" onClick={plan ? undefined : () => setDating(idx)} className={`flex-1 min-w-0 leading-5 text-left ${plan ? "cursor-default" : "cursor-pointer"}`}>
              <span className="line-clamp-2">{l.product}</span>
              {changed ? (
                <span className="num block text-[13px] text-ink/55">
                  {isBn ? "Kane" : "Was"} {formatTaka(usualCost)}
                </span>
              ) : null}
              {dated ? <span className="num block text-[13px] text-ink/55">{dated}</span> : null}
              {asksDate ? <span className="block text-[13px] text-em-700">{isBn ? "Batch, da a ɛbɛsɛe" : "Batch, expiry"}</span> : null}
            </button>
            <label className="border-b border-transparent focus-within:border-em-700 cursor-text">
              <AmountInput quiet={!changed} value={l.cost} onChange={cost => updateLine(idx, { cost })} name={`${l.product}: ${isBn ? "boɔ baako" : "cost each"}`} />
            </label>
            <Stepper decimals={3} value={l.qty} onChange={qty => updateLine(idx, { qty })} name={l.product} />
          </div>
        );
      })}
      <Tap label={lines.length ? (isBn ? "Adeɛ foforɔ" : "Other item") : isBn ? "Fa adeɛ ka ho" : "Add item"} go onClick={() => setPicking("item")} />
      <Row label={isBn ? "Ne nyinaa" : "Total"} sum end>
        {formatTaka(total)}
      </Row>
      {plan ? (
        <Row label={isBn ? "Da a ɛbɛba" : "Expected"} onClick={() => setPicking("expected")} end>
          {expected === null ? <span className="text-ink/35">{isBn ? "Fa ka ho" : "Add"}</span> : shortDay(expected)}
        </Row>
      ) : (
        <>
          <Words
            fit
            value={payMode}
            onChange={setPayMode}
            items={[
              { id: "full", label: isBn ? "Wɔatua" : "Paid" },
              { id: "part", label: isBn ? "Wɔatua fa" : "Part paid" },
              { id: "credit", label: isBn ? "Bosea" : "On credit" },
            ]}
          />
          {payMode === "part" ? <Field label={isBn ? "Sika a wotua seesei" : "Paid now"} money value={partAmount} onChange={setPartAmount} autoFocus={canType()} /> : null}
          {payMode === "full" ? null : (
            <Row label={`${isBn ? "Wobɛka" : "You'll owe"}${supplier ? ` ${tradingName(supplier)}` : ""}`}>{formatTaka(total - paidNow)}</Row>
          )}
          {payMode === "credit" ? null : (
            <Row label={isBn ? "Tua fi" : "From"} onClick={() => setPicking("account")}>
              {account?.name}
            </Row>
          )}
          <Pair
            left={shortDay(day)}
            onLeft={() => setPicking("day")}
            right={<PairField value={invoiceNo} onChange={setInvoiceNo} placeholder={isBn ? "Invois nɔma" : "Invoice no."} />}
            end
          />
        </>
      )}
    </PlainSheet>
  );
}

interface PlannedSheetProps {
  order: PurchaseOrder;
  isBn: boolean;
  onClose: () => void;
  onReceive: () => void;
  onEdit: () => void;
}

/** One order to a supplier: what came of it, send it, and take in what comes. */
function PlannedSheet({ order, isBn, onClose, onReceive, onEdit }: PlannedSheetProps) {
  const { purchases, suppliers, settings, closeOrder, deleteOrder, formatTaka, tNum } = useApp();
  const came = cameOf(order, purchases);
  const state = orderState(order, purchases);
  const waits = state === "open" || state === "part";
  const when = comesText(order, isBn);

  const send = () => {
    const phone = suppliers.find(s => s.name === order.supplier)?.contact;
    const num = phone ? toWhatsAppNumber(phone) : "";
    const text = encodeURIComponent(orderText(order, settings, order.expected ? shortDay(keyDay(order.expected)) : undefined));
    window.open(num ? `https://wa.me/${num}?text=${text}` : `https://wa.me/?text=${text}`, "_blank", "noopener");
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={shortName(order.supplier)}
      footer={
        waits ? (
          <div className="flex gap-2.5">
            <button onClick={send} className={plain.side}>
              {isBn ? "Mane" : "Send"}
            </button>
            <button onClick={onReceive} className={`${mainButton} flex-1`}>
              {isBn ? "Gye nneɛma" : "Receive"}
            </button>
          </div>
        ) : undefined
      }
    >
      <Hero label={order.id} right={state === "done" ? (isBn ? "Ne nyinaa aba" : "All came") : state === "closed" ? (isBn ? "Atoto mu" : "Closed") : <span className="num">{when.text}</span>}>
        {formatTaka(orderTotal(order.items))}
      </Hero>
      <Part>
        {isBn ? "Nneɛma" : "Items"} <span className="num">{tNum(order.items.length)}</span>
      </Part>
      {order.items.map((it, i) => (
        <ListRow
          key={i}
          tight
          name={cleanProductName(it.product)}
          sub={`${tNum(it.qty)} × ${formatTaka(it.cost)}`}
          value={formatTaka(Math.round(it.qty * it.cost * 100) / 100)}
          valueSub={came[i] > 0 ? (isBn ? `${tNum(came[i])} aba` : `${tNum(came[i])} came`) : undefined}
        />
      ))}
      <div className="pt-2">
        {waits && state === "part" ? (
          <button
            onClick={() => {
              closeOrder(order.id);
              onClose();
            }}
            className="block h-11 pr-6 text-sm font-medium text-em-700 cursor-pointer"
          >
            {isBn ? "To ahyɛdeɛ no mu" : "Close order"}
          </button>
        ) : null}
        <EditDelete
          isBn={isBn}
          what="order"
          whatBn="ahyɛdeɛ"
          onEdit={waits ? onEdit : undefined}
          onDelete={() => {
            deleteOrder(order.id);
            onClose();
          }}
        />
      </div>
    </PlainSheet>
  );
}

interface OrderSheetProps {
  order: Purchase;
  isBn: boolean;
  onClose: () => void;
  onPay: (amount: number, accountId: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  canPay: boolean;
  productImage: (name: string) => string | undefined;
  formatTaka: (n: number) => string;
  tNum: (n: number | string) => string;
}

/** One order: what was bought, what's paid, and pay the rest. */
function OrderSheet({ order, isBn, onClose, onPay, onEdit, onDelete, canPay, productImage, formatTaka, tNum }: OrderSheetProps) {
  const m = STATUS_META[order.status] || STATUS_META.paid;
  const [amount, setAmount] = useState(rawAmount(order.due));
  const from = useAccountPick(isBn ? "Tua fi" : "From");
  const pay = Math.min(order.due, Number(amount) || 0);
  const toPay = order.due > 0 && canPay;

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={shortName(order.supplier)}
      footer={
        toPay ? (
          <button onClick={() => onPay(pay, from.accountId)} disabled={pay <= 0} className={mainButton}>
            {isBn ? "Tua" : "Pay"} · {formatTaka(pay)}
          </button>
        ) : undefined
      }
      list={from.list}
      onPickClose={from.close}
    >
      <Hero label={isBn ? "Ne nyinaa" : "Order total"} right={isBn ? m.labelBn : m.label}>
        {formatTaka(order.total)}
      </Hero>
      <Stack parts={[{ value: order.paid }, { value: order.due, tone: "light" }]} height={8} />
      <Ends left={`${isBn ? "Wɔatua" : "Paid"} ${formatTaka(order.paid)}`} right={`${isBn ? "Aka" : "Due"} ${formatTaka(order.due)}`} />

      <div className="pt-2" />
      <Part>
        {isBn ? "Nneɛma" : "Items"} <span className="num">{tNum(order.itemCount)}</span>
      </Part>
      {order.items.map((it, i) => (
        <ListRow
          key={i}
          tight
          pic={<Thumb src={productImage(it.product)} />}
          name={cleanProductName(it.product)}
          sub={`${tNum(it.qty)} × ${formatTaka(it.cost)}${it.batchNo || it.expiry ? ` · ${batchText(it)}` : ""}`}
          value={formatTaka(it.qty * it.cost)}
        />
      ))}

      {toPay ? (
        <>
          <Part>{isBn ? "Tua deɛ aka" : "Pay the balance"}</Part>
          <Field label={isBn ? "Sika dodoɔ" : "Amount"} money value={amount} onChange={setAmount} />
          {from.accountLine()}
        </>
      ) : null}

      <div className="pt-2">
        <EditDelete isBn={isBn} what="purchase" whatBn="ntɔdeɛ" onEdit={onEdit} onDelete={onDelete} />
      </div>
    </PlainSheet>
  );
}
