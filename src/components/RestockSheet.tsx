import { useEffect, useMemo, useRef, useState } from "react";
import { X, Search, ChevronRight, ArrowLeft, Minus, Plus } from "lucide-react";
import { useApp, Product } from "../context/AppContext";
import { useBack } from "../context/Trail";
import { calculateRestockAdvisory } from "../utils/erpCalculations";
import BatchFields, { NO_BATCH, batchFits, batchOf } from "./BatchFields";
import ProductThumb from "./ProductThumb";

interface RestockSheetProps {
  isOpen: boolean;
  onClose: () => void;
  lang: "en" | "bn";
  /** What was searched for is not on the list: opens the sheet for a new item. */
  onNewItem?: (name: string) => void;
}

type Reason = "purchase" | "return" | "correction";

const REASONS: Array<{ id: Reason; label: string; labelBn: string; note: string }> = [
  { id: "purchase", label: "Delivery", labelBn: "Nneɛma foforɔ", note: "Stock received" },
  { id: "return", label: "Return", labelBn: "Wɔde asan aba", note: "Customer return" },
  { id: "correction", label: "Count fix", labelBn: "Akontaa nsiesie", note: "Stock count correction" },
];

/** A delivery not paid for yet: owed to the supplier. Any other value is the account it was paid from. */
const CREDIT = "credit";

