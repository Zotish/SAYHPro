import { useState } from "react";
import {
  Search, Plus, Minus, CheckCircle, Receipt, Smartphone, Banknote, CreditCard, ArrowLeft, Gift
} from "lucide-react";
import { useApp, Product, CartItem, cleanProductName, cleanProductNameBn } from "../context/AppContext";
import { toast } from "../components/Toast";
import ProductThumb from "../components/ProductThumb";

interface MobilePOSProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
}

const payMethods = [
  { id: "cash" as const, label: "Cash", labelBn: "Sika Pɔtee", icon: Banknote, color: "#16A34A" },
  { id: "bkash" as const, label: "MTN MoMo", labelBn: "MTN MoMo", icon: Smartphone, color: "#EAB308" },
  { id: "nagad" as const, label: "Telecel Cash", labelBn: "Telecel Cash", icon: Smartphone, color: "#E11D48" },
  { id: "card" as const, label: "Card / GhQR", labelBn: "Card / GhQR", icon: CreditCard, color: "#475569" },
  { id: "due" as const, label: "Credit / Due", labelBn: "Aka (Credit)", icon: Receipt, color: "#DC2626" },
];

type MobileView = "products" | "cart" | "payment" | "success";

export default function MobilePOS({ lang, setScreen }: MobilePOSProps) {
  const { products, customers, completeSale, setCurrentInvoice, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [view, setView] = useState<MobileView>("products");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [payment, setPayment] = useState<"cash" | "bkash" | "nagad" | "card" | "due">("cash");
  const [cashGiven, setCashGiven] = useState("");
  const [discountInput, setDiscountInput] = useState("");
  const [lastSale, setLastSale] = useState<any>(null);

  const filtered = products.filter(p => {
    const cleanName = cleanProductName(p.name).toLowerCase();
    const cleanNameBn = cleanProductNameBn(p.nameBn);
    const searchLower = search.toLowerCase();
    return (
      p.name.toLowerCase().includes(searchLower) ||
      cleanName.includes(searchLower) ||
      p.nameBn.includes(search) ||
      cleanNameBn.includes(search) ||
      p.sku.toLowerCase().includes(searchLower)
    );
  });

  const addToCart = (p: Product) => {
    if (p.type !== "service" && p.stock <= 0) {
      toast({ type: "error", title: isBn ? "Akorae Asa" : "Out of Stock" });
      return;
    }

    setCart(prev => {
      const ex = prev.find(i => i.id === p.id);
      if (ex) {
        if (p.type !== "service" && ex.qty + (ex.freeQty || 0) >= p.stock) return prev;
        return prev.map(i => i.id === p.id ? { ...i, qty: i.qty + 1 } : i);
      }
      return [...prev, { id: p.id, name: cleanProductName(p.name), nameBn: cleanProductNameBn(p.nameBn), price: p.sellPrice, originalPrice: p.sellPrice, buyPrice: p.buyPrice, qty: 1, discount: 0, image: p.image }];
    });
  };

  const updateQty = (id: number, delta: number) => {
    const prod = products.find(p => p.id === id);
    setCart(prev =>
      prev
        .map(i => {
          if (i.id === id) {
            const newQty = i.qty + delta;
            if (prod && prod.type !== "service" && newQty + (i.freeQty || 0) > prod.stock) return i;
            return newQty > 0 ? { ...i, qty: newQty } : null;
          }
          return i;
        })
        .filter((item): item is CartItem => item !== null)
    );
  };

  /** Free extras ("dash") — they leave stock but aren't charged. */
  const updateFree = (id: number, delta: number) => {
    const prod = products.find(p => p.id === id);
    setCart(prev =>
      prev.map(i => {
        if (i.id !== id) return i;
        const free = Math.max(0, (i.freeQty || 0) + delta);
        if (prod && prod.type !== "service" && i.qty + free > prod.stock) return i;
        return { ...i, freeQty: free, freeItemValue: i.originalPrice ?? i.price };
      })
    );
  };

  const subtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
  const discount = Math.min(subtotal, Math.max(0, parseFloat(discountInput) || 0));
  const total = Math.max(0, subtotal - discount);
  const freeValue = cart.reduce((s, i) => s + (i.freeQty || 0) * (i.freeItemValue ?? i.price), 0);
  const change = cashGiven ? Math.max(0, parseFloat(cashGiven) - total) : 0;
  const cartCount = cart.reduce((s, i) => s + i.qty, 0);

  const handleFinishSale = () => {
    const saleItems = cart.map(i => ({
      productId: i.id,
      name: i.name,
      nameBn: i.nameBn,
      qty: i.qty,
      price: i.price,
      originalPrice: i.originalPrice ?? i.price,
      buyPrice: i.buyPrice,
      discount: 0,
      freeQty: i.freeQty || 0,
      freeItemValue: i.freeQty ? i.freeItemValue ?? i.price : undefined,
    }));

    const isDue = payment === "due";
    const res = completeSale({
      customer: "Walk-in Customer",
      items: saleItems,
      subtotal,
      discount,
      cashDiscount: discount,
      nonCashDiscount: freeValue,
      vat: 0,
      grandTotal: total,
      paid: isDue ? 0 : total,
      due: isDue ? total : 0,
      paymentMethod: payment,
      cashGiven: cashGiven ? parseFloat(cashGiven) : total,
      change,
    });

    setLastSale(res);
    setView("success");
  };

  return (
    <div className="h-screen bg-nv-50 flex flex-col overflow-hidden select-none">
      {/* Success View */}
      {view === "success" && (
        <div className="absolute inset-0 z-50 bg-white flex flex-col items-center justify-center p-6 text-center animate-in zoom-in-95">
          <div className="w-20 h-20 rounded-full flex items-center justify-center mb-4 text-ink shadow-sm">
            <CheckCircle size={44} className="stroke-[2.5]" />
          </div>
          <h2 className="font-display text-2xl font-bold text-ink mb-1">
            {isBn ? "Tɔn No Awie Pɛpɛɛpɛ!" : "Sale Completed!"}
          </h2>
          <div className="num text-4xl font-extrabold text-ink mb-1">{formatTaka(total)}</div>
          <p className="text-ink text-xs mb-4">{tNum(lastSale?.invoiceNo || "INV-1044")} · Walk-in Customer</p>

          {change > 0 && (
            <div className="bg-em-50 border border-em-200 rounded-2xl px-6 py-2.5 mb-6">
              <p className="text-ink font-bold text-base">
                {isBn ? `Nsakyerae: ${formatTaka(change)}` : `Change: ${formatTaka(change)}`}
              </p>
            </div>
          )}

          <div className="flex flex-col gap-2.5 w-full max-w-xs">
            <button
              onClick={() => {
                if (lastSale) setCurrentInvoice(lastSale);
                setScreen("invoice");
              }}
              className="w-full py-3.5 bg-nv-900 text-white rounded-2xl text-sm font-bold shadow-md"
            >
              {isBn ? "Hwɛ Invois No" : "View Invoice"}
            </button>
            <button
              onClick={() => {
                setCart([]);
                setCashGiven("");
                setDiscountInput("");
                setView("products");
              }}
              className="w-full py-3 bg-nv-100 hover:bg-nv-200 text-ink rounded-2xl text-sm font-bold"
            >
              {isBn ? "Yɛ Tɔn Foforɔ" : "Start New Sale"}
            </button>
          </div>
        </div>
      )}

      {/* Catalog View */}
      {view === "products" && (
        <>
          <div className="sidebar-gradient px-4 pt-6 pb-4 flex-shrink-0 text-white shadow-md">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2.5">
                <button onClick={() => setScreen("mobile-dashboard")} className="p-1 rounded-lg bg-white/10">
                  <ArrowLeft size={20} />
                </button>
                <h1 className="font-display font-bold text-lg">{isBn ? "Mobaele Tɔn (POS)" : "Mobile POS"}</h1>
              </div>
              {cartCount > 0 && (
                <button
                  onClick={() => setView("cart")}
                  className="relative p-2 bg-em-600 text-white font-semibold rounded-lg flex items-center gap-1.5 shadow-sm"
                >
                  <Receipt size={18} />
                  <span className="text-xs">{tNum(cartCount)}</span>
                </button>
              )}
            </div>
            <div className="relative">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                type="text"
                placeholder={isBn ? "Nnoɔma Hwehwɛ..." : "Search products..."}
                className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-white text-ink placeholder:text-ink text-xs focus:outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 pb-28 space-y-2">
            <div className="grid grid-cols-2 gap-2.5">
              {filtered.map(p => {
                const inCart = cart.find(i => i.id === p.id);
                const isOutOfStock = p.stock <= 0;
                return (
                  <button
                    key={p.id}
                    onClick={() => addToCart(p)}
                    disabled={isOutOfStock}
                    className={`bg-white rounded-2xl sm:rounded-3xl p-3 text-left border transition-all relative flex flex-col justify-between shadow-2xs group cursor-pointer
                      ${isOutOfStock ? "opacity-50 cursor-not-allowed bg-nv-50 border-nv-200" : "hover:border-em-500 hover:shadow-md border-nv-200"}
                      ${inCart ? "border-em-500 ring-2 ring-em-500/20 bg-em-50/15" : ""}`}
                  >
                    {inCart && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 bg-em-700 rounded-full text-white text-[10px] font-bold flex items-center justify-center shadow-xs z-10">
                        {tNum(inCart.qty)}
                      </span>
                    )}

                    <div className="w-full">
                      {/* Image Area - Much bigger photo size */}
                      <div className="w-full h-32 sm:h-38 flex items-center justify-center mb-1.5 bg-white rounded-xl overflow-hidden p-1">
                        {p.image?.startsWith("/") || p.image?.startsWith("http") || p.image?.startsWith("data:") ? (
                          <img
                            src={p.image}
                            alt={p.name}
                            className="w-full h-full object-contain max-h-36 group-hover:scale-105 transition-transform"
                            loading="lazy"
                          />
                        ) : (
                          <span className="text-6xl sm:text-7xl select-none leading-none group-hover:scale-110 transition-transform filter drop-shadow-sm">
                            {p.image || "📦"}
                          </span>
                        )}
                      </div>

                      {/* Product Name - Smaller size as requested */}
                      <div className="text-xs font-bold text-ink line-clamp-1 leading-snug">
                        {isBn ? cleanProductNameBn(p.nameBn) : cleanProductName(p.name)}
                      </div>
                    </div>

                    <div className="w-full flex items-center justify-between mt-2.5 pt-2 border-t border-nv-100">
                      <span className="num font-bold text-ink text-xs">{formatTaka(p.sellPrice)}</span>
                      <span className={`text-[10px] font-semibold ${isOutOfStock ? "text-red-500 font-bold" : p.stock <= p.min ? "text-amber-600 font-bold" : "text-nv-600"}`}>
                        {isOutOfStock ? (isBn ? "Akorae Asa" : "Stock 0") : `${tNum(Math.round(p.stock * 10) / 10)} ${isBn ? "aka" : "left"}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Bar */}
          {cartCount > 0 && (
            <div className="fixed bottom-0 left-0 right-0 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white/95 backdrop-blur-md border-t border-nv-200 shadow-2xl z-30">
              <button
                onClick={() => setView("cart")}
                className="w-full py-3.5 bg-em-600 text-white rounded-2xl font-bold text-sm flex items-center justify-between px-5 shadow-lg"
              >
                <span className="w-6 h-6 bg-white/20 rounded-lg flex items-center justify-center text-xs font-bold">{tNum(cartCount)}</span>
                <span>{isBn ? "Hwɛ Kɛntɛn & Tua Ka" : "View Cart & Pay"}</span>
                <span className="num font-extrabold text-base">{formatTaka(total)}</span>
              </button>
            </div>
          )}
        </>
      )}

      {/* Cart View */}
      {view === "cart" && (
        <>
          <div className="sidebar-gradient px-4 pt-6 pb-4 flex items-center gap-3 text-white flex-shrink-0">
            <button onClick={() => setView("products")} className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center flex-shrink-0" aria-label="Back">
              <ArrowLeft size={20} />
            </button>
            <h1 className="font-display font-bold text-lg">{isBn ? "Ntɔdeɛ Kɛntɛn" : "Order Cart"}</h1>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            {cart.map(item => (
              <div key={item.id} className="p-3 bg-white rounded-2xl border border-nv-200 shadow-2xs space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <ProductThumb
                    src={item.image}
                    alt={item.name}
                    className="w-11 h-11 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/60 flex-shrink-0"
                    sizeClass="text-xl"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-ink truncate">{isBn ? cleanProductNameBn(item.nameBn) : cleanProductName(item.name)}</div>
                    <div className="num text-[11px] text-ink/60">{formatTaka(item.price)} {isBn ? "baako" : "each"}</div>
                  </div>
                  <span className="num font-extrabold text-sm text-ink flex-shrink-0">{formatTaka(item.price * item.qty)}</span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-nv-100">
                  <div className="flex items-center gap-1.5">
                    <Gift size={13} className="text-amber-700" />
                    <span className="text-[11px] font-semibold text-ink/70">{isBn ? "Kwa" : "Free"}</span>
                    <div className="flex items-center gap-1 bg-amber-50 border border-amber-200 rounded-lg p-0.5">
                      <button onClick={() => updateFree(item.id, -1)} className="w-7 h-7 bg-white rounded-md flex items-center justify-center" aria-label="Less free">
                        <Minus size={11} />
                      </button>
                      <span className="num text-xs font-bold w-5 text-center">{tNum(item.freeQty || 0)}</span>
                      <button onClick={() => updateFree(item.id, 1)} className="w-7 h-7 bg-white rounded-md flex items-center justify-center" aria-label="More free">
                        <Plus size={11} />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-ink/70">{isBn ? "Dodow" : "Qty"}</span>
                    <div className="flex items-center gap-1 bg-nv-100 rounded-lg p-0.5">
                      <button onClick={() => updateQty(item.id, -1)} className="w-7 h-7 bg-white rounded-md flex items-center justify-center" aria-label="Less">
                        <Minus size={11} />
                      </button>
                      <span className="num font-bold text-xs w-6 text-center">{tNum(item.qty)}</span>
                      <button onClick={() => updateQty(item.id, 1)} className="w-7 h-7 bg-white rounded-md flex items-center justify-center" aria-label="More">
                        <Plus size={11} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-white border-t border-nv-200 space-y-3 flex-shrink-0">
            <div className="flex justify-between items-center text-sm font-bold text-ink">
              <span>{isBn ? "Sika Nyinaa Dodow" : "Total Amount"}</span>
              <span className="num text-xl text-ink">{formatTaka(subtotal)}</span>
            </div>
            <button
              onClick={() => setView("payment")}
              className="w-full py-4 bg-em-700 text-white rounded-2xl font-bold text-base shadow-lg"
            >
              {isBn ? "Kɔ Akatua No Mu" : "Proceed to Payment"} →
            </button>
          </div>
        </>
      )}

      {/* Payment View */}
      {view === "payment" && (
        <>
          <div className="sidebar-gradient px-4 pt-6 pb-4 flex items-center gap-3 text-white flex-shrink-0">
            <button onClick={() => setView("cart")} className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center flex-shrink-0" aria-label="Back">
              <ArrowLeft size={20} />
            </button>
            <h1 className="font-display font-bold text-lg">{isBn ? "Akatua" : "Payment"}</h1>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="bg-white rounded-3xl p-6 text-center border border-nv-200 shadow-sm">
              <p className="text-xs font-semibold text-ink">{isBn ? "Ne Nyinaa a Ɛsɛ Sɛ Wotua" : "Grand Total Due"}</p>
              <div className="num text-4xl font-extrabold text-ink mt-1">{formatTaka(total)}</div>
              {(discount > 0 || freeValue > 0) && (
                <p className="text-[11px] text-ink/60 mt-1">
                  {discount > 0 && `${isBn ? "Teɛ" : "Discount"} ${formatTaka(discount)}`}
                  {discount > 0 && freeValue > 0 && " · "}
                  {freeValue > 0 && `${isBn ? "Kwa" : "Free items"} ${formatTaka(freeValue)}`}
                </p>
              )}
            </div>

            <div className="bg-white rounded-2xl p-4 border border-nv-200 flex items-center justify-between gap-3">
              <label className="text-xs font-semibold text-ink">{isBn ? "Sika Teɛ (₵)" : "Cash discount (₵)"}</label>
              <input
                type="number"
                min="0"
                value={discountInput}
                onChange={e => setDiscountInput(e.target.value)}
                placeholder="0"
                className="num w-28 border border-nv-200 rounded-xl px-3 py-2 text-right text-sm font-bold text-ink"
              />
            </div>

            <div>
              <p className="text-xs font-bold text-ink uppercase tracking-wider mb-2">{isBn ? "Paw Kwan a Wobɛfa So Atua" : "Select Payment Method"}</p>
              <div className="grid grid-cols-3 gap-2">
                {payMethods.map(m => (
                  <button
                    key={m.id}
                    onClick={() => setPayment(m.id)}
                    className={`py-3 px-1 rounded-2xl flex flex-col items-center gap-1 text-[11px] leading-tight font-bold border-2 transition-all
                      ${payment === m.id ? "border-transparent text-white shadow-md scale-102" : "border-nv-200 bg-white text-ink"}`}
                    style={payment === m.id ? { background: m.color } : {}}
                  >
                    <m.icon size={18} />
                    <span>{isBn ? m.labelBn : m.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {payment === "cash" && (
              <div className="bg-white rounded-2xl p-4 border border-nv-200 space-y-2">
                <label className="text-xs font-semibold text-ink">{isBn ? "Sika a Wɔagye Pɔtee" : "Cash Given"}</label>
                <input
                  type="number"
                  value={cashGiven}
                  onChange={e => setCashGiven(e.target.value)}
                  placeholder={formatTaka(total)}
                  className="num w-full border border-nv-200 rounded-xl px-3 py-2.5 text-lg font-bold text-ink"
                />
                {change > 0 && (
                  <p className="text-xs font-bold text-ink">
                    {isBn ? `Nsesaeɛ: ${formatTaka(change)}` : `Change: ${formatTaka(change)}`}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-white border-t border-nv-200 flex-shrink-0">
            <button
              onClick={handleFinishSale}
              className="w-full py-4 bg-em-600 text-white rounded-2xl font-bold text-base shadow-xl flex items-center justify-center gap-2"
            >
              <CheckCircle size={20} />
              <span>{isBn ? "Wie Tɔn No" : "Complete Sale"}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
