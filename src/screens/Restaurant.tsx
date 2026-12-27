import { useEffect, useState } from "react";
import { Plus, X, Send, Trash2, Printer } from "lucide-react";
import { useApp, AddOn, MenuItem, OrderLine, RestaurantOrder, KitchenStatus, Sale, cleanProductName } from "../context/AppContext";
import { useBack, useKept } from "../context/Trail";
import { addOnsKey, addOnsPrice, addOnsText, setsOf } from "../utils/addOns";
import { recordTime, startOfDay } from "../utils/erpCalculations";
import { usePrintedPages } from "../utils/printPages";
import { printKitchenTicket } from "../utils/tickets";
import AddOnPages, { AddOnTaps, addOnsLine } from "../components/AddOns";
import PlainPage, { HeadBar, ListRow, UTabs, counted, plain } from "../components/PlainPage";
import PlainSheet, { BareInput, Field, Hero, HeroField, MainButton, OtherAmount, Pair, Part, Row, Stack, Stepper, Tap, TapHead, Words, canType, greenLink, mainButton, rawAmount, type Need } from "../components/SheetKit";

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

export default function Restaurant({ lang, setScreen }: RestaurantProps) {
  const { menuItems, restaurantTables, restaurantOrders, kitchenTickets, sales, settings, formatTaka, tNum, openRestaurantOrder, setTicketStatus } = useApp();
  const isBn = lang === "bn";
  const [tab, setTab] = useKept<Tab>("restaurant.tab", "tables");
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  // The order disappears once paid, so the "paid" screen lives here, not in the panel
  const [paidSale, setPaidSale] = useState<Sale | null>(null);
  const [, setTick] = useState(0);
  usePrintedPages();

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

  const newOrder = (look: string) =>
    (["takeaway", "delivery"] as const).map(t => (
      <button key={t} onClick={() => openFor(t)} className={look}>
        <Plus size={16} strokeWidth={1.8} className="text-em-700" /> {t === "takeaway" ? "Takeaway" : "Delivery"}
      </button>
    ));

  return (
    <PlainPage bar={tab === "tables" ? newOrder(plain.headSide) : null}>
      {/* Summary — the cooking count shows on the Kitchen tab */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { l: isBn ? "Ɛnnɛ tɔn" : "Today's sales", v: formatTaka(Math.round(todayTotal)) },
          { l: isBn ? "Order a abue" : "Open orders", v: tNum(restaurantOrders.length) },
          { l: isBn ? "Pon a nnipa wɔ so" : "Busy tables", v: `${tNum(busyTables)}/${tNum(restaurantTables.length)}` },
        ].map(c => (
          <div key={c.l} className="min-w-0">
            <div className={`${plain.label} truncate`}>{c.l}</div>
            <div className={`${plain.mid} mt-0.5 truncate`}>{c.v}</div>
          </div>
        ))}
      </div>

      <UTabs
        fit
        value={tab}
        onChange={setTab}
        items={[
          { id: "tables", label: isBn ? "Pon" : "Tables" },
          { id: "kitchen", label: inKitchen ? counted(isBn ? "Gyaadeɛ" : "Kitchen", tNum(inKitchen)) : isBn ? "Gyaadeɛ" : "Kitchen" },
          { id: "menu", label: isBn ? "Aduane" : "Menu" },
        ]}
      />

      {tab === "tables" && (
        <>
          <div className="flex gap-2.5 lg:hidden">{newOrder(`${plain.side} flex-1`)}</div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
            {restaurantTables.map(t => {
              const order = restaurantOrders.find(o => o.tableId === t.id);
              const ks = order ? kitchenState(order.id) : null;
              return (
                <button
                  key={t.id}
                  onClick={() => (order ? setActiveOrderId(order.id) : openFor("dine-in", t.id))}
                  className={`p-3.5 rounded-xl border bg-white text-left cursor-pointer min-h-[92px] flex flex-col justify-between ${order ? "border-em-700" : "border-nv-200"}`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[15px] text-ink">{t.name}</span>
                    <span className="num text-[13px] text-ink/55 whitespace-nowrap">
                      {isBn ? "Nnipa" : "Seats"} {tNum(t.seats)}
                    </span>
                  </div>
                  {order ? (
                    <div>
                      <div className="num text-[15px] font-medium text-ink">{formatTaka(lineTotal(order.lines))}</div>
                      <div className={`num text-[13px] leading-[18px] truncate ${ks === "ready" ? "text-em-700 font-medium" : "text-ink/55"}`}>
                        {tNum(minutesSince(order.createdAt))} min · {stateText(ks)}
                      </div>
                    </div>
                  ) : (
                    <span className="text-[13px] text-ink/55">{isBn ? "Ɛda mpan" : "Free"}</span>
                  )}
                </button>
              );
            })}
          </div>

          {otherOrders.length > 0 && (
            <section className="flex flex-col gap-1.5">
              <h2 className={plain.section}>Takeaway & delivery</h2>
              <div className={`${plain.list} lg:grid lg:grid-cols-2 lg:gap-x-10`}>
                {otherOrders.map(o => {
                  const ks = kitchenState(o.id);
                  const n = o.lines.reduce((sum, l) => sum + l.qty, 0);
                  return (
                    <ListRow
                      key={o.id}
                      leads
                      name={orderLabel(o)}
                      sub={
                        <span className={ks === "ready" ? "text-em-700 font-medium" : ""}>
                          {isBn ? `Nneɛma ${tNum(n)}` : `${tNum(n)} ${n === 1 ? "item" : "items"}`} · {tNum(minutesSince(o.createdAt))} min · {stateText(ks)}
                        </span>
                      }
                      value={formatTaka(lineTotal(o.lines))}
                      onClick={() => setActiveOrderId(o.id)}
                    />
                  );
                })}
              </div>
            </section>
          )}
        </>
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

      {paidSale ? (
        <PlainSheet
          isBn={isBn}
          onClose={() => setPaidSale(null)}
          title={isBn ? "Wɔatua" : "Paid"}
          footer={
            <div className="flex gap-2.5">
              <button onClick={() => setPaidSale(null)} className={`${plain.side} flex-1`}>
                {isBn ? "Wie" : "Done"}
              </button>
              <button
                onClick={() => {
                  setPaidSale(null);
                  setScreen("invoice");
                }}
                className={`${mainButton} flex-1`}
              >
                {isBn ? "Hwɛ rasiid" : "Receipt"}
              </button>
            </div>
          }
        >
          <Hero label={tNum(paidSale.invoiceNo)} end>
            {formatTaka(paidSale.grandTotal)}
          </Hero>
        </PlainSheet>
      ) : null}
    </PlainPage>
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
  const { updateOrderLines, sendOrderToKitchen, cancelRestaurantOrder, addOnSets, formatTaka, tNum } = useApp();
  const [billing, setBilling] = useState(false);
  /** The dish whose add-ons are being chosen. */
  const [asked, setAsked] = useState<{ dish: MenuItem; chosen: AddOn[] } | null>(null);
  const [category, setCategory] = useState("All");
  useBack(1, onClose);

  const lines = order.lines;
  const categories = ["All", ...Array.from(new Set(menuItems.map(m => m.category)))];
  const visible = menuItems.filter(m => category === "All" || m.category === category);
  const unsentCount = lines.filter(l => !l.sent).reduce((s, l) => s + l.qty, 0);
  const subtotal = lineTotal(lines);
  const qtyOf = (m: MenuItem) => lines.filter(l => l.menuItemId === m.id).reduce((s, l) => s + l.qty, 0);

  const setLines = (next: OrderLine[]) => updateOrderLines(order.id, next);
  const addDish = (m: MenuItem, chosen: AddOn[] = []) => {
    const existing = lines.find(l => addOnsKey(l.menuItemId, l.addOns) === addOnsKey(m.id, chosen) && !l.sent && !l.note);
    if (existing) setLines(lines.map(l => (l.lineId === existing.lineId ? { ...l, qty: l.qty + 1 } : l)));
    else {
      const price = Math.round((m.price + addOnsPrice(chosen)) * 100) / 100;
      setLines([...lines, { lineId: `L-${Date.now()}-${m.id}`, menuItemId: m.id, name: m.name, price, qty: 1, sent: false, ...(chosen.length ? { addOns: chosen } : {}) }]);
    }
  };
  const setQty = (lineId: string, qty: number) => setLines(lines.map(l => (l.lineId === lineId ? { ...l, qty } : l)).filter(l => l.qty > 0));
  const setNote = (lineId: string, note: string) => setLines(lines.map(l => (l.lineId === lineId ? { ...l, note } : l)));

  const canCancel = !lines.some(l => l.sent);

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-xs flex items-stretch sm:items-center justify-center sm:p-4">
      <div className="bg-white w-full sm:max-w-5xl sm:rounded-2xl shadow-2xl flex flex-col h-[100dvh] sm:h-auto sm:max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="px-5 pt-[env(safe-area-inset-top)] flex items-center gap-2 flex-shrink-0">
          <div className="flex-1 min-w-0 min-h-14 flex flex-col justify-center">
            <h2 className="font-display font-semibold text-[17px] leading-6 text-ink truncate">{orderLabel(order)}</h2>
            <div className="num text-[13px] leading-[18px] text-ink/55">
              #{tNum(order.ticketNo)} · {tNum(minutesSince(order.createdAt))} min
            </div>
          </div>
          {canCancel && (
            <button
              onClick={() => {
                cancelRestaurantOrder(order.id);
                onClose();
              }}
              className="h-10 px-2 text-sm text-ink/70 hover:text-ink whitespace-nowrap cursor-pointer"
            >
              {isBn ? "Gyae order" : "Cancel order"}
            </button>
          )}
          <button onClick={onClose} className="w-9 h-9 -mr-2 rounded-full hover:bg-nv-100 flex items-center justify-center text-ink cursor-pointer" aria-label="Close">
            <X size={22} strokeWidth={1.6} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-hidden flex flex-col md:flex-row">
          {/* Menu */}
          <div className="flex-1 min-h-0 overflow-y-auto md:border-r border-nv-100">
            <div className="sticky top-0 bg-white overflow-x-auto no-scrollbar z-10">
              <UTabs
                fit
                className="min-w-max px-5 pt-2"
                items={categories.map(c => ({ id: c, label: c === "All" ? (isBn ? "Nyinaa" : "All") : c }))}
                value={category}
                onChange={setCategory}
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 px-5 py-3.5">
              {visible.map(m => {
                const q = qtyOf(m);
                return (
                  <button
                    key={m.id}
                    disabled={!m.available}
                    onClick={() => (setsOf(m, addOnSets).length ? setAsked({ dish: m, chosen: [] }) : addDish(m))}
                    className={`relative rounded-xl border px-3 py-2.5 text-left disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${q > 0 ? "border-em-700" : "border-nv-200"}`}
                  >
                    {q > 0 && <span className="absolute top-2.5 right-3 num text-[13px] font-medium text-em-700">{tNum(q)}</span>}
                    <div className="text-[15px] leading-5 text-ink line-clamp-2 pr-5">{m.name}</div>
                    <div className="num text-[13px] text-ink/55 mt-0.5">{m.available ? formatTaka(m.price) : isBn ? "Asa" : "Sold out"}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ticket */}
          <div className="md:w-80 flex flex-col max-h-[46dvh] md:max-h-none border-t md:border-t-0 border-nv-200 flex-shrink-0 md:flex-shrink bg-white">
            <div className="flex-1 min-h-0 overflow-y-auto px-5">
              {lines.length === 0 ? (
                <p className="text-sm text-ink/55 text-center py-6 md:py-10">{isBn ? "Paw aduane fi menu no so" : "Tap dishes to add them"}</p>
              ) : (
                lines.map(l => (
                  <div key={l.lineId} className="py-2 border-b border-nv-100 text-[15px] text-ink">
                    <div className="flex items-center gap-3">
                      <span className="flex-1 min-w-0 truncate">{l.name}</span>
                      <span className="num flex-shrink-0">{formatTaka(l.price * l.qty)}</span>
                      {l.sent ? (
                        <span className="num min-w-[78px] text-right text-[13px] text-ink/55 whitespace-nowrap">
                          {tNum(l.qty)} · {isBn ? "wɔ gyaadeɛ" : "sent"}
                        </span>
                      ) : (
                        <Stepper value={String(l.qty)} onChange={v => setQty(l.lineId, Number(v) || 0)} name={l.name} max={99} />
                      )}
                    </div>
                    {l.addOns?.length ? <div className="text-[13px] leading-[18px] text-ink/55">{addOnsText(l.addOns)}</div> : null}
                    {!l.sent ? (
                      <BareInput
                        value={l.note || ""}
                        onChange={v => setNote(l.lineId, v)}
                        name={isBn ? "Nkyerɛkyerɛmu" : "Add a note"}
                        className="block w-full h-7 text-[13px]!"
                      />
                    ) : (
                      l.note && <div className="text-[13px] text-ink/55">{l.note}</div>
                    )}
                  </div>
                ))
              )}
            </div>
            <div data-foot className="px-5 pt-1 pb-[max(1rem,env(safe-area-inset-bottom))] flex-shrink-0">
              <div>
                <Row label={isBn ? "Nyinaa" : "Subtotal"} sum end>
                  {formatTaka(subtotal)}
                </Row>
                <div className="flex gap-2.5 pt-1.5">
                  <button disabled={unsentCount === 0} onClick={() => sendOrderToKitchen(order.id)} className={`${plain.side} flex-1 disabled:opacity-40 disabled:cursor-default`}>
                    <Send size={16} strokeWidth={1.8} className="text-em-700" /> {isBn ? "Kɔ gyaadeɛ" : "Send"}
                    {unsentCount > 0 && <span className="num text-ink/55">{tNum(unsentCount)}</span>}
                  </button>
                  <MainButton isBn={isBn} onClick={() => setBilling(true)} need={lines.length === 0 && { say: isBn ? "Paw aduane fi menu no so" : "Tap dishes to add them" }} className="flex-1">
                    {isBn ? "Bill" : "Bill & pay"}
                  </MainButton>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <BillSheet open={billing} order={order} isBn={isBn} defaultServicePct={defaultServicePct} onClose={() => setBilling(false)} onPaid={onPaid} />
      {asked ? (
        <PlainSheet
          isBn={isBn}
          onClose={() => setAsked(null)}
          title={asked.dish.name}
          footer={
            <button
              onClick={() => {
                addDish(asked.dish, asked.chosen);
                setAsked(null);
              }}
              className={mainButton}
            >
              {isBn ? "Fa ka ho" : "Add"} · {formatTaka(asked.dish.price + addOnsPrice(asked.chosen))}
            </button>
          }
        >
          <AddOnTaps sets={setsOf(asked.dish, addOnSets)} chosen={asked.chosen} onChange={chosen => setAsked({ ...asked, chosen })} />
        </PlainSheet>
      ) : null}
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
  const need: Need =
    method === "cash" && change < 0 ? { say: isBn ? `Aka ${formatTaka(-change)}` : `${formatTaka(-change)} short`, at: isBn ? "Foforɔ" : "Other" }
    : method === "due" && !customer && (isBn ? "Otɔfoɔ" : "Customer");

  const words = {
    service: isBn ? "Som ka" : "Service",
    discount: isBn ? "Teɛ" : "Discount",
  };
  const extras = [servicePct > 0 ? `${words.service} ${servicePct}%` : "", disc > 0 ? `−${formatTaka(disc)}` : ""].filter(Boolean).join(" ");

  const pay = () => {
    if (need || !lines.length) return;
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
        <MainButton isBn={isBn} onClick={pay} need={need}>
          {isBn ? "Tua" : "Pay"} · {formatTaka(total)}
        </MainButton>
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

  if (kitchenTickets.every(t => t.status === "served"))
    return <p className="py-14 text-center text-[15px] text-ink/55">{isBn ? "Tekiti biara nni gyaadeɛ" : "Nothing cooking right now"}</p>;

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
      {COLS.map(col => {
        const tickets = kitchenTickets.filter(t => t.status === col.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        return (
          <section key={col.id} className={`flex flex-col gap-2.5 ${tickets.length === 0 ? "hidden md:flex" : ""}`}>
            <h2 className={plain.section}>
              {isBn ? col.labelBn : col.label}
              <span className="num font-normal">{tNum(tickets.length)}</span>
            </h2>
            {tickets.map(t => {
              const mins = minutesSince(t.createdAt);
              const late = mins >= 20 && col.id !== "ready";
              return (
                <div key={t.id} className="rounded-xl border border-nv-200 p-3.5 flex flex-col gap-3 text-[15px] text-ink">
                  <div className="flex items-center gap-1">
                    <span className="flex-1 min-w-0 font-medium truncate">{t.label}</span>
                    <span className={`num text-[13px] whitespace-nowrap ${late ? "text-ink font-medium" : "text-ink/55"}`}>{tNum(mins)} min</span>
                    <button onClick={() => printKitchenTicket(t)} aria-label={`${isBn ? "Tintim" : "Print"}: ${t.label}`} className="w-9 h-9 -my-2 -mr-2 flex items-center justify-center text-ink/55 hover:text-ink cursor-pointer">
                      <Printer size={17} strokeWidth={1.7} />
                    </button>
                  </div>
                  <div className="space-y-1">
                    {t.items.map((i, idx) => (
                      <div key={idx} className="flex gap-2">
                        <span className="num text-ink/55 flex-shrink-0">{tNum(i.qty)} ×</span>
                        <span className="min-w-0">
                          {i.name}
                          {i.note && <span className="block text-[13px] text-ink/55">{i.note}</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                  <button onClick={() => onStatus(t.id, col.next)} className={`${col.id === "ready" ? mainButton : plain.side} h-11!`}>
                    {isBn ? col.actionBn : col.action}
                  </button>
                </div>
              );
            })}
          </section>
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

  const addDish = (look: string) => (
    <button onClick={() => setEditing({ name: "", category: categories[0] || "Mains", price: 0, available: true, recipe: [] })} className={look}>
      {isBn ? "Aduane foforɔ" : "Add dish"}
    </button>
  );
  const setUp = (look: string) => (
    <button
      onClick={() => {
        setTables(String(restaurantTables.length));
        setService(String(settings.serviceChargePct ?? 0));
        setShowSetup(true);
      }}
      className={look}
    >
      {isBn ? "Pon & som ka" : "Tables & service"}
    </button>
  );

  return (
    <>
      <HeadBar>
        {setUp(plain.headSide)}
        {addDish(plain.headMain)}
      </HeadBar>
      <div className="flex gap-2.5 lg:hidden">
        {addDish(`${mainButton} flex-1`)}
        {setUp(`${plain.side} flex-1`)}
      </div>

      <div className={`${plain.list} lg:grid lg:grid-cols-2 lg:gap-x-10`}>
        {menuItems.map(m => {
          const cost = plateCost(m);
          const margin = m.price > 0 && m.recipe.length > 0 ? ((m.price - cost) / m.price) * 100 : null;
          return (
            <ListRow
              key={m.id}
              name={<span className={m.available ? "" : "text-ink/55"}>{m.name}</span>}
              sub={`${m.category}${margin !== null ? ` · ${margin.toFixed(0)}% ${isBn ? "mfasoɔ" : "margin"}` : ""}`}
              value={<span className={m.available ? "" : "text-ink/55"}>{formatTaka(m.price)}</span>}
              valueSub={m.available ? undefined : isBn ? "Asa" : "Sold out"}
              onClick={() => setEditing(m)}
              action={
                <button
                  role="switch"
                  aria-checked={m.available}
                  aria-label={isBn ? "Ɛwɔ hɔ" : "Available"}
                  onClick={() => saveMenuItem({ ...m, available: !m.available })}
                  className={`relative w-11 h-6 rounded-full flex-shrink-0 cursor-pointer transition-colors ${m.available ? "bg-em-600" : "bg-nv-300"}`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${m.available ? "translate-x-5" : ""}`} />
                </button>
              }
            />
          );
        })}
      </div>
      {menuItems.length === 0 && <p className="py-10 text-center text-[15px] text-ink/55">{isBn ? "Aduane biara nni hɔ" : "No dishes yet"}</p>}

      {/* Setup */}
      <PlainSheet
        open={showSetup}
        isBn={isBn}
        onClose={() => setShowSetup(false)}
        title={isBn ? "Pon & som ka" : "Tables & service charge"}
        footer={
          <button
            onClick={() => {
              const n = Math.max(1, Math.min(40, Math.round(Number(tables)) || 1));
              if (n !== restaurantTables.length) setTableCount(n);
              const pct = Math.max(0, Math.min(30, Number(service) || 0));
              if (pct !== (settings.serviceChargePct ?? 0)) updateSettings({ serviceChargePct: pct });
              setShowSetup(false);
            }}
            className={mainButton}
          >
            {isBn ? "Kora" : "Save"}
          </button>
        }
      >
        <Field label={isBn ? "Pon dodoɔ" : "Tables"} count value={tables} onChange={setTables} />
        <Field label={isBn ? "Som ka (%)" : "Service charge (%)"} count value={service} onChange={setService} end />
      </PlainSheet>

      {editing && <DishSheet dish={editing} categories={categories} isBn={isBn} onClose={() => setEditing(null)} />}
    </>
  );
}

type Dish = Omit<MenuItem, "id"> & { id?: number };

/** A dish: what it sells for, and how much of that is cost and how much profit. */
function DishSheet({ dish, categories, isBn, onClose }: { dish: Dish; categories: string[]; isBn: boolean; onClose: () => void }) {
  const { products, addOnSets, saveMenuItem, deleteMenuItem, formatTaka, tNum } = useApp();
  const [name, setName] = useState(dish.name);
  const [category, setCategory] = useState(dish.category);
  const [price, setPrice] = useState(rawAmount(dish.price));
  const [recipe, setRecipe] = useState(() => dish.recipe.map(r => ({ productId: r.productId, qty: String(r.qty) })));
  const [addOns, setAddOns] = useState(dish.addOns || []);
  const [page, setPage] = useState<"dish" | "ingredients" | "add-ons">("dish");
  const [picking, setPicking] = useState<"category" | "ingredient" | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isNew = dish.id === undefined;
  const used = recipe.filter(r => Number(r.qty) > 0);
  const costOf = (r: { productId: number; qty: string }) => (Number(r.qty) || 0) * (products.find(p => p.id === r.productId)?.buyPrice || 0);
  const cedis = (n: number) => formatTaka(Math.round(n * 100) / 100);
  const cost = used.reduce((sum, r) => sum + costOf(r), 0);
  const sells = Number(price) || 0;
  const profit = sells - cost;
  const need = !name.trim() ? (isBn ? "Din" : "Name") : sells <= 0 && (isBn ? "Boɔ" : "Price");

  const save = () => {
    if (need) return;
    saveMenuItem({ ...dish, name: name.trim(), category, price: sells, recipe: used.map(r => ({ productId: r.productId, qty: Number(r.qty) })), addOns: addOns.length ? addOns : undefined });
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

  if (page === "add-ons") return <AddOnPages isBn={isBn} depth={2} value={addOns} onChange={setAddOns} onBack={() => setPage("dish")} onClose={onClose} />;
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
            <button onClick={() => setDeleting(false)} className={plain.side}>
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
            <MainButton isBn={isBn} onClick={save} need={need}>
              {isBn ? "Kora" : "Save dish"}
            </MainButton>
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
      >
        {used.length > 0 ? tNum(used.length) : <span className="text-ink/35">{isBn ? "Fa ka ho" : "Add"}</span>}
      </Row>
      <Row label="Add-ons" onClick={() => setPage("add-ons")} end>
        {addOnsLine(addOns, addOnSets) || <span className="text-ink/35">{isBn ? "Fa ka ho" : "Add"}</span>}
      </Row>
    </PlainSheet>
  );
}
