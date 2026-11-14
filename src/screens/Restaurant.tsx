import { useEffect, useMemo, useState } from "react";
import { Plus, Minus, X, Send, Check, Trash2, ChevronRight } from "lucide-react";
import { useApp, MenuItem, OrderLine, RestaurantOrder, KitchenStatus, Sale, PAYMENT_LABELS, cleanProductName } from "../context/AppContext";
import { recordTime, startOfDay } from "../utils/erpCalculations";
import BottomSheet from "../components/BottomSheet";

interface RestaurantProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

type Tab = "tables" | "kitchen" | "menu";

const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
const lineTotal = (lines: OrderLine[]) => lines.reduce((s, l) => s + l.price * l.qty, 0);
const orderLabel = (o: RestaurantOrder) =>
  o.orderType === "dine-in" ? o.tableName || "Dine-in" : `${o.orderType === "takeaway" ? "Takeaway" : "Delivery"} #${o.ticketNo}`;

/** Grey-track segmented control used across the app. */
function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  full,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ id: T; label: string }>;
  full?: boolean;
}) {
  return (
    <div
      className={`${full ? "grid" : "inline-flex"} items-center gap-0.5 p-0.5 bg-nv-100 border border-nv-200 rounded-lg`}
      style={full ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` } : undefined}
    >
      {options.map(o => (
        <button
          key={String(o.id)}
          onClick={() => onChange(o.id)}
          className={`px-3 py-1.5 rounded-md text-xs text-center whitespace-nowrap cursor-pointer ${
            value === o.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink font-medium"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function Restaurant({ lang, setScreen }: RestaurantProps) {
  const { menuItems, restaurantTables, restaurantOrders, kitchenTickets, sales, settings, formatTaka, tNum, openRestaurantOrder, setTicketStatus } = useApp();
  const isBn = lang === "bn";
  const [tab, setTab] = useState<Tab>("tables");
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  // The order disappears once paid, so the "paid" screen lives here, not in the panel
  const [paidSale, setPaidSale] = useState<Sale | null>(null);
  const [, setTick] = useState(0);

  // Re-render every 30s so waiting times stay current
  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 30000);
    return () => clearInterval(id);
  }, []);

  const activeOrder = restaurantOrders.find(o => o.id === activeOrderId) || null;
  const today = startOfDay(new Date()).getTime();
  const todayTotal = sales.filter(s => s.orderType && s.orderType !== "retail" && recordTime(s) >= today).reduce((s, x) => s + x.grandTotal, 0);
  const inKitchen = kitchenTickets.filter(t => t.status !== "served").length;
  const busyTables = restaurantTables.filter(t => restaurantOrders.some(o => o.tableId === t.id)).length;

  const kitchenState = (orderId: string): "ready" | "cooking" | null => {
    const ts = kitchenTickets.filter(t => t.orderId === orderId);
    if (ts.some(t => t.status === "ready")) return "ready";
    if (ts.some(t => t.status === "new" || t.status === "preparing")) return "cooking";
    return null;
  };
  const stateText = (ks: "ready" | "cooking" | null) =>
    ks === "ready" ? (isBn ? "Aduane ayɛ krado" : "Food ready") : ks === "cooking" ? (isBn ? "Wɔrenoa" : "Cooking") : isBn ? "Wɔatena" : "Seated";

  const openFor = (type: RestaurantOrder["orderType"], tableId?: number) => {
    const order = openRestaurantOrder({ orderType: type, tableId });
    setActiveOrderId(order.id);
  };

  const otherOrders = restaurantOrders.filter(o => o.orderType !== "dine-in");

  return (
    <div className="max-w-6xl mx-auto p-3 sm:p-5 space-y-4 pb-6 lg:pb-8">
      {/* Summary — the cooking count shows on the Kitchen tab */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
        <div className="grid grid-cols-3 divide-x divide-nv-100">
          {[
            { l: isBn ? "Ɛnnɛ tɔn" : "Today's sales", v: formatTaka(Math.round(todayTotal)) },
            { l: isBn ? "Order a abue" : "Open orders", v: tNum(restaurantOrders.length) },
            { l: isBn ? "Pon a nnipa wɔ so" : "Busy tables", v: `${tNum(busyTables)}/${tNum(restaurantTables.length)}` },
          ].map(c => (
            <div key={c.l} className="p-3.5 sm:p-5 min-w-0">
              <div className="text-[13px] font-medium text-ink/60 truncate">{c.l}</div>
              <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{c.v}</div>
            </div>
          ))}
        </div>
      </div>

      <Segmented
        value={tab}
        onChange={setTab}
        full
        options={[
          { id: "tables", label: isBn ? "Pon" : "Tables" },
          { id: "kitchen", label: `${isBn ? "Gyaadeɛ" : "Kitchen"}${inKitchen ? ` ${tNum(inKitchen)}` : ""}` },
          { id: "menu", label: isBn ? "Aduane" : "Menu" },
        ]}
      />

      {tab === "tables" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:flex gap-2">
            {(["takeaway", "delivery"] as const).map(t => (
              <button
                key={t}
                onClick={() => openFor(t)}
                className="h-11 sm:h-10 sm:px-4 bg-white border border-nv-200 rounded-xl text-sm font-semibold text-ink hover:bg-nv-50 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus size={15} /> {t === "takeaway" ? (isBn ? "Takeaway" : "Takeaway") : isBn ? "Delivery" : "Delivery"}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {restaurantTables.map(t => {
              const order = restaurantOrders.find(o => o.tableId === t.id);
              const ks = order ? kitchenState(order.id) : null;
              return (
                <button
                  key={t.id}
                  onClick={() => (order ? setActiveOrderId(order.id) : openFor("dine-in", t.id))}
                  className={`p-3.5 rounded-2xl border text-left cursor-pointer min-h-24 flex flex-col justify-between transition-colors ${
                    order ? (ks === "ready" ? "bg-em-50 border-em-300" : "bg-white border-nv-300") : "bg-nv-50/60 border-nv-200 hover:bg-white"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`text-sm font-semibold ${order ? "text-ink" : "text-ink/60"}`}>{t.name}</span>
                    <span className="text-[11px] text-ink/40">
                      {isBn ? "Nnipa" : "Seats"} {tNum(t.seats)}
                    </span>
                  </div>
                  {order ? (
                    <div>
                      <div className="num text-base font-bold text-ink">{formatTaka(lineTotal(order.lines))}</div>
                      <div className={`text-[11px] ${ks === "ready" ? "text-em-800 font-semibold" : "text-ink/55"}`}>
                        {tNum(minutesSince(order.createdAt))} min · {stateText(ks)}
                      </div>
                    </div>
                  ) : (
                    <span className="text-xs text-ink/40">{isBn ? "Ɛda mpan" : "Free"}</span>
                  )}
                </button>
              );
            })}
          </div>

          {otherOrders.length > 0 && (
            <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
              <div className="px-4 pt-4 pb-2">
                <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Takeaway & delivery" : "Takeaway & delivery"}</h3>
              </div>
              <div className="divide-y divide-nv-100">
                {otherOrders.map(o => {
                  const ks = kitchenState(o.id);
                  return (
                    <button key={o.id} onClick={() => setActiveOrderId(o.id)} className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-ink truncate">{orderLabel(o)}</div>
                        <div className={`text-xs mt-0.5 ${ks === "ready" ? "text-em-800 font-semibold" : "text-ink/50"}`}>
                          {isBn ? "Nneɛma" : "Items"} {tNum(o.lines.reduce((s, l) => s + l.qty, 0))} · {tNum(minutesSince(o.createdAt))} min · {stateText(ks)}
                        </div>
                      </div>
                      <span className="num text-sm font-bold text-ink">{formatTaka(lineTotal(o.lines))}</span>
                      <ChevronRight size={16} className="text-ink/25 flex-shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "kitchen" && <KitchenBoard isBn={isBn} tNum={tNum} onStatus={setTicketStatus} />}

      {tab === "menu" && <MenuManager isBn={isBn} />}

      {activeOrder && (
        <OrderPanel
          key={activeOrder.id}
          order={activeOrder}
          menuItems={menuItems}
          isBn={isBn}
          defaultServicePct={settings.serviceChargePct ?? 0}
          onClose={() => setActiveOrderId(null)}
          onPaid={sale => {
            setActiveOrderId(null);
            setPaidSale(sale);
          }}
        />
      )}

      <BottomSheet
        open={!!paidSale}
        onClose={() => setPaidSale(null)}
        title={isBn ? "Wɔatua" : "Paid"}
        subtitle={paidSale ? `${paidSale.invoiceNo} · ${PAYMENT_LABELS[paidSale.paymentMethod]}${paidSale.tableName ? ` · ${paidSale.tableName}` : ""}` : ""}
        footer={
          <div className="flex gap-2">
            <button onClick={() => setPaidSale(null)} className="flex-1 h-12 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer">
              {isBn ? "Wie" : "Done"}
            </button>
            <button
              onClick={() => {
                setPaidSale(null);
                setScreen("invoice");
              }}
              className="flex-1 h-12 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer"
            >
              {isBn ? "Hwɛ rasiid" : "Receipt"}
            </button>
          </div>
        }
      >
        {paidSale && (
          <div className="text-center py-2">
            <div className="w-12 h-12 rounded-full bg-em-50 text-em-700 flex items-center justify-center mx-auto">
              <Check size={24} />
            </div>
            <div className="num text-3xl font-bold text-ink mt-3">{formatTaka(paidSale.grandTotal)}</div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Order panel: add dishes, send to kitchen, bill & pay
// ---------------------------------------------------------------------------

function OrderPanel({
  order,
  menuItems,
  isBn,
  defaultServicePct,
  onClose,
  onPaid,
}: {
  order: RestaurantOrder;
  menuItems: MenuItem[];
  isBn: boolean;
  defaultServicePct: number;
  onClose: () => void;
  onPaid: (sale: Sale) => void;
}) {
  const { updateOrderLines, sendOrderToKitchen, cancelRestaurantOrder, settleRestaurantOrder, kitchenTickets, formatTaka, tNum } = useApp();
  const [step, setStep] = useState<"order" | "bill">("order");
  const [category, setCategory] = useState("All");

  const [servicePct, setServicePct] = useState(defaultServicePct);
  const [discount, setDiscount] = useState("");
  const [split, setSplit] = useState(1);
  const [payment, setPayment] = useState<Sale["paymentMethod"]>("cash");
  const [cashGiven, setCashGiven] = useState("");

  const lines = order.lines;
  const categories = ["All", ...Array.from(new Set(menuItems.map(m => m.category)))];
  const visible = menuItems.filter(m => category === "All" || m.category === category);
  const unsentCount = lines.filter(l => !l.sent).reduce((s, l) => s + l.qty, 0);
  const subtotal = lineTotal(lines);
  const serviceCharge = Math.round(subtotal * servicePct) / 100;
  const disc = Math.min(Math.max(0, Number(discount) || 0), subtotal + serviceCharge);
  const total = Math.round((subtotal + serviceCharge - disc) * 100) / 100;
  const change = payment === "cash" && Number(cashGiven) > total ? Number(cashGiven) - total : 0;
  const pendingKitchen = kitchenTickets.some(t => t.orderId === order.id && (t.status === "new" || t.status === "preparing"));
  const qtyOf = (m: MenuItem) => lines.filter(l => l.menuItemId === m.id).reduce((s, l) => s + l.qty, 0);

  const setLines = (next: OrderLine[]) => updateOrderLines(order.id, next);
  const addDish = (m: MenuItem) => {
    const existing = lines.find(l => l.menuItemId === m.id && !l.sent && !l.note);
    if (existing) setLines(lines.map(l => (l.lineId === existing.lineId ? { ...l, qty: l.qty + 1 } : l)));
    else setLines([...lines, { lineId: `L-${Date.now()}-${m.id}`, menuItemId: m.id, name: m.name, price: m.price, qty: 1, sent: false }]);
  };
  const changeQty = (lineId: string, delta: number) =>
    setLines(lines.map(l => (l.lineId === lineId ? { ...l, qty: Math.max(0, l.qty + delta) } : l)).filter(l => l.qty > 0));
  const setNote = (lineId: string, note: string) => setLines(lines.map(l => (l.lineId === lineId ? { ...l, note } : l)));

  const handlePay = () => {
    const sale = settleRestaurantOrder(order.id, {
      paymentMethod: payment,
      discount: disc,
      serviceChargePct: servicePct,
      cashGiven: payment === "cash" && Number(cashGiven) > 0 ? Number(cashGiven) : undefined,
    });
    if (sale) onPaid(sale);
  };

  const PAY_OPTIONS: Sale["paymentMethod"][] = ["cash", "bkash", "nagad", "card", "due"];
  const canCancel = step === "order" && !lines.some(l => l.sent);

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-xs flex items-stretch sm:items-center justify-center sm:p-4">
      <div className="bg-white w-full sm:max-w-5xl sm:rounded-2xl shadow-2xl flex flex-col h-[100dvh] sm:h-auto sm:max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] border-b border-nv-100 flex items-center gap-2 flex-shrink-0">
          <div className="flex-1 min-w-0">
            <div className="font-display font-bold text-base text-ink truncate">{orderLabel(order)}</div>
            <div className="text-xs text-ink/50">
              #{tNum(order.ticketNo)} · {tNum(minutesSince(order.createdAt))} min
            </div>
          </div>
          {canCancel && (
            <button
              onClick={() => {
                cancelRestaurantOrder(order.id);
                onClose();
              }}
              className="px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-nv-100 rounded-lg cursor-pointer"
            >
              {isBn ? "Gyae order" : "Cancel order"}
            </button>
          )}
          <button onClick={onClose} className="w-9 h-9 rounded-full bg-nv-100 hover:bg-nv-200 flex items-center justify-center text-ink cursor-pointer" aria-label="Close">
            <X size={17} />
          </button>
        </div>

        {step === "order" && (
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col md:flex-row">
            {/* Menu */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3 md:border-r border-nv-100 bg-nv-50/50">
              <div className="-mx-3 px-3 overflow-x-auto no-scrollbar">
                <Segmented value={category} onChange={setCategory} options={categories.map(c => ({ id: c, label: c === "All" ? (isBn ? "Nyinaa" : "All") : c }))} />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {visible.map(m => {
                  const q = qtyOf(m);
                  return (
                    <button
                      key={m.id}
                      disabled={!m.available}
                      onClick={() => addDish(m)}
                      className={`relative bg-white rounded-xl border p-3 text-left disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                        q > 0 ? "border-em-500" : "border-nv-200 hover:border-nv-300"
                      }`}
                    >
                      {q > 0 && <span className="absolute top-2 right-2 num text-[11px] font-bold text-em-800 bg-em-50 rounded-full px-1.5">{tNum(q)}</span>}
                      <div className="text-xl leading-none mb-1.5">{m.emoji || "🍽️"}</div>
                      <div className="text-sm font-semibold text-ink line-clamp-2 leading-snug pr-5">{m.name}</div>
                      <div className="num text-xs text-ink/55 mt-1">{m.available ? formatTaka(m.price) : isBn ? "Asa" : "Sold out"}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Ticket */}
            <div className="md:w-80 flex flex-col max-h-[44dvh] md:max-h-none border-t md:border-t-0 border-nv-200 flex-shrink-0 md:flex-shrink bg-white">
              <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2 divide-y divide-nv-100">
                {lines.length === 0 ? (
                  <p className="text-sm text-ink/45 text-center py-6 md:py-10">{isBn ? "Paw aduane fi menu no so" : "Tap dishes to add them"}</p>
                ) : (
                  lines.map(l => (
                    <div key={l.lineId} className="py-2.5 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-ink truncate">{l.name}</div>
                          <div className="num text-xs text-ink/50">{formatTaka(l.price * l.qty)}</div>
                        </div>
                        {l.sent ? (
                          <span className="text-xs text-ink/50 whitespace-nowrap">
                            {tNum(l.qty)} · {isBn ? "wɔ gyaadeɛ" : "sent"}
                          </span>
                        ) : (
                          <div className="flex items-center h-8 bg-nv-100 rounded-lg">
                            <button onClick={() => changeQty(l.lineId, -1)} className="w-8 h-full flex items-center justify-center cursor-pointer" aria-label="Less">
                              <Minus size={13} />
                            </button>
                            <span className="num text-sm font-semibold w-6 text-center">{tNum(l.qty)}</span>
                            <button onClick={() => changeQty(l.lineId, 1)} className="w-8 h-full flex items-center justify-center cursor-pointer" aria-label="More">
                              <Plus size={13} />
                            </button>
                          </div>
                        )}
                      </div>
                      {!l.sent ? (
                        <input
                          value={l.note || ""}
                          onChange={e => setNote(l.lineId, e.target.value)}
                          placeholder={isBn ? "Nkyerɛkyerɛmu (sɛ: mako kakra)" : "Add a note (e.g. less pepper)"}
                          className="w-full h-8 px-2.5 bg-nv-50 border border-nv-200 rounded-lg text-xs text-ink focus:bg-white focus:outline-hidden focus:border-em-600"
                        />
                      ) : (
                        l.note && <div className="text-xs text-ink/50">{l.note}</div>
                      )}
                    </div>
                  ))
                )}
              </div>
              <div className="border-t border-nv-100 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2.5 flex-shrink-0">
                <div className="flex justify-between text-sm">
                  <span className="text-ink/60">{isBn ? "Nyinaa" : "Subtotal"}</span>
                  <span className="num font-bold text-ink">{formatTaka(subtotal)}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    disabled={unsentCount === 0}
                    onClick={() => sendOrderToKitchen(order.id)}
                    className="h-11 border border-nv-200 rounded-xl text-sm font-semibold text-ink hover:bg-nv-50 disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Send size={15} /> {isBn ? "Kɔ gyaadeɛ" : "Send"}
                    {unsentCount > 0 && <span className="num text-ink/50">· {tNum(unsentCount)}</span>}
                  </button>
                  <button
                    disabled={lines.length === 0}
                    onClick={() => setStep("bill")}
                    className="h-11 bg-em-700 hover:bg-em-800 text-white rounded-xl text-sm font-bold disabled:opacity-40 cursor-pointer"
                  >
                    {isBn ? "Bill" : "Bill & pay"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {step === "bill" && (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto p-4">
              <div className="max-w-md mx-auto space-y-5">
                <div>
                  <div className="divide-y divide-nv-100">
                    {lines.map(l => (
                      <div key={l.lineId} className="py-2 flex justify-between gap-3 text-sm">
                        <span className="text-ink truncate">
                          <span className="num text-ink/50">{tNum(l.qty)} ×</span> {l.name}
                        </span>
                        <span className="num text-ink">{formatTaka(l.price * l.qty)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-nv-200 pt-2 mt-1 space-y-1 text-sm">
                    <div className="flex justify-between text-ink/60">
                      <span>{isBn ? "Nyinaa" : "Subtotal"}</span>
                      <span className="num">{formatTaka(subtotal)}</span>
                    </div>
                    {serviceCharge > 0 && (
                      <div className="flex justify-between text-ink/60">
                        <span>
                          {isBn ? "Som ka" : "Service charge"} {servicePct}%
                        </span>
                        <span className="num">{formatTaka(serviceCharge)}</span>
                      </div>
                    )}
                    {disc > 0 && (
                      <div className="flex justify-between text-ink/60">
                        <span>{isBn ? "Teɛ" : "Discount"}</span>
                        <span className="num">−{formatTaka(disc)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-lg font-bold text-ink pt-1">
                      <span>{isBn ? "Ne nyinaa" : "Total"}</span>
                      <span className="num">{formatTaka(total)}</span>
                    </div>
                    {split > 1 && (
                      <div className="flex justify-between text-sm text-em-800">
                        <span>
                          {isBn ? "Nnipa" : "Split"} {tNum(split)} {isBn ? "" : "ways"}
                        </span>
                        <span className="num font-semibold">
                          {formatTaka(Math.ceil((total / split) * 100) / 100)} {isBn ? "obiara" : "each"}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-ink/70">{isBn ? "Som ka" : "Service charge"}</span>
                    <Segmented value={servicePct} onChange={setServicePct} options={[0, 5, 10].map(v => ({ id: v, label: `${v}%` }))} />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-ink/70">{isBn ? "Teɛ" : "Discount"}</span>
                    <div className="relative w-28">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-ink/45">₵</span>
                      <input
                        type="number"
                        min="0"
                        value={discount}
                        onChange={e => setDiscount(e.target.value)}
                        placeholder="0"
                        className="num w-full h-9 pl-6 pr-2 bg-nv-50 border border-nv-200 rounded-lg text-right font-semibold focus:bg-white focus:outline-hidden focus:border-em-600"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-ink/70">{isBn ? "Kyɛ bill" : "Split bill"}</span>
                    <div className="flex items-center h-9 bg-nv-100 rounded-lg">
                      <button onClick={() => setSplit(Math.max(1, split - 1))} className="w-9 h-full flex items-center justify-center cursor-pointer" aria-label="Fewer people">
                        <Minus size={13} />
                      </button>
                      <span className="num text-sm font-semibold w-6 text-center">{tNum(split)}</span>
                      <button onClick={() => setSplit(Math.min(20, split + 1))} className="w-9 h-full flex items-center justify-center cursor-pointer" aria-label="More people">
                        <Plus size={13} />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="text-sm text-ink/70">{isBn ? "Akatua" : "Payment"}</div>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-nv-100 rounded-xl">
                    {PAY_OPTIONS.map(m => (
                      <button
                        key={m}
                        onClick={() => setPayment(m)}
                        className={`h-9 px-1 rounded-lg text-xs leading-tight cursor-pointer ${payment === m ? "bg-white text-ink font-semibold shadow-xs" : "text-ink/70 font-medium"}`}
                      >
                        {PAYMENT_LABELS[m]}
                      </button>
                    ))}
                  </div>
                  {payment === "cash" && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm text-ink/70">{isBn ? "Sika a wɔde maa" : "Cash given"}</span>
                      <div className="relative w-32">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-ink/45">₵</span>
                        <input
                          type="number"
                          min="0"
                          value={cashGiven}
                          onChange={e => setCashGiven(e.target.value)}
                          placeholder={String(total)}
                          className="num w-full h-9 pl-6 pr-2 bg-nv-50 border border-nv-200 rounded-lg text-right font-semibold focus:bg-white focus:outline-hidden focus:border-em-600"
                        />
                      </div>
                    </div>
                  )}
                  {change > 0 && (
                    <div className="flex justify-between text-sm font-semibold text-ink">
                      <span>{isBn ? "Nsesaeɛ" : "Change"}</span>
                      <span className="num">{formatTaka(Math.round(change * 100) / 100)}</span>
                    </div>
                  )}
                  {pendingKitchen && (
                    <p className="text-xs text-ink">{isBn ? "Aduane bi da so wɔ gyaadeɛ." : "Some food is still cooking — the kitchen ticket stays open."}</p>
                  )}
                </div>
              </div>
            </div>
            <div className="flex-shrink-0 border-t border-nv-100 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <div className="max-w-md mx-auto grid grid-cols-[1fr_2fr] gap-2">
                <button onClick={() => setStep("order")} className="h-12 border border-nv-200 rounded-xl text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer">
                  {isBn ? "San" : "Back"}
                </button>
                <button onClick={handlePay} className="h-12 bg-em-700 hover:bg-em-800 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer">
                  <Check size={18} /> {isBn ? "Tua" : "Pay"} · <span className="num">{formatTaka(total)}</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Kitchen board
// ---------------------------------------------------------------------------

function KitchenBoard({ isBn, tNum, onStatus }: { isBn: boolean; tNum: (v: number | string | undefined | null) => string; onStatus: (id: string, s: KitchenStatus) => void }) {
  const { kitchenTickets } = useApp();
  const COLS: Array<{ id: KitchenStatus; label: string; labelBn: string; next: KitchenStatus; action: string; actionBn: string }> = [
    { id: "new", label: "New", labelBn: "Foforɔ", next: "preparing", action: "Start cooking", actionBn: "Fi ase" },
    { id: "preparing", label: "Cooking", labelBn: "Wɔrenoa", next: "ready", action: "Mark ready", actionBn: "Ayɛ krado" },
    { id: "ready", label: "Ready to serve", labelBn: "Ayɛ krado", next: "served", action: "Served", actionBn: "Wɔde akɔ" },
  ];

  if (kitchenTickets.every(t => t.status === "served")) {
    return (
      <div className="bg-white rounded-2xl border border-nv-200 px-6 py-14 text-center">
        <p className="text-sm font-semibold text-ink">{isBn ? "Tekiti biara nni gyaadeɛ" : "Nothing cooking right now"}</p>
        <p className="text-xs text-ink/50 mt-1">{isBn ? "Fa order kɔ gyaadeɛ fi Pon no so" : "Orders show up here when you press “Send” on a table or takeaway."}</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {COLS.map(col => {
        const tickets = kitchenTickets.filter(t => t.status === col.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        return (
          <div key={col.id} className={`space-y-2 ${tickets.length === 0 ? "hidden md:block" : ""}`}>
            <div className="flex items-baseline justify-between px-1">
              <span className="text-xs font-semibold text-ink/55">{isBn ? col.labelBn : col.label}</span>
              <span className="num text-xs text-ink/40">{tNum(tickets.length)}</span>
            </div>
            {tickets.map(t => {
              const mins = minutesSince(t.createdAt);
              const late = mins >= 20 && col.id !== "ready";
              return (
                <div key={t.id} className="bg-white rounded-2xl border border-nv-200 p-3.5 space-y-2.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-semibold text-ink">{t.label}</span>
                    <span className={`num text-xs ${late ? "text-ink font-semibold" : "text-ink/45"}`}>{tNum(mins)} min</span>
                  </div>
                  <div className="space-y-1">
                    {t.items.map((i, idx) => (
                      <div key={idx} className="text-sm text-ink">
                        <span className="num text-ink/50">{tNum(i.qty)}×</span> {i.name}
                        {i.note && <div className="text-xs text-ink pl-5">{i.note}</div>}
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={() => onStatus(t.id, col.next)}
                    className={`w-full h-10 rounded-xl text-sm font-semibold cursor-pointer ${
                      col.id === "ready" ? "bg-em-700 hover:bg-em-800 text-white" : "border border-nv-200 text-ink hover:bg-nv-50"
                    }`}
                  >
                    {isBn ? col.actionBn : col.action}
                  </button>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Menu, recipes and setup
// ---------------------------------------------------------------------------

function MenuManager({ isBn }: { isBn: boolean }) {
  const { menuItems, products, saveMenuItem, deleteMenuItem, restaurantTables, setTableCount, settings, updateSettings, formatTaka, tNum } = useApp();
  const [editing, setEditing] = useState<(Omit<MenuItem, "id"> & { id?: number }) | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [tables, setTables] = useState(String(restaurantTables.length));
  const [service, setService] = useState(String(settings.serviceChargePct ?? 0));
  const ingredients = useMemo(() => products.filter(p => p.type !== "service"), [products]);

  const plateCost = (m: Pick<MenuItem, "recipe">) => m.recipe.reduce((s, r) => s + r.qty * (products.find(p => p.id === r.productId)?.buyPrice || 0), 0);
  const categories = Array.from(new Set(menuItems.map(m => m.category)));
  const input = "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:flex gap-2">
        <button
          onClick={() => {
            setConfirmDelete(false);
            setEditing({ name: "", category: categories[0] || "Mains", price: 0, emoji: "🍽️", available: true, recipe: [] });
          }}
          className="h-11 sm:h-10 sm:px-4 bg-em-700 hover:bg-em-800 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus size={16} /> {isBn ? "Aduane foforɔ" : "Add dish"}
        </button>
        <button
          onClick={() => {
            setTables(String(restaurantTables.length));
            setService(String(settings.serviceChargePct ?? 0));
            setShowSetup(true);
          }}
          className="h-11 sm:h-10 sm:px-4 bg-white border border-nv-200 rounded-xl text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer"
        >
          {isBn ? "Pon & som ka" : "Tables & service"}
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-nv-200 divide-y divide-nv-100 overflow-hidden">
        {menuItems.map(m => {
          const cost = plateCost(m);
          const margin = m.price > 0 && m.recipe.length > 0 ? ((m.price - cost) / m.price) * 100 : null;
          return (
            <div key={m.id} className="px-4 py-3 flex items-center gap-3">
              <button
                onClick={() => {
                  setConfirmDelete(false);
                  setEditing({ ...m });
                }}
                className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
              >
                <span className="text-xl w-7 text-center flex-shrink-0">{m.emoji || "🍽️"}</span>
                <span className="min-w-0">
                  <span className={`block text-sm font-semibold truncate ${m.available ? "text-ink" : "text-ink/40"}`}>{m.name}</span>
                  <span className="block text-xs text-ink/50 truncate">
                    {m.category} · <span className="num">{formatTaka(m.price)}</span>
                    {margin !== null ? ` · ${margin.toFixed(0)}% ${isBn ? "mfasoɔ" : "margin"}` : ""}
                  </span>
                </span>
              </button>
              <button
                role="switch"
                aria-checked={m.available}
                aria-label={isBn ? "Ɛwɔ hɔ" : "Available"}
                onClick={() => saveMenuItem({ ...m, available: !m.available })}
                className={`relative w-11 h-6 rounded-full flex-shrink-0 cursor-pointer transition-colors ${m.available ? "bg-em-600" : "bg-nv-300"}`}
              >
                <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${m.available ? "translate-x-5" : ""}`} />
              </button>
            </div>
          );
        })}
        {menuItems.length === 0 && <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Aduane biara nni hɔ" : "No dishes yet"}</div>}
      </div>
      <p className="text-xs text-ink/45 px-1">{isBn ? "Dan switch no gu sɛ aduane bi asa." : "Turn a dish off when it's sold out for the day."}</p>

      {/* Setup */}
      <BottomSheet
        open={showSetup}
        onClose={() => setShowSetup(false)}
        title={isBn ? "Pon & som ka" : "Tables & service charge"}
        footer={
          <button
            onClick={() => {
              const n = Math.max(1, Math.min(40, Number(tables) || 1));
              if (n !== restaurantTables.length) setTableCount(n);
              const pct = Math.max(0, Math.min(30, Number(service) || 0));
              if (pct !== (settings.serviceChargePct ?? 0)) updateSettings({ serviceChargePct: pct });
              setShowSetup(false);
            }}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Check size={18} /> {isBn ? "Kora" : "Save"}
          </button>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-ink/70 mb-1.5">{isBn ? "Pon dodoɔ" : "Tables"}</label>
            <input type="number" min="1" max="40" value={tables} onChange={e => setTables(e.target.value)} className={`${input} num`} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink/70 mb-1.5">{isBn ? "Som ka (%)" : "Service charge (%)"}</label>
            <input type="number" min="0" max="30" value={service} onChange={e => setService(e.target.value)} className={`${input} num`} />
          </div>
        </div>
      </BottomSheet>

      {/* Dish editor */}
      <BottomSheet
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.id !== undefined ? (isBn ? "Sesa aduane" : "Edit dish") : isBn ? "Aduane foforɔ" : "New dish"}
        footer={
          editing ? (
            <div className="flex gap-2">
              {editing.id !== undefined && (
                <button
                  onClick={() => {
                    if (!confirmDelete) return setConfirmDelete(true);
                    deleteMenuItem(editing.id!);
                    setEditing(null);
                  }}
                  className={`h-12 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    confirmDelete ? "bg-ink text-white" : "border border-nv-200 text-ink hover:bg-nv-100"
                  }`}
                >
                  <Trash2 size={15} /> {confirmDelete ? (isBn ? "Tap bio" : "Tap again") : isBn ? "Yi" : "Delete"}
                </button>
              )}
              <button
                disabled={!editing.name.trim() || editing.price <= 0}
                onClick={() => {
                  saveMenuItem({ ...editing, name: editing.name.trim(), category: editing.category.trim() || "Mains" });
                  setEditing(null);
                }}
                className="flex-1 h-12 rounded-xl bg-em-700 hover:bg-em-800 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
              >
                <Check size={18} /> {isBn ? "Kora" : "Save dish"}
              </button>
            </div>
          ) : undefined
        }
      >
        {editing && (
          <div className="space-y-4">
            <div className="grid grid-cols-[4rem_1fr] gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink/70 mb-1.5">Icon</label>
                <input value={editing.emoji || ""} onChange={e => setEditing({ ...editing, emoji: e.target.value })} className={`${input} text-center text-lg`} />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-ink/70 mb-1.5">{isBn ? "Din" : "Name"}</label>
                <input value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} placeholder="e.g. Jollof Rice & Chicken" className={input} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-ink/70 mb-1.5">{isBn ? "Nkyekyɛmu" : "Category"}</label>
                <input list="menu-cats" value={editing.category} onChange={e => setEditing({ ...editing, category: e.target.value })} className={input} />
                <datalist id="menu-cats">
                  {categories.map(c => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-ink/70 mb-1.5">{isBn ? "Boɔ" : "Price"}</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink/45">₵</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={editing.price || ""}
                    onChange={e => setEditing({ ...editing, price: Math.max(0, Number(e.target.value) || 0) })}
                    className={`${input} num pl-7 font-semibold`}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold text-ink/70">{isBn ? "Deɛ ɛkɔ mu (plate biara)" : "Ingredients per plate"}</span>
                <button
                  onClick={() => ingredients[0] && setEditing({ ...editing, recipe: [...editing.recipe, { productId: ingredients[0].id, qty: 0.1 }] })}
                  className="text-xs font-semibold text-em-700 cursor-pointer"
                >
                  + {isBn ? "Fa ka ho" : "Add"}
                </button>
              </div>
              {editing.recipe.length === 0 ? (
                <p className="text-xs text-ink/50">{isBn ? "Biribiara nni hɔ — akorae rentu." : "None — selling this dish won't change your stock."}</p>
              ) : (
                <div className="divide-y divide-nv-100 border-y border-nv-100">
                  {editing.recipe.map((r, idx) => {
                    const p = products.find(x => x.id === r.productId);
                    return (
                      <div key={idx} className="py-2 flex items-center gap-2">
                        <select
                          value={r.productId}
                          onChange={e => setEditing({ ...editing, recipe: editing.recipe.map((x, i) => (i === idx ? { ...x, productId: Number(e.target.value) } : x)) })}
                          className="flex-1 min-w-0 h-10 px-2 bg-nv-50 border border-nv-200 rounded-lg text-sm cursor-pointer"
                        >
                          {ingredients.map(p2 => (
                            <option key={p2.id} value={p2.id}>
                              {cleanProductName(p2.name)}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={r.qty}
                          onChange={e => setEditing({ ...editing, recipe: editing.recipe.map((x, i) => (i === idx ? { ...x, qty: Math.max(0, Number(e.target.value) || 0) } : x)) })}
                          className="num w-16 h-10 px-2 bg-nv-50 border border-nv-200 rounded-lg text-right font-semibold"
                          aria-label="Quantity per plate"
                        />
                        <span className="text-xs text-ink/45 w-12 truncate">{p?.unit}</span>
                        <button
                          onClick={() => setEditing({ ...editing, recipe: editing.recipe.filter((_, i) => i !== idx) })}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-ink/40 hover:text-ink cursor-pointer"
                          aria-label="Remove ingredient"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              {editing.recipe.length > 0 && (
                <p className="text-xs text-ink/55">
                  {isBn ? "Plate ka" : "Cost per plate"} <span className="num font-semibold text-ink">{formatTaka(Math.round(plateCost(editing) * 100) / 100)}</span>
                  {editing.price > 0 && (
                    <>
                      {" "}
                      · {isBn ? "Mfasoɔ" : "Margin"} <span className="num font-semibold text-ink">{tNum((((editing.price - plateCost(editing)) / editing.price) * 100).toFixed(0))}%</span>
                    </>
                  )}
                </p>
              )}
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
