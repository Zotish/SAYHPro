import { useEffect, useMemo, useState } from "react";
import { Plus, Minus, Search, Trash2, ChevronRight, Check } from "lucide-react";
import { useApp, PriceChange, Purchase, cleanProductName } from "../context/AppContext";
import { priceForMargin, productMarginHistory, todayInputValue, parseDateInput } from "../utils/erpCalculations";
import BottomSheet from "../components/BottomSheet";
import ProductThumb from "../components/ProductThumb";
import { initialsOf, shortName } from "../utils/avatar";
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

const toneFor = (_name: string) => "bg-white border border-nv-200 text-ink/70";

type PayMode = "full" | "part" | "credit";
interface Line {
  product: string;
  qty: number;
  cost: number;
}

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

  // ---- Lists ----
  const [search, setSearch] = useState("");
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
  const unpaidOrders = purchases.filter(p => p.due > 0);
  const totalPurchasesAmount = purchases.reduce((s, p) => s + p.total, 0);
  const totalDueToSuppliers = purchases.reduce((s, p) => s + p.due, 0);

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

  return (
    <div className="p-3 sm:p-6 space-y-4 sm:space-y-5 pb-6 lg:pb-8">
      {/* Primary action */}
      <div className="flex sm:justify-end">
        <button
          onClick={() => openNewPurchase()}
          className="w-full sm:w-auto h-12 sm:h-10 px-5 flex items-center justify-center gap-2 bg-em-700 hover:bg-em-800 active:bg-em-900 text-white rounded-xl text-sm font-bold shadow-xs cursor-pointer transition-colors whitespace-nowrap"
        >
          <Plus size={18} /> {isBn ? "Ntɔdeɛ Foforɔ" : "New Purchase"}
        </button>
      </div>

      {/* Summary — what you bought and what you still owe */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
        <div className="grid grid-cols-2 divide-x divide-nv-100">
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Woatɔ" : "Bought"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(totalPurchasesAmount)}</div>
            <div className="flex items-center gap-3 text-xs text-ink/55 mt-1.5">
              <span className="whitespace-nowrap">
                {isBn ? "Ntɔdeɛ" : "Orders"} <span className="num font-semibold text-ink">{tNum(purchases.length)}</span>
              </span>
              <span className="whitespace-nowrap truncate">
                {isBn ? "Agorɔfoɔ" : "Suppliers"} <span className="num font-semibold text-ink">{tNum(suppliers.length)}</span>
              </span>
            </div>
          </div>
          <button
            onClick={() => setStatusFilter(statusFilter === "unpaid" ? "all" : "unpaid")}
            className="p-4 sm:p-5 min-w-0 text-left flex flex-col justify-start hover:bg-nv-50 cursor-pointer"
          >
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Wo ka" : "You owe"}</div>
            <div className={`num text-lg sm:text-xl font-medium tracking-tight mt-1 truncate ${totalDueToSuppliers > 0 ? "text-ink" : "text-em-700"}`}>
              {formatTaka(totalDueToSuppliers)}
            </div>
            <div className="text-xs text-ink/55 mt-1.5 whitespace-nowrap">
              {isBn ? "Wɔntuaeɛ" : "Unpaid"} <span className="num font-semibold text-ink">{tNum(unpaidOrders.length)}</span>
            </div>
          </button>
        </div>
      </div>

      {/* Restock prompt — only when something needs buying */}
      {urgent.length > 0 && (
        <div className="flex items-center gap-3 rounded-2xl bg-em-50 border border-em-200 px-4 py-3">
          <div className="flex-1 min-w-0">
            <div className="text-[13px] font-semibold text-em-900">
              {isBn ? "Stock asa:" : "Low stock:"} <span className="num">{tNum(urgent.length)}</span>
            </div>
          </div>
          <button
            onClick={autoFill}
            className="h-10 px-4 bg-white hover:bg-em-100 active:bg-em-200 text-em-800 border border-em-300 rounded-xl text-sm font-bold cursor-pointer flex-shrink-0 whitespace-nowrap"
          >
            {isBn ? "Hyehyɛ" : "Auto-fill"}
          </button>
        </div>
      )}

      {/* Orders */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
        <div className="p-3 sm:p-4 space-y-3 border-b border-nv-100">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Ntɔdeɛ" : "Orders"}</h3>
            <div className="inline-flex items-center p-0.5 bg-nv-100 border border-nv-200 rounded-lg">
              {([
                { id: "all", label: "All", labelBn: "Nyinaa" },
                { id: "unpaid", label: "Unpaid", labelBn: "Aka" },
                { id: "paid", label: "Paid", labelBn: "Wɔatua" },
              ] as const).map(f => (
                <button
                  key={f.id}
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-3 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                    statusFilter === f.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink font-medium"
                  }`}
                >
                  {isBn ? f.labelBn : f.label}
                </button>
              ))}
            </div>
          </div>
          <div className="relative">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/45" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              type="text"
              placeholder={isBn ? "Hwehwɛ agorɔfoɔ anaa order..." : "Search supplier or order no."}
              className="w-full h-10 pl-10 pr-3 text-sm bg-nv-50 border border-nv-200 rounded-xl focus:bg-white focus:border-em-600 focus:outline-hidden"
            />
          </div>
        </div>

        {/* Phone: one tappable row per order */}
        <div className="sm:hidden divide-y divide-nv-100">
          {filtered.map(p => {
            const m = STATUS_META[p.status] || STATUS_META.paid;
            return (
              <button key={p.id} onClick={() => setOpenOrderId(p.id)} className="w-full px-4 py-3.5 flex items-center gap-3 text-left active:bg-nv-50 cursor-pointer">
                <div className={`w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0 ${toneFor(p.supplier)}`}>
                  {initialsOf(p.supplier)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm text-ink truncate">{shortName(p.supplier)}</div>
                  <div className="text-xs text-ink/50 truncate mt-0.5">
                    {p.date} · {isBn ? "Nneɛma" : "Items"} {tNum(p.itemCount)}
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="num text-sm font-bold text-ink">{formatTaka(p.total)}</div>
                  <div className={`num text-xs font-semibold mt-0.5 ${m.text}`}>
                    {p.status === "partial" ? `${formatTaka(p.due)} ${isBn ? "aka" : "due"}` : isBn ? m.labelBn : m.label}
                  </div>
                </div>
              </button>
            );
          })}
          {filtered.length === 0 && <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Ntɔdeɛ biara nni hɔ." : "No orders here."}</div>}
        </div>

        {/* Wider screens: table, rows open the same detail */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-nv-200 text-xs text-ink/55">
                <th className="px-4 py-3 font-semibold">{isBn ? "Agorɔfoɔ" : "Supplier"}</th>
                <th className="px-4 py-3 font-semibold">{isBn ? "Da" : "Date"}</th>
                <th className="px-4 py-3 font-semibold text-right">{isBn ? "Ne Nyinaa" : "Total"}</th>
                <th className="px-4 py-3 font-semibold text-right">{isBn ? "Aka" : "Due"}</th>
                <th className="px-4 py-3 font-semibold">{isBn ? "Gyinabea" : "Status"}</th>
                <th className="px-2 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-nv-100">
              {filtered.map(p => {
                const m = STATUS_META[p.status] || STATUS_META.paid;
                return (
                  <tr key={p.id} onClick={() => setOpenOrderId(p.id)} className="hover:bg-nv-50 cursor-pointer">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${toneFor(p.supplier)}`}>
                          {initialsOf(p.supplier)}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-ink truncate">{shortName(p.supplier)}</div>
                          <div className="text-xs text-ink/45">{p.id}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-ink/70 whitespace-nowrap">{p.date}</td>
                    <td className="px-4 py-3 num font-bold text-ink text-right whitespace-nowrap">{formatTaka(p.total)}</td>
                    <td className={`px-4 py-3 num font-semibold text-right whitespace-nowrap ${p.due > 0 ? "text-ink" : "text-ink/40"}`}>
                      {p.due > 0 ? formatTaka(p.due) : "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${m.text}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${m.dot}`} />
                        {isBn ? m.labelBn : m.label}
                      </span>
                    </td>
                    <td className="px-2 py-3 text-ink/40">
                      <ChevronRight size={16} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filtered.length === 0 && <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Ntɔdeɛ biara nni hɔ." : "No orders here."}</div>}
        </div>
      </div>

      {/* ---------------- New purchase ---------------- */}
      <BottomSheet
        open={showForm}
        onClose={() => setShowForm(false)}
        size="lg"
        title={isBn ? "Ntɔdeɛ foforɔ" : "New purchase"}
        subtitle={isBn ? "Nneɛma no bɛkɔ akorae mu ankasa" : "Items are added to your stock automatically"}
        footer={
          <div className="flex gap-2">
            <button
              onClick={() => setShowForm(false)}
              className="h-12 px-5 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer"
            >
              {isBn ? "Gyae" : "Cancel"}
            </button>
            <button
              onClick={savePurchase}
              disabled={!canSave}
              className="flex-1 h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              <Check size={18} />
              {isBn ? "Kora" : "Save purchase"} · <span className="num">{formatTaka(subtotal)}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-5">
          {/* Supplier + reference */}
          <div className="space-y-3">
            <div>
              <label className={label}>{isBn ? "Agorɔfoɔ" : "Supplier"}</label>
              <select value={supplierName} onChange={e => setSupplierName(e.target.value)} className={`${field} font-semibold cursor-pointer`}>
                {suppliers.map(s => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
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
          </div>

          {/* Items */}
          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-semibold text-ink/70">{isBn ? "Nneɛma" : "Items"}</span>
              <span className="text-xs text-ink/45">
                {isBn ? "Nneɛma" : "Items"} {tNum(lines.length)}
              </span>
            </div>

            {lines.map((l, idx) => {
              const p = productByName(l.product);
              const costChanged = p && Math.abs(l.cost - p.buyPrice) >= 0.01;
              return (
                <div key={idx} className="rounded-2xl border border-nv-200 p-3 space-y-3">
                  <div className="flex items-center gap-2.5">
                    <ProductThumb
                      src={p?.image}
                      alt={l.product}
                      className="w-10 h-10 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                      sizeClass="text-xl"
                    />
                    <select
                      value={l.product}
                      onChange={e => {
                        const next = productByName(e.target.value);
                        updateLine(idx, { product: e.target.value, cost: next ? next.buyPrice : l.cost });
                      }}
                      className="flex-1 min-w-0 h-10 px-2 bg-transparent text-sm font-semibold text-ink rounded-lg hover:bg-nv-50 focus:outline-hidden cursor-pointer truncate"
                    >
                      {goods.map(g => (
                        <option key={g.id} value={g.name}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                    {lines.length > 1 && (
                      <button
                        onClick={() => setLines(prev => prev.filter((_, i) => i !== idx))}
                        aria-label={isBn ? "Yi fi mu" : "Remove item"}
                        className="w-9 h-9 rounded-lg text-ink/40 hover:text-ink hover:bg-nv-100 flex items-center justify-center flex-shrink-0 cursor-pointer"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-[1fr_1fr] gap-2.5 items-end">
                    <div className="min-w-0">
                      <span className="block text-[11px] font-medium text-ink/55 mb-1">
                        {isBn ? "Dodoɔ" : "Quantity"}
                        {p?.packSize && p.packSize > 1 && l.qty >= p.packSize ? (
                          <span className="text-ink/40">
                            {" "}
                            · {tNum(Math.round((l.qty / p.packSize) * 10) / 10)}{" "}
                            {p.packLabel ? (l.qty / p.packSize > 1 && !/[sx]$/i.test(p.packLabel) ? `${p.packLabel}s` : p.packLabel) : "packs"}
                          </span>
                        ) : null}
                      </span>
                      <div className="flex items-center h-10 bg-nv-50 border border-nv-200 rounded-xl overflow-hidden">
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
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[11px] font-medium text-ink/55 mb-1">{isBn ? "Boɔ baako" : "Cost each"}</span>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink/45">₵</span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={l.cost}
                          onChange={e => updateLine(idx, { cost: Math.max(0, Number(e.target.value) || 0) })}
                          className="num w-full h-10 pl-7 pr-3 bg-nv-50 border border-nv-200 rounded-xl font-bold text-ink focus:bg-white focus:border-em-600 focus:outline-hidden"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className={costChanged ? "text-ink font-medium" : "text-ink/45"}>
                      {costChanged && p
                        ? `${isBn ? "Kane" : "Was"} ${formatTaka(p.buyPrice)} ${isBn ? "baako" : "each"}`
                        : p
                        ? `${isBn ? "Wɔ akorae" : "In stock"} ${tNum(Math.round(p.stock * 10) / 10)}`
                        : ""}
                    </span>
                    <span className="num font-bold text-ink">{formatTaka(l.qty * l.cost)}</span>
                  </div>
                </div>
              );
            })}

            <button
              onClick={() => setLines(prev => [...prev, newLine()])}
              className="w-full h-11 rounded-2xl border-2 border-dashed border-nv-200 hover:border-em-400 hover:bg-em-50/40 text-sm font-semibold text-ink/70 hover:text-em-800 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus size={16} /> {isBn ? "Fa adeɛ foforɔ ka ho" : "Add another item"}
            </button>
          </div>

          {/* Payment */}
          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-semibold text-ink/70">{isBn ? "Akatua" : "Payment"}</span>
              <span className="text-xs text-ink/55">
                {isBn ? "Ne nyinaa" : "Total"} <span className="num text-base font-extrabold text-ink ml-1">{formatTaka(subtotal)}</span>
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 bg-nv-100 rounded-xl">
              {([
                { id: "full", label: "Paid in full", labelBn: "Wɔatua nyinaa" },
                { id: "part", label: "Part paid", labelBn: "Wɔatua fa" },
                { id: "credit", label: "On credit", labelBn: "Bosea" },
              ] as const).map(o => (
                <button
                  key={o.id}
                  onClick={() => setPayMode(o.id)}
                  className={`h-9 rounded-lg text-xs whitespace-nowrap cursor-pointer ${
                    payMode === o.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink/70 font-medium"
                  }`}
                >
                  {isBn ? o.labelBn : o.label}
                </button>
              ))}
            </div>

            {payMode === "part" && (
              <div>
                <label className={label}>{isBn ? "Sika a wotua seesei" : "Amount paid now"}</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink/45">₵</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={partAmount}
                    onChange={e => setPartAmount(e.target.value)}
                    placeholder="0"
                    className={`${field} num pl-7 font-bold`}
                  />
                </div>
              </div>
            )}

            {payMode !== "credit" && (
              <div>
                <label className={label}>{isBn ? "Tua fi" : "Pay from"}</label>
                <select value={accountId} onChange={e => setAccountId(e.target.value)} className={`${field} cursor-pointer`}>
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.name} · {formatTaka(a.balance)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {subtotal > 0 && payMode !== "full" && (
              <div className="flex items-center justify-between rounded-xl bg-em-50 border border-em-100 px-3.5 py-2.5 text-sm">
                <span className="text-ink">{isBn ? "Wobɛka agorɔfoɔ no" : "You'll owe the supplier"}</span>
                <span className="num font-bold text-ink">{formatTaka(subtotal - paidNow)}</span>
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
        subtitle={isBn ? "Sesa tɔn boɔ na wo mfasoɔ ankɔ fam" : "Raise prices so you keep your profit"}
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
    </div>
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
      subtitle={`${order.id} · ${order.date}${order.invoiceNo ? ` · ${order.invoiceNo}` : ""}`}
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
