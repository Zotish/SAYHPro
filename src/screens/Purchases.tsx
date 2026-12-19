import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Minus, Search, Trash2, ChevronRight, ChevronDown, Check, X } from "lucide-react";
import { useApp, PriceChange, Purchase, cleanProductName } from "../context/AppContext";
import { priceForMargin, productMarginHistory, todayInputValue, parseDateInput } from "../utils/erpCalculations";
import BottomSheet from "../components/BottomSheet";
import PlainPage, { Seg, plain } from "../components/PlainPage";
import ProductThumb from "../components/ProductThumb";
import { initialsOf, shortName, tradingName } from "../utils/avatar";
import { PREFILL_PURCHASE_KEY } from "./BuyAdvisory";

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

/** Orders listed before the rest fold behind "See all". */
const LATEST_ORDERS = 3;

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";

export default function Purchases({ lang, setScreen }: PurchasesProps) {
  const { purchases, addPurchase, suppliers, products, sales, accounts, updateProduct, recordSupplierPayment, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  const goods = useMemo(() => products.filter(p => p.type !== "service"), [products]);

  // ---- New purchase ----
  const [showForm, setShowForm] = useState(false);
  const [supplierName, setSupplierName] = useState(suppliers[0]?.name || "");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(todayInputValue());
  const [accountId, setAccountId] = useState(accounts[0]?.id || "cash");
  const [payMode, setPayMode] = useState<PayMode>("full");
  const [partAmount, setPartAmount] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  /** The line whose editor is open; the rest stay as one quiet row each. */
  const [openLine, setOpenLine] = useState<number | null>(0);
  /** The invoice number and date are hidden until the owner asks for them. */
  const [showRef, setShowRef] = useState(false);

  // ---- Lists ----
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [showAll, setShowAll] = useState(false);
  // The phone app bar's slot for this page's own icons
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  useEffect(() => setBarEl(document.getElementById("mobile-bar-actions")), []);
  const [statusFilter, setStatusFilter] = useState<"all" | "unpaid" | "paid">("all");
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);
  // Products whose buying cost changed with the last purchase → offer new selling prices
  const [priceChanges, setPriceChanges] = useState<PriceChange[]>([]);

  const productByName = (name: string) => goods.find(p => p.name === name);
  const newLine = (): Line => ({ product: goods[0]?.name || "", qty: 1, cost: goods[0]?.buyPrice || 0 });

  const openNewPurchase = (prefill?: Line[]) => {
    setLines(prefill && prefill.length ? prefill : [newLine()]);
    setSupplierName(suppliers[0]?.name || "");
    setInvoiceNo("");
    setPurchaseDate(todayInputValue());
    setPayMode("full");
    setPartAmount("");
    setOpenLine(prefill && prefill.length ? null : 0);
    setShowRef(false);
    setShowForm(true);
  };

  // Arriving from "What to Buy" with a ready list → open it as a new purchase
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(PREFILL_PURCHASE_KEY);
      if (!raw) return;
      sessionStorage.removeItem(PREFILL_PURCHASE_KEY);
      const prefill = (JSON.parse(raw) as Line[]).filter(l => goods.some(g => g.name === l.product));
      if (prefill.length) openNewPurchase(prefill);
    } catch {
      /* ignore a bad hand-off */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const subtotal = lines.reduce((sum, l) => sum + l.qty * l.cost, 0);
  const paidNow = payMode === "full" ? subtotal : payMode === "credit" ? 0 : Math.min(subtotal, Math.max(0, Number(partAmount) || 0));
  const canSave = lines.length > 0 && subtotal > 0 && !!supplierName && (payMode !== "part" || paidNow > 0);

  /** What the shelves hold once this is delivered: "30 · 60", one figure a product. */
  const stockAfter = (() => {
    const coming = new Map<string, number>();
    for (const l of lines) coming.set(l.product, (coming.get(l.product) || 0) + l.qty);
    return [...coming]
      .map(([name, qty]) => {
        const p = productByName(name);
        return p ? tNum(Math.round((p.stock + qty) * 10) / 10) : null;
      })
      .filter(Boolean)
      .join(" · ");
  })();

  const updateLine = (idx: number, patch: Partial<Line>) => setLines(prev => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));

  const savePurchase = () => {
    if (!canSave) return;
    const changes = addPurchase({
      supplier: supplierName,
      invoiceNo: invoiceNo || `SUP-${Date.now().toString().slice(-4)}`,
      date: parseDateInput(purchaseDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      items: lines.map(l => ({ product: l.product, qty: Number(l.qty), cost: Number(l.cost) })),
      paid: paidNow,
      paymentMethod: accountId,
    });
    setShowForm(false);
    setPriceChanges(changes);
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
        autoFocus={searching}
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

      {/* ---------------- New purchase ---------------- */}
      <BottomSheet
        open={showForm}
        onClose={() => setShowForm(false)}
        size="lg"
        title={isBn ? "Ntɔdeɛ foforɔ" : "New purchase"}
        footer={
          <button
            onClick={savePurchase}
            disabled={!canSave}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
          >
            <Check size={18} />
            {isBn ? "Kora" : "Save purchase"} · <span className="num">{formatTaka(subtotal)}</span>
          </button>
        }
      >
        <div className="space-y-4">
          {/* The paper in the owner's hand: who it is from, its date and number */}
          <div className="text-center">
            <div className="relative inline-flex max-w-full items-center justify-center">
              <select
                value={supplierName}
                onChange={e => setSupplierName(e.target.value)}
                className="max-w-full truncate appearance-none bg-transparent pr-5 text-center text-base font-semibold text-ink focus:outline-hidden cursor-pointer"
              >
                {suppliers.map(s => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute right-0 text-ink/40" />
            </div>
            <button
              onClick={() => setShowRef(v => !v)}
              aria-expanded={showRef}
              className="mx-auto mt-0.5 block text-[13px] text-ink/55 hover:text-ink cursor-pointer"
            >
              {parseDateInput(purchaseDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
              {invoiceNo ? ` · ${invoiceNo}` : ` · ${isBn ? "invois nni hɔ" : "no invoice no."}`}
            </button>
            {showRef && (
              <div className="mt-3 grid grid-cols-2 gap-3 text-left">
                <div className="min-w-0">
                  <label className={label}>
                    {isBn ? "Invois nɔma" : "Invoice no."} <span className="font-normal text-ink/40">({isBn ? "sɛ ɛwɔ hɔ" : "optional"})</span>
                  </label>
                  <input value={invoiceNo} onChange={e => setInvoiceNo(e.target.value)} placeholder="INV-9921" className={field} />
                </div>
                <div className="min-w-0">
                  <label className={label}>{isBn ? "Da" : "Date"}</label>
                  <input type="date" value={purchaseDate} onChange={e => setPurchaseDate(e.target.value)} className={field} />
                </div>
              </div>
            )}
          </div>

          {/* The lines, the way they are written on the invoice */}
          <div>
            <div className="flex items-baseline gap-3 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-ink/40">
              <span className="flex-1">{isBn ? "Adeɛ" : "Item"}</span>
              <span className="w-[78px] text-right">{isBn ? "Dodoɔ" : "Qty"}</span>
              <span className="w-[72px] text-right">{isBn ? "Sika" : "Amount"}</span>
            </div>

            {lines.map((l, idx) => {
              const p = productByName(l.product);
              const costChanged = p && Math.abs(l.cost - p.buyPrice) >= 0.01;
              const open = openLine === idx;
              return (
                <div key={idx} className="border-t border-nv-100">
                  <button
                    onClick={() => setOpenLine(open ? null : idx)}
                    aria-expanded={open}
                    className="flex w-full items-baseline gap-3 py-2.5 text-left cursor-pointer"
                  >
                    <span className="flex-1 min-w-0 truncate text-sm text-ink">{l.product}</span>
                    <span className="num w-[78px] flex-shrink-0 text-right text-[13px] text-ink/55">
                      {tNum(l.qty)} × {formatTaka(l.cost)}
                    </span>
                    <span className="num w-[72px] flex-shrink-0 text-right text-sm font-medium text-ink">{formatTaka(l.qty * l.cost)}</span>
                  </button>

                  {open && (
                    <div className="space-y-2 pb-3">
                      <div className="flex items-center gap-2.5">
                        <ProductThumb
                          src={p?.image}
                          alt={l.product}
                          className="w-10 h-10 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                          sizeClass="text-xl"
                        />
                        <div className="flex items-center h-10 w-[124px] flex-shrink-0 bg-nv-50 border border-nv-200 rounded-xl overflow-hidden">
                          <button
                            onClick={() => updateLine(idx, { qty: Math.max(1, l.qty - 1) })}
                            aria-label="Less"
                            className="w-9 h-full flex items-center justify-center text-ink active:bg-nv-200 cursor-pointer flex-shrink-0"
                          >
                            <Minus size={15} />
                          </button>
                          <input
                            type="number"
                            min="1"
                            value={l.qty}
                            onChange={e => updateLine(idx, { qty: Math.max(0, Number(e.target.value) || 0) })}
                            aria-label={isBn ? "Dodoɔ" : "Quantity"}
                            className="num w-full min-w-0 bg-transparent text-center font-bold text-ink outline-none"
                          />
                          <button
                            onClick={() => updateLine(idx, { qty: l.qty + 1 })}
                            aria-label="More"
                            className="w-9 h-full flex items-center justify-center text-ink active:bg-nv-200 cursor-pointer flex-shrink-0"
                          >
                            <Plus size={15} />
                          </button>
                        </div>
                        <div className="relative flex-1 min-w-0">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink/45">₵</span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={l.cost}
                            onChange={e => updateLine(idx, { cost: Math.max(0, Number(e.target.value) || 0) })}
                            aria-label={isBn ? "Boɔ baako" : "Cost each"}
                            className="num w-full h-10 pl-7 pr-3 bg-nv-50 border border-nv-200 rounded-xl font-bold text-ink focus:bg-white focus:border-em-600 focus:outline-hidden"
                          />
                        </div>
                        {lines.length > 1 && (
                          <button
                            onClick={() => {
                              setLines(prev => prev.filter((_, i) => i !== idx));
                              setOpenLine(null);
                            }}
                            aria-label={isBn ? "Yi fi mu" : "Remove item"}
                            className="w-9 h-9 rounded-lg text-ink/40 hover:text-ink hover:bg-nv-100 flex items-center justify-center flex-shrink-0 cursor-pointer"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>

                      <div className="flex items-baseline justify-between gap-3 text-xs">
                        <span className="relative font-medium text-em-700">
                          {isBn ? "Sesa adeɛ no" : "Change item"}
                          <select
                            value={l.product}
                            onChange={e => {
                              const next = productByName(e.target.value);
                              updateLine(idx, { product: e.target.value, cost: next ? next.buyPrice : l.cost });
                            }}
                            aria-label={isBn ? "Sesa adeɛ no" : "Change item"}
                            className="absolute -inset-y-2.5 -inset-x-2 opacity-0 cursor-pointer"
                          >
                            {goods.map(g => (
                              <option key={g.id} value={g.name}>
                                {g.name}
                              </option>
                            ))}
                          </select>
                        </span>
                        {costChanged && p && (
                          <span className="text-ink/55">
                            {isBn ? "Kane" : "Was"} {formatTaka(p.buyPrice)} {isBn ? "baako" : "each"}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            <div className="flex items-center justify-between gap-3 border-t border-nv-100 pt-2.5">
              <button
                onClick={() => {
                  setLines(prev => [...prev, newLine()]);
                  setOpenLine(lines.length);
                }}
                className="flex items-center gap-1 text-sm font-medium text-em-700 hover:text-em-800 cursor-pointer"
              >
                <Plus size={15} /> {isBn ? "Fa adeɛ ka ho" : "Add item"}
              </button>
              {stockAfter && (
                <span className="min-w-0 truncate text-[12.5px] text-ink/45">
                  {isBn ? "Akorae bɛyɛ" : "In stock after"}: <span className="num">{stockAfter}</span>
                </span>
              )}
            </div>
          </div>

          {/* What it comes to, and how it was paid */}
          <div className="space-y-3">
            <div className="flex items-baseline justify-between border-t-2 border-ink pt-2.5">
              <span className="text-sm text-ink">{isBn ? "Ne nyinaa" : "Total"}</span>
              <span className="num text-xl font-semibold text-ink">{formatTaka(subtotal)}</span>
            </div>

            {/* Each way of paying, with what it means in money */}
            <div className="border-t border-nv-100" role="radiogroup" aria-label={isBn ? "Akatua" : "Payment"}>
              {([
                { id: "full", label: "Paid in full", labelBn: "Wɔatua nyinaa" },
                { id: "part", label: "Part paid", labelBn: "Wɔatua fa" },
                { id: "credit", label: "On credit", labelBn: "Bosea" },
              ] as const).map(o => {
                const on = payMode === o.id;
                return (
                  <div
                    key={o.id}
                    role="radio"
                    aria-checked={on}
                    tabIndex={0}
                    onClick={() => setPayMode(o.id)}
                    onKeyDown={e => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setPayMode(o.id);
                      }
                    }}
                    className="flex items-center gap-2.5 py-2.5 border-b border-nv-100 text-sm cursor-pointer"
                  >
                    <span
                      className={`w-[18px] h-[18px] rounded-full flex-shrink-0 ${on ? "border-[5px] border-em-700" : "border-[1.5px] border-nv-300"}`}
                      aria-hidden
                    />
                    <span className="flex-1 min-w-0 truncate text-ink">{isBn ? o.labelBn : o.label}</span>
                    {o.id === "part" && on ? (
                      <div className="relative flex-shrink-0" onClick={e => e.stopPropagation()}>
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] text-ink/45">₵</span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={partAmount}
                          onChange={e => setPartAmount(e.target.value)}
                          placeholder="0"
                          aria-label={isBn ? "Sika a wotua seesei" : "Amount paid now"}
                          className="num h-9 w-[108px] rounded-[10px] border border-em-600 bg-white pl-6 pr-2.5 text-right font-semibold text-ink focus:outline-hidden"
                        />
                      </div>
                    ) : (
                      <span className={`num flex-shrink-0 text-[13px] ${on ? "text-ink font-medium" : "text-ink/55"}`}>
                        {o.id === "full"
                          ? formatTaka(subtotal)
                          : o.id === "credit"
                          ? `${formatTaka(subtotal)} ${isBn ? "aka" : "owed"}`
                          : partAmount
                          ? formatTaka(Math.max(0, Number(partAmount) || 0))
                          : ""}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {payMode !== "credit" && (
              <div className="flex items-center justify-between gap-3 pt-0.5 text-sm">
                <span className="text-ink/55">{isBn ? "Tua fi" : "From"}</span>
                <div className="relative flex min-w-0 items-center">
                  <select
                    value={accountId}
                    onChange={e => setAccountId(e.target.value)}
                    className="max-w-full truncate appearance-none bg-transparent pr-5 text-right font-medium text-ink focus:outline-hidden cursor-pointer"
                  >
                    {accounts.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name} · {formatTaka(a.balance)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="pointer-events-none absolute right-0 text-ink/40" />
                </div>
              </div>
            )}

            {subtotal > 0 && payMode !== "full" && (
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate text-ink/55">
                  {isBn ? "Wobɛka" : "You'll owe"} {tradingName(supplierName)}
                </span>
                <span className="num flex-shrink-0 font-semibold text-ink">{formatTaka(subtotal - paidNow)}</span>
              </div>
            )}
          </div>
        </div>
      </BottomSheet>

      {/* ---------------- Order detail ---------------- */}
      {openOrder && (
        <OrderSheet
          key={`${openOrder.id}-${openOrder.due}`}
          order={openOrder}
          isBn={isBn}
          onClose={() => setOpenOrderId(null)}
          onPay={(amount, account) => {
            const sup = suppliers.find(s => s.name === openOrder.supplier);
            if (sup) recordSupplierPayment(sup.id, amount, account, openOrder.id);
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

/** One order: what was bought, what's paid, and pay the rest. */
function OrderSheet({
  order,
  isBn,
  onClose,
  onPay,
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
      </div>
    </BottomSheet>
  );
}
