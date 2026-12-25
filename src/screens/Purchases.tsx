import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Search, ChevronRight, Check, X } from "lucide-react";
import { useApp, PriceChange, Purchase, PurchaseItem, cleanProductName } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { priceForMargin, productMarginHistory, recordTime } from "../utils/erpCalculations";
import BatchFields, { NO_BATCH, batchFits, batchOf, batchText, type BatchText } from "../components/BatchFields";
import BottomSheet from "../components/BottomSheet";
import { dayStart, shortDay } from "../components/DateRangeCalendar";
import EditDelete from "../components/EditDelete";
import ItemSheet from "../components/ItemSheet";
import PlainPage, { Seg, plain } from "../components/PlainPage";
import PlainSheet, { AmountInput, Field, Pair, PairField, Row, Stepper, Tap, TitleChoice, Words, canType, mainButton, rawAmount } from "../components/SheetKit";
import ProductThumb from "../components/ProductThumb";
import { initialsOf, shortName, tradingName } from "../utils/avatar";
import { purchaseMoney } from "../utils/purchaseFix";
import { itemKey, usualItems, usualSuppliers, withItems } from "../utils/purchaseHistory";
import { typedExpiry } from "../utils/stock";

interface PurchasesProps {
  lang: "en" | "bn";
  setScreen?: (screen: string) => void;
  onBack?: () => void;
}

