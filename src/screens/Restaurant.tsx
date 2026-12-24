import { useEffect, useState } from "react";
import { Plus, Minus, X, Send, Check, Trash2, ChevronRight } from "lucide-react";
import { useApp, MenuItem, OrderLine, RestaurantOrder, KitchenStatus, Sale, cleanProductName } from "../context/AppContext";
import { useBack, useKept } from "../context/Trail";
import { recordTime, startOfDay } from "../utils/erpCalculations";
import BottomSheet from "../components/BottomSheet";
import { UTabs } from "../components/PlainPage";
import PlainSheet, { Field, Hero, HeroField, OtherAmount, Pair, Part, Row, Stack, Stepper, Tap, TapHead, Words, canType, greenLink, mainButton, rawAmount } from "../components/SheetKit";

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
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ id: T; label: string }>;
}) {
  return (
    <div className="flex justify-between items-center gap-4 border-b border-nv-200">
      {options.map(o => (
        <button
          key={String(o.id)}
          onClick={() => onChange(o.id)}
          className={`pb-2 -mb-px text-xs whitespace-nowrap border-b-2 cursor-pointer ${
            value === o.id ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"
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
  const [tab, setTab] = useKept<Tab>("restaurant.tab", "tables");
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
  const { updateOrderLines, sendOrderToKitchen, cancelRestaurantOrder, formatTaka, tNum } = useApp();
  const [billing, setBilling] = useState(false);
  const [category, setCategory] = useState("All");
  useBack(1, onClose);

  const lines = order.lines;
  const categories = ["All", ...Array.from(new Set(menuItems.map(m => m.category)))];
  const visible = menuItems.filter(m => category === "All" || m.category === category);
  const unsentCount = lines.filter(l => !l.sent).reduce((s, l) => s + l.qty, 0);
  const subtotal = lineTotal(lines);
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

  const canCancel = !lines.some(l => l.sent);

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

        <div className="flex-1 min-h-0 overflow-hidden flex flex-col md:flex-row">
          {/* Menu */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3 md:border-r border-nv-100 bg-nv-50/50">
            <div className="-mx-3 -mt-3 sm:-mx-4 sm:-mt-4 bg-white overflow-x-auto no-scrollbar">
              <UTabs
                fit
                className="min-w-max px-4 pt-3"
                items={categories.map(c => ({ id: c, label: c === "All" ? (isBn ? "Nyinaa" : "All") : c }))}
                value={category}
                onChange={setCategory}
              />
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
                  onClick={() => setBilling(true)}
                  className="h-11 bg-em-700 hover:bg-em-800 text-white rounded-xl text-sm font-bold disabled:opacity-40 cursor-pointer"
                >
                  {isBn ? "Bill" : "Bill & pay"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <BillSheet open={billing} order={order} isBn={isBn} defaultServicePct={defaultServicePct} onClose={() => setBilling(false)} onPaid={onPaid} />
    </div>
  );
}

const PAY_WORDS: Array<{ id: Sale["paymentMethod"]; en: string; bn: string }> = [
  { id: "cash", en: "Cash", bn: "Sika" },
  { id: "bkash", en: "MoMo", bn: "MoMo" },
  { id: "nagad", en: "Telecel", bn: "Telecel" },
  { id: "card", en: "Card", bn: "Card" },
  { id: "due", en: "Credit", bn: "Bosea" },
];

/** What people hand over for a bill: the next two round amounts above it. */
const roundAbove = (total: number) => {
  const notes = total < 50 ? [10, 20, 50] : [50, 100, 200];
  return [...new Set(notes.map(n => (Math.floor(total / n) + 1) * n))].sort((a, b) => a - b).slice(0, 2);
};

/** The bill: tap how it is paid, and for cash the note given, with the change beside it. */
function BillSheet({
  open,
  order,
  isBn,
  defaultServicePct,
  onClose,
  onPaid,
}: {
  open: boolean;
  order: RestaurantOrder;
  isBn: boolean;
  defaultServicePct: number;
  onClose: () => void;
  onPaid: (sale: Sale) => void;
}) {
  const { customers, settleRestaurantOrder, kitchenTickets, formatTaka, tNum } = useApp();
  const [page, setPage] = useState<"pay" | "food" | "extras" | "split">("pay");
  const [servicePct, setServicePct] = useState(defaultServicePct);
  const [discount, setDiscount] = useState("");
  const [split, setSplit] = useState(1);
  const [method, setMethod] = useState<Sale["paymentMethod"]>("cash");
  /** A round amount from the list; null is the exact bill. */
  const [given, setGiven] = useState<number | null>(null);
  /** What is typed on the last line, or null while an amount from the list is chosen. */
  const [other, setOther] = useState<string | null>(null);
  const [customer, setCustomer] = useState("");
  const [picking, setPicking] = useState(false);

  const lines = order.lines;
  const count = lines.reduce((sum, l) => sum + l.qty, 0);
  const subtotal = lineTotal(lines);
  const serviceCharge = Math.round(subtotal * servicePct) / 100;
  const disc = Math.min(Math.max(0, Number(discount) || 0), subtotal + serviceCharge);
  const total = Math.round((subtotal + serviceCharge - disc) * 100) / 100;
  const each = Math.ceil((total / split) * 100) / 100;
  const rounds = roundAbove(total);
  const cash = other !== null ? Number(other) || 0 : given !== null && rounds.includes(given) ? given : total;
  const change = Math.round((cash - total) * 100) / 100;
  const cooking = kitchenTickets.some(t => t.orderId === order.id && (t.status === "new" || t.status === "preparing"));
  const ready = lines.length > 0 && (method !== "cash" || change >= 0) && (method !== "due" || !!customer);

  const words = {
    service: isBn ? "Som ka" : "Service",
    discount: isBn ? "Teɛ" : "Discount",
  };
  const extras = [servicePct > 0 ? `${words.service} ${servicePct}%` : "", disc > 0 ? `−${formatTaka(disc)}` : ""].filter(Boolean).join(" ");

  const pay = () => {
    if (!ready) return;
    const sale = settleRestaurantOrder(order.id, {
      paymentMethod: method,
      discount: disc,
      serviceChargePct: servicePct,
      cashGiven: method === "cash" && change > 0 ? cash : undefined,
      ...(method === "due" ? { customer, customerPhone: customers.find(c => c.name === customer)?.phone } : {}),
    });
    if (sale) onPaid(sale);
  };
  const back = () => setPage("pay");
  const close = () => {
    back();
    onClose();
  };

  const done = (
    <button onClick={back} className={mainButton}>
      {isBn ? "Wie" : "Done"}
    </button>
  );

  if (page === "food")
    return (
      <PlainSheet open={open} isBn={isBn} onClose={close} onBack={back} title={orderLabel(order)}>
        {lines.map(l => (
          <Row
            key={l.lineId}
            item
            label={
              <>
                <span className="num text-ink/55">{tNum(l.qty)} ×</span> {l.name}
              </>
            }
          >
            {formatTaka(l.price * l.qty)}
          </Row>
        ))}
        {serviceCharge > 0 ? <Row label={`${words.service} ${servicePct}%`}>{formatTaka(serviceCharge)}</Row> : null}
        {disc > 0 ? <Row label={words.discount}>−{formatTaka(disc)}</Row> : null}
        <Row label={isBn ? "Ne nyinaa" : "Total"} sum end>
          {formatTaka(total)}
        </Row>
      </PlainSheet>
    );

  if (page === "extras")
    return (
      <PlainSheet open={open} isBn={isBn} onClose={close} onBack={back} title={`${words.service}, ${words.discount.toLowerCase()}`} footer={done}>
        <Part>{isBn ? "Som ka" : "Service charge"}</Part>
        <Words
          value={String(servicePct)}
          onChange={id => setServicePct(Number(id))}
          items={[...new Set([0, 5, 10, defaultServicePct])].sort((a, b) => a - b).map(v => ({ id: String(v), label: `${v}%` }))}
        />
        <Field label={words.discount} money value={discount} onChange={setDiscount} />
        <Row label={isBn ? "Ne nyinaa" : "Total"} sum end>
          {formatTaka(total)}
        </Row>
      </PlainSheet>
    );

  if (page === "split")
    return (
      <PlainSheet open={open} isBn={isBn} onClose={close} onBack={back} title={isBn ? "Kyɛ bill" : "Split"} footer={done}>
        <Hero label={isBn ? "Obiara" : "Each pays"}>{formatTaka(each)}</Hero>
        <Stack parts={Array.from({ length: split }, () => ({ value: 1 }))} />
        <div className="h-2" />
        <div className="flex items-center justify-between min-h-[47px] text-base sm:text-[15px]">
          <span className="text-ink/55">{isBn ? "Nnipa" : "People"}</span>
          <Stepper min={1} name={isBn ? "Nnipa" : "People"} value={String(split)} onChange={v => setSplit(Math.min(20, Math.max(1, Number(v) || 1)))} />
        </div>
      </PlainSheet>
    );

  return (
    <PlainSheet
      open={open}
      isBn={isBn}
      onClose={onClose}
      title={orderLabel(order)}
      footer={
        <button onClick={pay} disabled={!ready} className={mainButton}>
          {isBn ? "Tua" : "Pay"} · {formatTaka(total)}
        </button>
      }
      list={
        picking
          ? {
              title: isBn ? "Otɔfoɔ" : "Customer",
              value: customer,
              items: customers.map(c => ({ id: c.name, label: c.name, note: c.phone })),
              onPick: name => {
                setCustomer(name);
                setPicking(false);
              },
              onNew: name => {
                setCustomer(name);
                setPicking(false);
              },
            }
          : null
      }
      onPickClose={() => setPicking(false)}
    >
      <Row item label={isBn ? `Nneɛma ${tNum(count)}` : `${tNum(count)} ${count === 1 ? "item" : "items"}`} onClick={() => setPage("food")}>
        {formatTaka(subtotal)}
      </Row>
      <Words fit value={method} onChange={setMethod} items={PAY_WORDS.map(w => ({ id: w.id, label: isBn ? w.bn : w.en }))} />
      {method === "cash" ? (
        <>
          <TapHead left={isBn ? "Sika a wɔde maa" : "Cash given"} right={isBn ? "Nsesaeɛ" : "Change"} />
          {[total, ...rounds].map((n, i) => (
            <Tap
              key={i}
              label={formatTaka(n)}
              value={formatTaka(Math.round((n - total) * 100) / 100)}
              on={other === null && cash === n}
              onClick={() => {
                setGiven(i === 0 ? null : n);
                setOther(null);
              }}
            />
          ))}
          <OtherAmount
            label={isBn ? "Foforɔ" : "Other"}
            value={other ?? ""}
            onChange={setOther}
            on={other !== null}
            onOpen={() => setOther("")}
            result={!other ? "" : change < 0 ? (isBn ? `Aka ${formatTaka(-change)}` : `${formatTaka(-change)} short`) : formatTaka(change)}
          />
        </>
      ) : null}
      {method === "due" ? (
        <Row label={isBn ? "Otɔfoɔ" : "Customer"} onClick={() => setPicking(true)}>
          {customer}
        </Row>
      ) : null}
      <Pair
        left={extras || `${words.service}, ${words.discount.toLowerCase()}`}
        onLeft={() => setPage("extras")}
        right={split > 1 ? `${tNum(split)} × ${formatTaka(each)}` : isBn ? "Kyɛ bill" : "Split"}
        onRight={() => setPage("split")}
        end
      />
      {cooking ? <p className="pt-1.5 text-[13px] text-ink/55">{isBn ? "Aduane bi da so wɔ gyaadeɛ" : "Some food is still cooking"}</p> : null}
    </PlainSheet>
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
  const { menuItems, products, saveMenuItem, restaurantTables, setTableCount, settings, updateSettings, formatTaka } = useApp();
  const [editing, setEditing] = useState<Dish | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [tables, setTables] = useState(String(restaurantTables.length));
  const [service, setService] = useState(String(settings.serviceChargePct ?? 0));

  const plateCost = (m: Pick<MenuItem, "recipe">) => m.recipe.reduce((s, r) => s + r.qty * (products.find(p => p.id === r.productId)?.buyPrice || 0), 0);
  const categories = Array.from(new Set(menuItems.map(m => m.category)));
  const input = "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:flex gap-2">
        <button
          onClick={() => setEditing({ name: "", category: categories[0] || "Mains", price: 0, emoji: "🍽️", available: true, recipe: [] })}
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
                onClick={() => setEditing(m)}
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

      {editing && <DishSheet dish={editing} categories={categories} isBn={isBn} onClose={() => setEditing(null)} />}
    </div>
  );
}

type Dish = Omit<MenuItem, "id"> & { id?: number };

/** Emoji fields take one at a time: the one typed last. */
const lastEmoji = (text: string) => text.match(/\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*/gu)?.at(-1) || "";

/** A dish: what it sells for, and how much of that is cost and how much profit. */
function DishSheet({ dish, categories, isBn, onClose }: { dish: Dish; categories: string[]; isBn: boolean; onClose: () => void }) {
  const { products, saveMenuItem, deleteMenuItem, formatTaka, tNum } = useApp();
  const [name, setName] = useState(dish.name);
  const [emoji, setEmoji] = useState(dish.emoji || "🍽️");
  const [category, setCategory] = useState(dish.category);
  const [price, setPrice] = useState(rawAmount(dish.price));
  const [recipe, setRecipe] = useState(() => dish.recipe.map(r => ({ productId: r.productId, qty: String(r.qty) })));
  const [page, setPage] = useState<"dish" | "ingredients">("dish");
  const [picking, setPicking] = useState<"category" | "ingredient" | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isNew = dish.id === undefined;
  const used = recipe.filter(r => Number(r.qty) > 0);
  const costOf = (r: { productId: number; qty: string }) => (Number(r.qty) || 0) * (products.find(p => p.id === r.productId)?.buyPrice || 0);
  const cedis = (n: number) => formatTaka(Math.round(n * 100) / 100);
  const cost = used.reduce((sum, r) => sum + costOf(r), 0);
  const sells = Number(price) || 0;
  const profit = sells - cost;
  const canSave = !!name.trim() && sells > 0;

  const save = () => {
    if (!canSave) return;
    saveMenuItem({ ...dish, name: name.trim(), emoji: emoji || "🍽️", category, price: sells, recipe: used.map(r => ({ productId: r.productId, qty: Number(r.qty) })) });
    onClose();
  };
  const setQty = (productId: number, qty: string) => setRecipe(prev => prev.map(r => (r.productId === productId ? { ...r, qty } : r)));

  const list =
    picking === "category"
      ? {
          title: isBn ? "Nkyekyɛmu" : "Category",
          value: category,
          items: categories.map(c => ({ id: c, label: c })),
          onPick: (c: string) => {
            setCategory(c);
            setPicking(null);
          },
          onNew: (c: string) => {
            setCategory(c);
            setPicking(null);
          },
        }
      : picking === "ingredient"
        ? {
            title: isBn ? "Deɛ ɛkɔ mu" : "Ingredient",
            items: products
              .filter(p => p.type !== "service" && !recipe.some(r => r.productId === p.id))
              .map(p => ({ id: String(p.id), label: cleanProductName(p.name), value: formatTaka(p.buyPrice) })),
            onPick: (id: string) => {
              setRecipe(prev => [...prev, { productId: Number(id), qty: "0.1" }]);
              setPicking(null);
            },
          }
        : null;

  if (page === "ingredients")
    return (
      <PlainSheet
        isBn={isBn}
        onClose={onClose}
        onBack={() => {
          setRecipe(used);
          setPage("dish");
        }}
        title={isBn ? "Deɛ ɛkɔ mu" : "In one plate"}
        footer={
          <button
            onClick={() => {
              setRecipe(used);
              setPage("dish");
            }}
            className={mainButton}
          >
            {isBn ? "Wie" : "Done"}
          </button>
        }
        list={list}
        onPickClose={() => {
          setPicking(null);
          if (recipe.length === 0) setPage("dish");
        }}
      >
        {recipe.map(r => {
          const p = products.find(x => x.id === r.productId);
          const label = p ? cleanProductName(p.name) : "";
          return (
            <div key={r.productId} className="flex items-center gap-3 min-h-[60px] border-b border-nv-100 text-base sm:text-[15px] text-ink">
              <span className="flex-1 min-w-0 leading-5">
                <span className="block truncate">{label}</span>
                <span className="num block mt-0.5 text-[13px] text-ink/55 truncate">
                  {cedis(costOf(r))}
                  {p?.unit ? ` · ${p.unit}` : ""}
                </span>
              </span>
              <Stepper decimals={3} by={Number(r.qty) >= 1 ? 1 : 0.01} value={r.qty} onChange={qty => setQty(r.productId, qty)} name={label} />
            </div>
          );
        })}
        <button type="button" onClick={() => setPicking("ingredient")} className={`${greenLink} block w-full text-left min-h-[47px] border-b border-nv-100`}>
          + {isBn ? "Fa ka ho" : "Add ingredient"}
        </button>
        <Row label={isBn ? "Plate ka" : "Cost a plate"} sum end>
          {cedis(cost)}
        </Row>
      </PlainSheet>
    );

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isNew ? (isBn ? "Aduane foforɔ" : "New dish") : isBn ? "Sesa aduane" : "Edit dish"}
      footer={
        deleting ? (
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setDeleting(false)} className="h-12 rounded-xl border border-nv-200 text-ink text-[15px] font-medium cursor-pointer">
              {isBn ? "Gyae" : "Keep"}
            </button>
            <button
              onClick={() => {
                deleteMenuItem(dish.id!);
                onClose();
              }}
              className="h-12 rounded-xl bg-ink text-white text-[15px] font-medium cursor-pointer"
            >
              {isBn ? "Yi aduane yi" : "Delete dish"}
            </button>
          </div>
        ) : (
          <div className={isNew ? "" : "grid grid-cols-[48px_1fr] gap-2"}>
            {isNew ? null : (
              <button onClick={() => setDeleting(true)} aria-label={isBn ? "Yi" : "Delete"} className="h-12 rounded-xl flex items-center justify-center text-ink/55 hover:text-ink cursor-pointer">
                <Trash2 size={19} strokeWidth={1.7} />
              </button>
            )}
            <button onClick={save} disabled={!canSave} className={mainButton}>
              {isBn ? "Kora" : "Save dish"}
            </button>
          </div>
        )
      }
      list={list}
      onPickClose={() => setPicking(null)}
    >
      <Field
        label={isBn ? "Din" : "Name"}
        value={name}
        onChange={setName}
        placeholder="Jollof Rice & Chicken"
        autoFocus={isNew && canType()}
        after={
          <input
            aria-label="Icon"
            autoComplete="off"
            value={emoji}
            onFocus={e => e.target.select()}
            onChange={e => setEmoji(lastEmoji(e.target.value))}
            onBlur={() => setEmoji(emoji || dish.emoji || "🍽️")}
            className="w-8 p-0 border-0 bg-transparent text-center text-xl leading-none focus:outline-hidden focus:shadow-none!"
          />
        }
      />
      <Row label={isBn ? "Nkyekyɛmu" : "Category"} onClick={() => setPicking("category")}>
        {category}
      </Row>
      <HeroField label={isBn ? "Boɔ" : "Price"} value={price} onChange={setPrice} className="mt-2 mb-3" />
      {used.length > 0 ? (
        <>
          <Stack
            parts={[
              { value: sells > 0 ? Math.min(cost, sells) : cost, tone: "light" },
              { value: Math.max(0, profit), tone: "dark" },
            ]}
          />
          <div className="h-1.5" />
          <Row label={isBn ? "Mfasoɔ" : "Profit a plate"} dot="dark">
            {sells > 0 ? `${profit < 0 ? "−" : ""}${cedis(Math.abs(profit))}` : "—"}
          </Row>
          <Row label={isBn ? "Plate ka" : "Cost a plate"} dot="light">
            {cedis(cost)}
          </Row>
        </>
      ) : null}
      <Row
        label={isBn ? "Deɛ ɛkɔ mu" : "Ingredients"}
        onClick={() => {
          setPage("ingredients");
          if (recipe.length === 0) setPicking("ingredient");
        }}
        end
      >
        {used.length > 0 ? tNum(used.length) : <span className="text-ink/35">{isBn ? "Fa ka ho" : "Add"}</span>}
      </Row>
    </PlainSheet>
  );
}
