import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useApp, Product } from "../context/AppContext";
import { useBack } from "../context/Trail";
import { useBuyAdvice } from "../context/useBuyAdvice";
import { lastCost } from "../utils/averageCost";
import PlainSheet, { Field, Line, MainButton, Part, Row, SearchLine, Stepper, Tap, Words, mainButton, rawAmount } from "./SheetKit";
import BatchFields, { NO_BATCH, batchNeed, batchOf } from "./BatchFields";
import { ListRow, Thumb } from "./PlainPage";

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
  const { products, purchases, suppliers, accounts, adjustStock, addPurchase, askIfShort, tNum, formatTaka } = useApp();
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
  const [pickingSupplier, setPickingSupplier] = useState(false);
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
  const { all } = useBuyAdvice();
  const advice = useMemo(() => new Map(all.map(a => [a.productId, a])), [all]);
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
    // It will cost what it cost the last time
    setCost(rawAmount(lastCost(p, p.buyPrice, purchases)));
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
    setPickingSupplier(false);
  }, [isOpen]);

  const back = () => {
    if (editingMoney) {
      setEditingMoney(false);
      setMoneyNeed(null);
    } else {
      setProductId(null);
    }
  };

  // From the item back to the list; the sheet itself knows its first and its last step
  useBack(isOpen && product && !editingMoney ? 1 : 0, back);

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
      <ListRow
        key={p.id}
        tight
        leads
        pic={<Thumb src={p.image} size={40} />}
        name={isBn ? p.nameBn : p.name}
        sub={
          p.stock <= 0
            ? isBn ? "Asa" : "Out of stock"
            : `${fmt(p.stock)} ${isBn ? "aka" : "left"}${
                isLow(p) && days !== null && days !== undefined
                  ? ` · ${days === 0 ? (isBn ? "ɛbɛsa ɛnnɛ" : "runs out today") : lastsText(days)}`
                  : ` · ${p.category}`
              }`
        }
        onClick={() => choose(p)}
      />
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

  const footer = !product ? null : editingMoney ? (
    <button type="button" onClick={back} className={mainButton}>
      {isBn ? "Ɛyɛ" : "Done"}
    </button>
  ) : (
    <MainButton isBn={isBn} onClick={confirm} need={amount <= 0 ? { go: () => setCustomQty(true) } : batchNeed(batch, isBn)}>
      {amount > 0 ? (isBn ? `Fa ${countText(amount)} ka ho` : `Add ${countText(amount)}`) : isBn ? "Ka dodoɔ" : "Enter a quantity"}
    </MainButton>
  );

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={title}
      page={!product ? "items" : editingMoney ? "money" : "item"}
      onBack={editingMoney ? back : undefined}
      depth={editingMoney ? 3 : 1}
      footer={footer}
      list={
        pickingSupplier
          ? {
              title: isBn ? "Agorɔfoɔ" : "Supplier",
              value: supplier,
              items: suppliers.map(s => ({ id: s.name, label: s.name })),
              onPick: name => {
                setSupplier(name);
                setMoneyNeed(null);
                setPickingSupplier(false);
              },
              onNew: name => {
                setSupplier(name);
                setMoneyNeed(null);
                setPickingSupplier(false);
              },
            }
          : null
      }
      onPickClose={() => setPickingSupplier(false)}
    >
      {!product ? (
        /* ---------- Which item came: search, then the list ---------- */
        <>
          <SearchLine isBn={isBn} value={query} onChange={setQuery} placeholder={isBn ? "Hwehwɛ din, SKU anaa barcode" : "Search name, SKU or barcode"} />
          {matching.length === 0 ? (
            <div className="py-12 text-center text-sm text-ink/55">
              {isBn ? "Biribiara nni hɔ" : "No items found"}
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
                  <Part>{isBn ? "Ɛreyɛ asa" : "Running low"}</Part>
                  {low.map(itemRow)}
                </>
              )}
              {rest.length > 0 && (
                <>
                  <Part>{isBn ? "Nneɛma nyinaa" : "All items"}</Part>
                  {rest.map(itemRow)}
                </>
              )}
            </>
          )}
        </>
      ) : editingMoney ? (
        /* ---------- Payment: what each one cost, who it came from, where the money came from ---------- */
        <>
          {moneyNeed && (
            <p className="pb-1 text-sm text-ink" role="alert">
              {moneyNeed === "cost" ? (isBn ? "Ka deɛ baako biara boɔ." : "Add what each one cost.") : isBn ? "Ka baabi a efiri bae." : "Add who it came from."}
            </p>
          )}
          <Field
            label={isBn ? "Baako biara boɔ" : "Cost each"}
            money
            value={cost}
            onChange={raw => {
              setCost(raw);
              setMoneyNeed(null);
            }}
          />
          <Row label={countText(amount)}>{formatTaka(total)}</Row>
          <Row label={isBn ? "Agorɔfoɔ" : "Supplier"} onClick={() => setPickingSupplier(true)}>
            {supplier.trim() || <span className="text-ink/35">{isBn ? "Paw anaa kyerɛw din" : "Pick or type a name"}</span>}
          </Row>
          <Part>{isBn ? "Wotuaa firii" : "Paid from"}</Part>
          {accounts.map(a => (
            <Tap key={a.id} label={accountName(a)} value={<span className="text-sm text-ink/55">{formatTaka(a.balance)}</span>} on={payFrom === a.id} onClick={() => setPayFrom(a.id)} />
          ))}
          <Tap
            label={isBn ? "Bosea" : "On credit"}
            value={<span className="text-sm text-ink/55">{isBn ? "tua akyire" : "pay later"}</span>}
            on={payFrom === CREDIT}
            end
            onClick={() => setPayFrom(CREDIT)}
          />
        </>
      ) : (
        /* ---------- How many came: the stock level first ---------- */
        <div className="space-y-3.5">
              {/* The item */}
              <div className="flex items-center gap-3">
                <Thumb src={product.image} size={40} />
                <div className="flex-1 min-w-0 text-[15px] text-ink truncate">{isBn ? product.nameBn : product.name}</div>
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
              <div>
                <Words
                  fit
                  items={[...quick.map(v => ({ id: String(v), label: countText(v) })), { id: "other", label: isBn ? "Foforɔ" : "Other" }]}
                  value={customQty ? "other" : quick.includes(amount) ? String(amount) : null}
                  onChange={id => {
                    if (id !== "other") setQty(id);
                    setCustomQty(id === "other");
                  }}
                />
                {customQty && (
                  <Line label={isBn ? "Dodoɔ a aba" : "How many came"}>
                    <Stepper value={qty || "0"} onChange={setQty} name={isBn ? "Dodoɔ a aba" : "How many came"} autoFocus />
                  </Line>
                )}
              </div>

              {/* A delivery's money in one line, filled in from last time; tap to change it */}
              {isDelivery && (
                <button
                  type="button"
                  onClick={() => {
                    setMoneyNeed(null);
                    setEditingMoney(true);
                  }}
                  className="w-full flex items-center gap-3 pb-3 border-b border-nv-100 text-left cursor-pointer"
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

              <div>
                <BatchFields key={product.id} value={batch} onChange={setBatch} isBn={isBn} />
                {/* Why the stock goes up */}
                <Words fit items={REASONS.map(r => ({ id: r.id, label: isBn ? r.labelBn : r.label }))} value={reason} onChange={setReason} />
              </div>
        </div>
      )}
    </PlainSheet>
  );
}