const STATUS_META: Record<string, { label: string; labelBn: string; text: string; dot: string; pill: string }> = {
  paid: { label: "Paid", labelBn: "Wɔatua", text: "text-em-700", dot: "bg-em-600", pill: "bg-em-50 text-em-800" },
  partial: { label: "Part paid", labelBn: "Wɔatua fa", text: "text-ink", dot: "bg-em-300", pill: "bg-em-50 text-ink" },
  credit: { label: "Unpaid", labelBn: "Wɔntuaeɛ", text: "text-ink", dot: "bg-ink", pill: "bg-nv-100 text-ink" },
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

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";

export default function Purchases({ lang, setScreen }: PurchasesProps) {
  const { purchases, suppliers, products, sales, accounts, updateProduct, recordSupplierPayment, deletePurchase, askIfShort, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  const goods = useMemo(() => products.filter(p => p.type !== "service"), [products]);

  /** The new purchase being written, with the items it starts from; null while its sheet is closed. */
  const [draft, setDraft] = useState<{ supplier: string; lines: Line[] } | null>(null);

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
  const priceChanges = newCosts.filter(c => products.find(p => p.id === c.productId)?.buyPrice === c.newCost);

  const productByName = (name: string) => goods.find(p => p.name === name);

  /** With a ready list, it is made out to whoever usually brings most of it. */
  const openNewPurchase = (lines: Line[] = []) => {
    const usual = usualSuppliers(purchases);
    const votes = new Map<string, number>();
    for (const l of lines) {
      const from = usual.get(itemKey(l.product));
      if (from && suppliers.some(x => x.name === from)) votes.set(from, (votes.get(from) || 0) + 1);
    }
    const supplier = [...votes].sort((x, y) => y[1] - x[1])[0]?.[0] || suppliers[0]?.name || "";
    setDraft({ supplier, lines });
  };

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

  const urgent = goods.filter(p => p.status === "low-stock" || p.status === "out-of-stock");
  const autoFill = () =>
    openNewPurchase(
      urgent.map(p => ({
        product: p.name,
        qty: p.packSize && p.packSize > 1 ? Math.max(p.packSize, Math.ceil((p.min * 2 - p.stock) / p.packSize) * p.packSize) : Math.max(15, p.min * 2 - p.stock),
        cost: p.buyPrice,
      }))
    );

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
            <button onClick={() => openNewPurchase()} aria-label={isBn ? "Tɔ Nnoɔma Foforɔ" : "New purchase"} className={iconBtn}>
              <Plus size={20} />
            </button>
          </>,
          barEl
        )}
      {searching ? <div className="lg:hidden">{searchField}</div> : null}
      <div className="hidden lg:flex items-center gap-3">
        <div className="flex-1">{searchField}</div>
        <button onClick={() => openNewPurchase()} className={`${plain.btn} w-auto! px-5`}>
          {isBn ? "Tɔ Nnoɔma Foforɔ" : "New purchase"}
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
      {urgent.length > 0 && (
        <div className={plain.list}>
          <button onClick={autoFill} className={`${plain.row} cursor-pointer`}>
            <span>
              {isBn ? "Stock asa" : "Low stock"} <span className="num">{tNum(urgent.length)}</span>
            </span>
            <span className={`${plain.link} flex items-center gap-0.5 flex-shrink-0`}>
              {isBn ? "Hyehyɛ" : "Auto-fill"} <ChevronRight size={15} />
            </span>
          </button>
        </div>
      )}

      {/* Orders */}
      <div className={plain.section}>
        <span>{narrowed ? (isBn ? "Ntɔdeɛ" : "Orders") : isBn ? "Ntɔdeɛ foforɔ" : "Latest orders"}</span>
        {!showAll && !narrowed && filtered.length > LATEST_ORDERS ? (
          <button onClick={() => setShowAll(true)} className={plain.link}>
            {isBn ? "Hwɛ nyinaa" : "See all"} <span className="num">{tNum(filtered.length)}</span>
          </button>
        ) : (
          <span className="num">{tNum(filtered.length)}</span>
        )}
      </div>
      {orders.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink/55">{isBn ? "Ntɔdeɛ biara nni hɔ" : "No orders here"}</p>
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

      {draft && (
        <NewPurchaseSheet
          isBn={isBn}
          start={draft}
          onClose={() => setDraft(null)}
          onSaved={changes => {
            setDraft(null);
            setPriceChanges(changes);
          }}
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
          accounts={accounts}
          productImage={name => productByName(name)?.image}
          formatTaka={formatTaka}
          tNum={tNum}
        />
      )}

      {/* ---------------- Price check after costs changed ---------------- */}
      <BottomSheet
        open={priceChanges.length > 0}
        onClose={() => setPriceChanges([])}
        title={isBn ? "Tɔ boɔ asesa" : "Buying cost changed"}
        footer={
          <div className="flex gap-2">
            <button
              onClick={() => setPriceChanges([])}
              className="flex-1 h-11 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer"
            >
              {isBn ? "Gyae boɔ no" : "Keep prices"}
            </button>
          </div>
        }
      >
        <div className="divide-y divide-nv-100 -my-1">
          {priceChanges.map(c => {
            const price = suggestedPrice(c);
            const up = c.newCost > c.oldCost;
            return (
              <div key={c.productId} className="py-3 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">{cleanProductName(c.name)}</div>
                  <div className="text-xs text-ink/55 mt-0.5">
                    {isBn ? "Tɔ boɔ" : "Cost"} <span className="num">{formatTaka(c.oldCost)}</span> →{" "}
                    <span className={`num font-bold ${up ? "text-ink" : "text-em-700"}`}>{formatTaka(c.newCost)}</span>
                    <span className="text-ink/40"> · </span>
                    {isBn ? "tɔn" : "selling"} <span className="num">{formatTaka(c.sellPrice)}</span>
                  </div>
                  <div className="text-xs text-ink/45 mt-0.5">
                    {isBn ? "Mfasoɔ a ɛkora" : "Profit kept"} <span className="num">{tNum(Number(profitToKeep(c).toFixed(1)))}%</span>
                  </div>
                </div>
                {price > c.sellPrice + 0.001 ? (
                  <button
                    onClick={() => {
                      updateProduct(c.productId, { sellPrice: price });
                      setPriceChanges(prev => prev.filter(x => x.productId !== c.productId));
                    }}
                    className="h-9 px-3 bg-em-700 hover:bg-em-800 text-white rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer flex-shrink-0"
                  >
                    {isBn ? "Tɔn" : "Sell at"} <span className="num">{formatTaka(price)}</span>
                  </button>
                ) : (
                  <span className="text-xs text-em-700 font-semibold whitespace-nowrap flex-shrink-0">{isBn ? "Boɔ no yɛ" : "Price is fine"}</span>
                )}
              </div>
            );
          })}
        </div>
      </BottomSheet>
    </PlainPage>
  );
}