/** "carton" → "cartons", "box" → "boxes", "battery" → "batteries". */
const plural = (word: string) =>
  /(s|x|z|ch|sh)$/.test(word) ? `${word}es` : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`;

/** The word a count of the item is said in: "160g Tin" → "tins", "Bar" → "bars". A size alone ("1kg", "5L") has none. */
const unitWord = (unit: string | undefined, n: number) => {
  const last = (unit || "").trim().split(/\s+/).pop() || "";
  if (!/^[a-z]+$/i.test(last)) return "";
  const word = last.toLowerCase();
  if (word === "pcs" || word === "pc") return "pcs";
  return n === 1 ? word : plural(word);
};

/** Three quick amounts; the restock suggestion takes the place of the nearest one, so it is always one tap. */
const quickAmounts = (base: number[], suggestion: number) => {
  if (!suggestion || base.includes(suggestion)) return base;
  const nearest = base.reduce((a, b) => (Math.abs(b - suggestion) < Math.abs(a - suggestion) ? b : a));
  return base.map(v => (v === nearest ? suggestion : v)).sort((a, b) => a - b);
};

const normalize = (v?: string) => (v || "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Restock: add stock to an item you already sell. Pick the item from the
 * list (what runs out first comes first, or search), then the stock level
 * comes first: one bar for what is there now, what comes in and the minimum.
 *
 * A delivery is saved as a purchase, the same way New purchase saves one:
 * what each cost, who it came from, and the account it was paid from (or
 * owed on credit), all filled in from the item's last purchase. A return or
 * a count fix only moves the stock. No camera here: scanning stays on the
 * Stock page's other sheet.
 */
export default function RestockSheet({ isOpen, onClose, lang, onNewItem }: RestockSheetProps) {
  const { products, sales, purchases, suppliers, accounts, adjustStock, addPurchase, askIfShort, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [productId, setProductId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [qty, setQty] = useState("");
  // "Other": the amount is typed instead of picked
  const [customQty, setCustomQty] = useState(false);
  const [reason, setReason] = useState<Reason>("purchase");
  // A delivery's money: cost each, supplier, and the account it was paid from (or CREDIT)
  const [cost, setCost] = useState("");
  const [supplier, setSupplier] = useState("");
  const [payFrom, setPayFrom] = useState(CREDIT);
  const [editingMoney, setEditingMoney] = useState(false);
  // What Add was missing when it opened the money details
  const [moneyNeed, setMoneyNeed] = useState<"cost" | "supplier" | null>(null);
  const [batch, setBatch] = useState(NO_BATCH);
  // The stock bar is dragged to set how many came; while a drag lasts its scale stays put
  const barRef = useRef<HTMLDivElement>(null);
  const [dragScale, setDragScale] = useState<number | null>(null);
  // The number shown above the line while the bar is touched, and a moment after
  const [showValue, setShowValue] = useState(false);
  const hideValueTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(hideValueTimer.current), []);

  const goods = useMemo(() => products.filter(p => p.type !== "service"), [products]);
  const product = goods.find(p => p.id === productId) || null;

  // The restock advice for every item: how long its stock lasts and how many to buy
  const advice = useMemo(() => new Map(calculateRestockAdvisory({ products: goods, sales }).map(a => [a.productId, a])), [goods, sales]);
  const isLow = (p: Product) => {
    const tier = advice.get(p.id)?.tier;
    return tier === "urgent" || tier === "soon";
  };

  const defaultQty = (p: Product) => (p.packSize && p.packSize > 1 ? p.packSize : Math.max(10, p.min || 10));
  /** How many the restock advice says to buy, for an item that is running low. */
  const suggestionFor = (p: Product) => (isLow(p) ? advice.get(p.id)?.suggestedQty || 0 : 0);
  /** Who supplied the item last time, from the purchases on record. */
  const lastSupplierFor = (p: Product) => {
    const name = normalize(p.name);
    const latest = purchases
      .filter(x => x.items.some(i => normalize(i.product) === name))
      .sort((a, b) => (Date.parse(b.createdAt || b.date) || 0) - (Date.parse(a.createdAt || a.date) || 0))[0];
    return latest?.supplier || "";
  };
  const choose = (p: Product) => {
    const suggestion = suggestionFor(p);
    setProductId(p.id);
    setQty(String(suggestion > 0 ? suggestion : defaultQty(p)));
    setCustomQty(false);
    setBatch(NO_BATCH);
    setCost(p.buyPrice > 0 ? String(p.buyPrice) : "");
    setSupplier(lastSupplierFor(p));
    setPayFrom(accounts.find(a => a.id === "cash")?.id || accounts[0]?.id || CREDIT);
    setEditingMoney(false);
    setMoneyNeed(null);
  };

  // Every time the sheet opens it starts on the item list
  useEffect(() => {
    if (!isOpen) return;
    setProductId(null);
    setQuery("");
    setQty("");
    setCustomQty(false);
    setReason("purchase");
    setEditingMoney(false);
    setMoneyNeed(null);
  }, [isOpen]);

  // Escape closes the sheet
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const back = () => {
    if (editingMoney) {
      setEditingMoney(false);
      setMoneyNeed(null);
    } else {
      setProductId(null);
    }
  };

  useBack(!isOpen ? 0 : editingMoney ? 3 : product ? 2 : 1, product ? back : onClose);

  if (!isOpen) return null;

  const fmt = (n: number) => tNum(Math.round(n * 10) / 10);
  const lastsText = (days: number) => (isBn ? `ɛbɛso nna ${tNum(days)}` : `lasts ${tNum(days)} ${days === 1 ? "day" : "days"}`);

  // ---------- The item list: what runs out first, then A→Z ----------
  const q = normalize(query);
  const matching = goods.filter(p => !q || normalize(p.name).includes(q) || normalize(p.sku).includes(q) || normalize(p.barcode).includes(q));
  const low = matching.filter(isLow).sort((a, b) => (advice.get(a.id)?.daysLeft ?? 9999) - (advice.get(b.id)?.daysLeft ?? 9999) || a.name.localeCompare(b.name));
  const rest = matching.filter(p => !isLow(p)).sort((a, b) => a.name.localeCompare(b.name));
  const itemRow = (p: Product) => {
    const days = advice.get(p.id)?.daysLeft;
    return (
      <button
        key={p.id}
        type="button"
        onClick={() => choose(p)}
        className="w-full min-h-14 py-2 flex items-center gap-3 border-b border-nv-100 text-left cursor-pointer active:bg-nv-50"
      >
        <ProductThumb src={p.image} alt={p.name} className="w-10 h-10 rounded-[10px] object-contain bg-white p-1 border border-nv-200 flex-shrink-0" sizeClass="text-xl" />
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] text-ink truncate">{isBn ? p.nameBn : p.name}</span>
          <span className="num block text-[13px] text-ink/55 truncate mt-0.5">
            {p.stock <= 0
              ? isBn ? "Asa" : "Out of stock"
              : `${fmt(p.stock)} ${isBn ? "aka" : "left"}${
                  isLow(p) && days !== null && days !== undefined
                    ? ` · ${days === 0 ? (isBn ? "ɛbɛsa ɛnnɛ" : "runs out today") : lastsText(days)}`
                    : ` · ${p.category}`
                }`}
          </span>
        </span>
        <ChevronRight size={15} className="text-ink/30 flex-shrink-0" />
      </button>
    );
  };

  // ---------- The item picked: amounts, money and the stock after ----------
  const amount = Math.max(0, Math.floor(Number(qty) || 0));
  const after = product ? product.stock + amount : 0;
  const why = REASONS.find(x => x.id === reason)!;
  const isDelivery = reason === "purchase";
  const costEach = Math.max(0, Number(cost) || 0);
  const total = Math.round(amount * costEach * 100) / 100;
  const payAccount = accounts.find(a => a.id === payFrom) || null;
  const accountName = (a: { id: string; name: string; nameBn: string }) =>
    a.id === "cash" ? (isBn ? "Sika Pɔtee" : "Cash drawer") : isBn ? a.nameBn || a.name : a.name;
  const pack = product?.packSize && product.packSize > 1 ? product.packSize : 0;
  // "carton" / "cartons" (the shop's own word for the pack), "bɔkiso" in Twi when it has none
  const packWord = (n: number) => {
    const word = (product?.packLabel || (isBn ? "bɔkiso" : "pack")).toLowerCase();
    return n === 1 || isBn ? word : plural(word);
  };
  const countText = (n: number) => {
    if (pack && n % pack === 0) return `${tNum(n / pack)} ${packWord(n / pack)}`;
    const word = unitWord(product?.unit, n);
    return word ? `${tNum(n)} ${word}` : tNum(n);
  };
  const suggestion = product ? suggestionFor(product) : 0;
  // Three quick amounts in whole packs (or units), one of them the restock suggestion, then Other
  const quick = product
    ? pack
      ? quickAmounts([1, 2, 5], suggestion > 0 ? Math.round(suggestion / pack) : 0).map(n => n * pack)
      : quickAmounts([10, 20, 50], suggestion)
    : [];

  // The bar is the stock after this: dark for what is there now, light for what comes in.
  // Dragging the line sets how many came, one at a time. It reaches five packs (or 50 units)
  // or twice the restock suggestion, so a slow drag moves one by one; a bigger number typed
  // under Other stretches it.
  const now = product ? Math.max(0, product.stock) : 0;
  const pageStep = pack || 10;
  const reach = pack
    ? Math.max(5, Math.ceil((2 * suggestion) / pack)) * pack
    : Math.max(50, Math.ceil((2 * Math.max(suggestion, product?.min || 0)) / 10) * 10);
  const scale = dragScale ?? Math.max(now + Math.max(reach, amount), 1);
  const maxQty = Math.max(0, scale - now);
  const nowAt = (now / scale) * 100;
  const endAt = (Math.min(scale, now + amount) / scale) * 100;
  const afterWord = product ? unitWord(product.unit, after) : "";

  const setAmount = (n: number) => {
    setQty(String(Math.min(maxQty, Math.max(0, n))));
    setCustomQty(false);
  };
  /** The amount at a point on the bar, one unit at a time. */
  const dragTo = (clientX: number, s: number) => {
    const r = barRef.current?.getBoundingClientRect();
    if (!r || r.width <= 0) return;
    const units = ((clientX - r.left) / r.width) * s - now;
    setQty(String(Math.min(s - now, Math.max(0, Math.round(units)))));
    setCustomQty(false);
  };
  /** Shows the number by the line, then hides it a moment later. */
  const showValueFor = (ms: number) => {
    window.clearTimeout(hideValueTimer.current);
    setShowValue(true);
    hideValueTimer.current = window.setTimeout(() => setShowValue(false), ms);
  };
  const onBarKey = (e: React.KeyboardEvent) => {
    // Arrows move one at a time, Page Up and Page Down a whole pack (or ten)
    const by: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: pageStep, PageDown: -pageStep };
    if (e.key in by) {
      // From the latest amount, so quick key repeats add up
      setQty(prev => {
        const current = Math.max(0, Math.floor(Number(prev) || 0));
        return String(Math.min(maxQty, Math.max(0, current + by[e.key])));
      });
      setCustomQty(false);
    } else if (e.key === "Home") setAmount(0);
    else if (e.key === "End") setAmount(maxQty);
    else return;
    e.preventDefault();
    showValueFor(1500);
  };

  const confirm = () => {
    if (!product || amount <= 0) return;
    const dated = batchOf(batch);
    if (!isDelivery) {
      // A return or a count fix only moves the stock
      adjustStock(product.id, amount, why.note, { no: dated.batchNo, expiry: dated.expiry });
      onClose();
      return;
    }
    // A delivery is a purchase: it needs what each one cost and who it came from
    if (costEach <= 0 || !supplier.trim()) {
      setMoneyNeed(costEach <= 0 ? "cost" : "supplier");
      setEditingMoney(true);
      return;
    }
    askIfShort(payFrom, payFrom === CREDIT ? 0 : total, () => {
      addPurchase({
        supplier: supplier.trim(),
        invoiceNo: `SUP-${Date.now().toString().slice(-4)}`,
        date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
        items: [{ product: product.name, qty: amount, cost: costEach, ...dated }],
        paid: payFrom === CREDIT ? 0 : total,
        paymentMethod: payFrom === CREDIT ? "" : payFrom,
      });
      onClose();
    });
  };

  const title = editingMoney ? (isBn ? "Akatua" : "Payment") : isBn ? "San fa ka ho" : "Restock";

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/50 backdrop-blur-xs" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isBn ? "San fa ka ho" : "Restock"}
        onClick={e => e.stopPropagation()}
        className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[94vh] sm:max-h-[88vh] pb-[env(safe-area-inset-bottom)]"
      >
        {/* Grabber (phone) */}
        <div className="sm:hidden flex justify-center pt-2.5">
          <span className="w-9 h-1 rounded-full bg-nv-200" />
        </div>

        {/* Header */}
        <div className="flex items-center gap-2 px-5 pt-3.5 sm:pt-5 pb-1">
          {editingMoney && (
            <button
              type="button"
              onClick={back}
              aria-label={isBn ? "San kɔ" : "Back"}
              className="w-8 h-8 -ml-1.5 rounded-full flex items-center justify-center text-ink hover:bg-nv-100 cursor-pointer flex-shrink-0"
            >
              <ArrowLeft size={18} />
            </button>
          )}
          <h2 className="flex-1 min-w-0 text-lg font-semibold text-ink truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isBn ? "To mu" : "Close"}
            className="w-8 h-8 rounded-full bg-nv-100 hover:bg-nv-200 flex items-center justify-center text-ink cursor-pointer flex-shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {!product ? (
          /* ---------- Which item came: search, then the list ---------- */
          <>
            <div className="px-5 pt-3 pb-2">
              <div className="relative">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/45" />
                <input
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  aria-label={isBn ? "Hwehwɛ adeɛ" : "Search items"}
                  placeholder={isBn ? "Hwehwɛ din, SKU anaa barcode" : "Search name, SKU or barcode"}
                  className="w-full h-11 pl-10 pr-3 bg-white border border-nv-200 rounded-xl text-[15px] text-ink focus:border-em-600 focus:outline-hidden"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-5 pb-4">
              {matching.length === 0 ? (
                <div className="py-12 text-center text-sm text-ink/55">
                  {isBn ? "Biribiara nni hɔ." : "No items match your search."}
                  {onNewItem && query.trim() ? (
                    <button type="button" onClick={() => onNewItem(query.trim())} className="block mx-auto mt-3 max-w-full truncate text-[15px] font-medium text-em-700 hover:text-em-800 cursor-pointer">
                      + {query.trim()}
                    </button>
                  ) : null}
                </div>
              ) : (
                <>
                  {low.length > 0 && (
                    <>
                      <div className="pt-2 pb-1.5 text-[13px] font-medium text-ink/55">{isBn ? "Ɛreyɛ asa" : "Running low"}</div>
                      <div className="border-t border-nv-100">{low.map(itemRow)}</div>
                    </>
                  )}
                  {rest.length > 0 && (
                    <>
                      <div className="pt-4 pb-1.5 text-[13px] font-medium text-ink/55">{isBn ? "Nneɛma nyinaa" : "All items"}</div>
                      <div className="border-t border-nv-100">{rest.map(itemRow)}</div>
                    </>
                  )}
                </>
              )}
            </div>
          </>
        ) : editingMoney ? (
          /* ---------- Payment: what each one cost, who it came from, where the money came from ---------- */
          <>
            <div className="flex-1 overflow-y-auto px-5 pt-3 pb-4 space-y-5">
              {moneyNeed && (
                <p className="text-sm text-ink" role="alert">
                  {moneyNeed === "cost" ? (isBn ? "Ka deɛ baako biara boɔ." : "Add what each one cost.") : isBn ? "Ka baabi a efiri bae." : "Add who it came from."}
                </p>
              )}
              <div>
                <label htmlFor="restock-cost" className="block text-[13px] text-ink/55 mb-1.5">
                  {isBn ? "Baako biara boɔ" : "Cost each"}
                </label>
                <div className="flex items-center h-11 px-3 border border-nv-200 rounded-xl focus-within:border-em-600">
                  <span className="text-[15px] text-ink/55 mr-1" aria-hidden>
                    ₵
                  </span>
                  <input
                    id="restock-cost"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={cost}
                    onChange={e => {
                      setCost(e.target.value);
                      setMoneyNeed(null);
                    }}
                    className="num flex-1 min-w-0 bg-transparent text-[15px] text-ink outline-none"
                  />
                </div>
                <div className="num text-[13px] text-ink/55 mt-1.5">
                  {countText(amount)} · {formatTaka(total)}
                </div>
              </div>
              <div>
                <label htmlFor="restock-supplier" className="block text-[13px] text-ink/55 mb-1.5">
                  {isBn ? "Agorɔfoɔ" : "Supplier"}
                </label>
                <input
                  id="restock-supplier"
                  list="restock-suppliers"
                  value={supplier}
                  onChange={e => {
                    setSupplier(e.target.value);
                    setMoneyNeed(null);
                  }}
                  placeholder={isBn ? "Paw anaa kyerɛw din" : "Pick or type a name"}
                  className="w-full h-11 px-3 border border-nv-200 rounded-xl text-[15px] text-ink focus:border-em-600 focus:outline-hidden"
                />
                <datalist id="restock-suppliers">
                  {suppliers.map(s => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <div className="text-[13px] text-ink/55 mb-1.5">{isBn ? "Wotuaa firii" : "Paid from"}</div>
                <div className="border-t border-nv-100" role="radiogroup" aria-label={isBn ? "Wotuaa firii" : "Paid from"}>
                  {[
                    ...accounts.map(a => ({ id: a.id, name: accountName(a), note: formatTaka(a.balance) })),
                    { id: CREDIT, name: isBn ? "Bosea" : "On credit", note: isBn ? "tua akyire" : "pay later" },
                  ].map(o => (
                    <button
                      key={o.id}
                      type="button"
                      role="radio"
                      aria-checked={payFrom === o.id}
                      onClick={() => setPayFrom(o.id)}
                      className="w-full min-h-12 py-2.5 flex items-center gap-3 border-b border-nv-100 text-left cursor-pointer"
                    >
                      <span
                        className={`w-[18px] h-[18px] rounded-full border flex items-center justify-center flex-shrink-0 ${payFrom === o.id ? "border-em-700" : "border-nv-300"}`}
                        aria-hidden
                      >
                        {payFrom === o.id && <span className="w-2.5 h-2.5 rounded-full bg-em-700" />}
                      </span>
                      <span className="flex-1 min-w-0 truncate text-[15px] text-ink">{o.name}</span>
                      <span className="num text-[13px] text-ink/55 whitespace-nowrap">{o.note}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 pt-1 pb-5">
              <button
                type="button"
                onClick={back}
                className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 text-white text-[15px] font-medium cursor-pointer"
              >
                {isBn ? "Ɛyɛ" : "Done"}
              </button>
            </div>
          </>
        ) : (
          /* ---------- How many came: the stock level first ---------- */
          <>
            <div className="flex-1 overflow-y-auto px-5 pt-3 pb-1 space-y-3.5">
              {/* The item */}
              <div className="flex items-center gap-3">
                <ProductThumb
                  src={product.image}
                  alt={product.name}
                  className="w-10 h-10 rounded-[10px] object-contain bg-white p-1 border border-nv-200 flex-shrink-0"
                  sizeClass="text-xl"
                />
                <div className="flex-1 min-w-0 text-[15px] font-medium text-ink truncate">{isBn ? product.nameBn : product.name}</div>
                <button type="button" onClick={back} className="text-[13px] font-medium text-em-700 hover:text-em-800 cursor-pointer flex-shrink-0">
                  {isBn ? "Sesa" : "Change"}
                </button>
              </div>

              {/* The stock after this, and the bar you drag to set how many came */}
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="num text-[22px] leading-7 font-medium text-ink truncate">
                    {fmt(after)}
                    {afterWord ? ` ${afterWord}` : ""}
                  </span>
                  <span className="num text-[13px] text-ink/55 whitespace-nowrap">
                    {fmt(now)}
                    {amount > 0 ? ` + ${fmt(amount)}` : ""}
                  </span>
                </div>
                <div
                  ref={barRef}
                  role="slider"
                  tabIndex={0}
                  aria-label={isBn ? "Dodoɔ a aba" : "How many came"}
                  aria-valuemin={0}
                  aria-valuemax={maxQty}
                  aria-valuenow={Math.min(amount, maxQty)}
                  aria-valuetext={countText(amount)}
                  onPointerDown={e => {
                    try {
                      // Keeps the drag going when the finger slides off the bar
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      /* a pointer the browser no longer tracks: the drag still works while over the bar */
                    }
                    window.clearTimeout(hideValueTimer.current);
                    setShowValue(true);
                    setDragScale(scale);
                    dragTo(e.clientX, scale);
                  }}
                  onPointerMove={e => {
                    if (dragScale !== null) dragTo(e.clientX, dragScale);
                  }}
                  onPointerUp={() => {
                    setDragScale(null);
                    showValueFor(1500);
                  }}
                  onPointerCancel={() => {
                    setDragScale(null);
                    showValueFor(1500);
                  }}
                  onKeyDown={onBarKey}
                  className="group relative h-10 mt-5 touch-none select-none cursor-pointer outline-none"
                >
                  <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-3 rounded-full bg-nv-100 overflow-hidden" aria-hidden>
                    <div className="absolute inset-y-0 left-0 bg-em-300" style={{ width: `${endAt}%` }} />
                    <div className="absolute inset-y-0 left-0 bg-em-700" style={{ width: `${nowAt}%` }} />
                  </div>
                  {/* The handle: a line where what comes in ends */}
                  <span
                    className="absolute top-1/2 w-1 h-7 -translate-x-1/2 -translate-y-1/2 rounded-full bg-em-700 group-focus-visible:ring-4 group-focus-visible:ring-em-200"
                    style={{ left: `${endAt}%` }}
                    aria-hidden
                  />
                  {/* How many came, above the line while the bar is touched */}
                  {showValue && (
                    <span
                      className="num absolute -top-4 -translate-x-1/2 px-2 py-0.5 rounded-md bg-ink text-white text-xs leading-4 font-medium whitespace-nowrap pointer-events-none"
                      style={{ left: `clamp(18px, ${endAt}%, calc(100% - 18px))` }}
                      aria-hidden
                    >
                      {fmt(amount)}
                    </span>
                  )}
                </div>
              </div>

              {/* How many came: three quick amounts, or Other to type it */}
              <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={isBn ? "Dodoɔ a aba" : "How many came"}>
                {quick.map(v => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={!customQty && amount === v}
                    onClick={() => {
                      setQty(String(v));
                      setCustomQty(false);
                    }}
                    className={`h-[30px] px-1 rounded-full border text-[13px] truncate cursor-pointer ${
                      !customQty && amount === v ? "border-ink text-ink font-medium" : "border-nv-200 text-ink/70 hover:bg-nv-50"
                    }`}
                  >
                    {countText(v)}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={customQty}
                  onClick={() => setCustomQty(true)}
                  className={`h-[30px] px-1 rounded-full border text-[13px] truncate cursor-pointer ${
                    customQty ? "border-ink text-ink font-medium" : "border-nv-200 text-ink/70 hover:bg-nv-50"
                  }`}
                >
                  {isBn ? "Foforɔ" : "Other"}
                </button>
              </div>
              {customQty && (
                <div className="flex items-center h-12 border border-nv-200 rounded-xl overflow-hidden focus-within:border-em-600">
                  <button
                    type="button"
                    onClick={() => setQty(String(Math.max(0, amount - 1)))}
                    aria-label={isBn ? "Te so" : "Less"}
                    className="w-12 h-full flex items-center justify-center text-ink active:bg-nv-100 cursor-pointer flex-shrink-0"
                  >
                    <Minus size={18} />
                  </button>
                  <input
                    aria-label={isBn ? "Dodoɔ a aba" : "How many came"}
                    type="number"
                    inputMode="numeric"
                    min="1"
                    value={qty}
                    onChange={e => setQty(e.target.value)}
                    placeholder="0"
                    autoFocus
                    style={{ fontSize: 20 }}
                    className="num flex-1 min-w-0 h-full bg-transparent text-center font-medium text-ink outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setQty(String(amount + 1))}
                    aria-label={isBn ? "Ka ho" : "More"}
                    className="w-12 h-full flex items-center justify-center text-ink active:bg-nv-100 cursor-pointer flex-shrink-0"
                  >
                    <Plus size={18} />
                  </button>
                </div>
              )}

              {/* A delivery's money in one line, filled in from last time; tap to change it */}
              {isDelivery && (
                <button
                  type="button"
                  onClick={() => {
                    setMoneyNeed(null);
                    setEditingMoney(true);
                  }}
                  className="w-full flex items-center gap-3 py-3 border-y border-nv-100 text-left cursor-pointer"
                >
                  <span className="flex-1 min-w-0">
                    <span className="num block text-[15px] text-ink truncate">
                      {formatTaka(total)}
                      {supplier.trim() ? (
                        isBn ? ` kɔ ${supplier.trim()}` : ` to ${supplier.trim()}`
                      ) : (
                        <span className="text-em-700"> · {isBn ? "Paw agorɔfoɔ" : "Choose supplier"}</span>
                      )}
                    </span>
                    <span className="num block text-[13px] text-ink/55 truncate mt-0.5">
                      {costEach > 0 ? (isBn ? `${formatTaka(costEach)} biara` : `${formatTaka(costEach)} each`) : isBn ? "Ka boɔ no" : "Add the cost"}
                      {" · "}
                      {payFrom === CREDIT || !payAccount
                        ? isBn ? "Bosea" : "On credit"
                        : accountName(payAccount)}
                    </span>
                  </span>
                  <ChevronRight size={15} className="text-ink/30 flex-shrink-0" />
                </button>
              )}

              <BatchFields key={product.id} value={batch} onChange={setBatch} isBn={isBn} />

              {/* Why the stock goes up */}
              <div className="flex gap-0.5 p-[3px] bg-nv-100 rounded-[10px]" role="radiogroup" aria-label={isBn ? "Adeɛ a enti" : "Reason"}>
                {REASONS.map(r => (
                  <button
                    key={r.id}
                    type="button"
                    role="radio"
                    aria-checked={reason === r.id}
                    onClick={() => setReason(r.id)}
                    className={`flex-1 min-w-0 truncate py-1.5 rounded-lg text-[13px] cursor-pointer ${
                      reason === r.id ? "bg-white text-ink font-medium shadow-xs" : "text-ink/60"
                    }`}
                  >
                    {isBn ? r.labelBn : r.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="px-5 pt-3.5 pb-5">
              <button
                type="button"
                onClick={confirm}
                disabled={amount <= 0 || !batchFits(batch)}
                className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-[15px] font-medium cursor-pointer disabled:cursor-not-allowed"
              >
                {amount > 0 ? (isBn ? `Fa ${countText(amount)} ka ho` : `Add ${countText(amount)}`) : isBn ? "Ka dodoɔ" : "Enter a quantity"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