interface NewPurchaseProps {
  isBn: boolean;
  /** What a new one starts with. */
  start?: { supplier: string; lines: Line[] };
  /** Puts this saved purchase right instead. */
  order?: Purchase;
  onBack?: () => void;
  onClose: () => void;
  onSaved: (changes: PriceChange[]) => void;
}

/** What came today: tap + on the supplier's usual items, then how it was paid. */
function NewPurchaseSheet({ isBn, start = { supplier: "", lines: [] }, order, onBack, onClose, onSaved }: NewPurchaseProps) {
  const { purchases, addPurchase, updatePurchase, askIfShort, suppliers, products, batches, accounts, formatTaka } = useApp();
  const goods = useMemo(() => products.filter(p => p.type !== "service"), [products]);
  const productByName = (name: string) => goods.find(p => p.name === name);

  /** The items this supplier usually brings, none of them counted yet. */
  const usualLines = (name: string): TypedLine[] =>
    usualItems(purchases, name)
      .map(item => goods.find(p => itemKey(p.name) === item))
      .filter(p => p !== undefined)
      .map(p => ({ product: p.name, qty: "0", cost: rawAmount(p.buyPrice) }));

  /** The lines of the saved purchase, as they are typed. */
  const savedLines = (from: Purchase): TypedLine[] =>
    withItems(from, goods).items.map(i => ({
      product: goods.find(p => p.id === i.productId)?.name ?? i.product,
      qty: String(i.qty),
      cost: rawAmount(i.cost),
      batch: i.batchNo || i.expiry ? { no: i.batchNo || "", expiry: typedExpiry(i.expiry) } : undefined,
      saved: i,
    }));

  const [supplier, setSupplier] = useState(order?.supplier ?? start.supplier);
  const [lines, setLines] = useState<TypedLine[]>(() =>
    order
      ? savedLines(order)
      : start.lines.length
        ? start.lines.map(l => ({ product: l.product, qty: String(l.qty), cost: rawAmount(l.cost) }))
        : usualLines(start.supplier)
  );
  const [payMode, setPayMode] = useState<PayMode>(!order || order.due <= 0 ? "full" : order.paid > 0 ? "part" : "credit");
  const [partAmount, setPartAmount] = useState(order && order.due > 0 ? rawAmount(order.paid) : "");
  const [accountId, setAccountId] = useState(order?.paidFrom || accounts[0]?.id || "cash");
  const [day, setDay] = useState(() => dayStart((order && recordTime(order)) || Date.now()));
  const [invoiceNo, setInvoiceNo] = useState(order?.invoiceNo || "");
  const [picking, setPicking] = useState<"supplier" | "item" | "account" | "day" | null>(null);
  /** The line whose batch number and date are being typed. */
  const [dating, setDating] = useState<number | null>(null);
  /** The name of an item that is not on the list yet. */
  const [adding, setAdding] = useState<string | null>(null);

  const total = lines.reduce((sum, l) => sum + (Number(l.qty) || 0) * costOf(l), 0);
  const paidNow = payMode === "full" ? total : payMode === "credit" ? 0 : Math.min(total, Number(partAmount) || 0);
  const canSave = total > 0 && !!supplier && (payMode !== "part" || paidNow > 0) && lines.every(l => batchFits(l.batch || NO_BATCH));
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
    const purchase = {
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
          {isBn ? "Kora" : "Save"}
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
              items: goods.filter(g => !lines.some(l => l.product === g.name)).map(g => ({ id: g.name, label: g.name, value: formatTaka(g.buyPrice) })),
              onPick: name => {
                setLines(prev => [...prev, { product: name, qty: "1", cost: rawAmount(productByName(name)?.buyPrice ?? 0) }]);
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
        picking === "day"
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
        const usualCost = l.saved?.cost ?? item?.buyPrice ?? 0;
        const changed = Math.abs(costOf(l) - usualCost) >= 0.01;
        const dated = batchText(batchOf(l.batch || NO_BATCH));
        // Asked for only on goods that had a date before; on the others a tap on the name opens it
        const asksDate = !dated && Number(l.qty) > 0 && batches.some(b => b.productId === item?.id);
        return (
          <div key={`${l.product}-${idx}`} className="flex items-center gap-3 min-h-[52px] py-1.5 border-b border-nv-100 text-base sm:text-[15px] text-ink">
            <button type="button" onClick={() => setDating(idx)} className="flex-1 min-w-0 leading-5 text-left cursor-pointer">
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
    </PlainSheet>
  );
}

/** One order: what was bought, what's paid, and pay the rest. */
function OrderSheet({
  order,
  isBn,
  onClose,
  onPay,
  onEdit,
  onDelete,
  canPay,
  accounts,
  productImage,
  formatTaka,
  tNum,
}: {
  order: Purchase;
  isBn: boolean;
  onClose: () => void;
  onPay: (amount: number, accountId: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  canPay: boolean;
  accounts: Array<{ id: string; name: string; balance: number }>;
  productImage: (name: string) => string | undefined;
  formatTaka: (n: number) => string;
  tNum: (n: number | string) => string;
}) {
  const m = STATUS_META[order.status] || STATUS_META.paid;
  const [amount, setAmount] = useState(String(order.due));
  const [account, setAccount] = useState(accounts[0]?.id || "cash");
  const pay = Math.min(order.due, Math.max(0, Number(amount) || 0));
  const paidPct = order.total > 0 ? Math.min(100, (order.paid / order.total) * 100) : 0;

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={shortName(order.supplier)}
      footer={
        order.due > 0 && canPay ? (
          <button
            onClick={() => {
              if (pay > 0) onPay(pay, account);
            }}
            disabled={pay <= 0}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
          >
            <Check size={18} /> {isBn ? "Tua" : "Pay"} <span className="num">{formatTaka(pay)}</span>
          </button>
        ) : (
          <button onClick={onClose} className="w-full h-11 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer">
            {isBn ? "To mu" : "Close"}
          </button>
        )
      }
    >
      <div className="space-y-5">
        {/* Paid progress */}
        <div className="rounded-2xl bg-nv-50 border border-nv-200 p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-ink/55">{isBn ? "Ne nyinaa" : "Order total"}</div>
              <div className="num text-2xl font-extrabold text-ink">{formatTaka(order.total)}</div>
            </div>
            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${m.pill}`}>{isBn ? m.labelBn : m.label}</span>
          </div>
          <div className="h-2 rounded-full bg-white border border-nv-200 overflow-hidden">
            <div className="h-full rounded-full bg-em-600" style={{ width: `${paidPct}%` }} />
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-ink/60">
              {isBn ? "Wɔatua" : "Paid"} <span className="num font-semibold text-ink">{formatTaka(order.paid)}</span>
            </span>
            <span className={order.due > 0 ? "text-ink" : "text-ink/60"}>
              {isBn ? "Aka" : "Due"} <span className="num font-semibold">{formatTaka(order.due)}</span>
            </span>
          </div>
        </div>

        {/* Items */}
        <div>
          <div className="text-xs font-semibold text-ink/70 mb-1.5">
            {isBn ? "Nneɛma" : "Items"} {tNum(order.itemCount)}
          </div>
          <div className="divide-y divide-nv-100">
            {order.items.map((it, i) => (
              <div key={i} className="py-2.5 flex items-center gap-3">
                <ProductThumb
                  src={productImage(it.product)}
                  alt={it.product}
                  className="w-10 h-10 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                  sizeClass="text-xl"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">{cleanProductName(it.product)}</div>
                  <div className="num text-xs text-ink/55">
                    {tNum(it.qty)} × {formatTaka(it.cost)}
                    {it.batchNo || it.expiry ? ` · ${batchText(it)}` : ""}
                  </div>
                </div>
                <span className="num text-sm font-bold text-ink">{formatTaka(it.qty * it.cost)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Pay the rest */}
        {order.due > 0 && canPay && (
          <div className="space-y-3">
            <div className="text-xs font-semibold text-ink/70">{isBn ? "Tua deɛ aka" : "Pay the balance"}</div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="relative min-w-0">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink/45">₵</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  className={`${field} num pl-7 font-bold`}
                />
              </div>
              <select value={account} onChange={e => setAccount(e.target.value)} className={`${field} min-w-0 cursor-pointer`}>
                {accounts.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <EditDelete isBn={isBn} what="purchase" whatBn="ntɔdeɛ" onEdit={onEdit} onDelete={onDelete} />
      </div>
    </BottomSheet>
  );
}
