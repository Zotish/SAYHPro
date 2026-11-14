import { useState } from "react";
import { Plus, Phone, Check, ChevronRight } from "lucide-react";
import { useApp, CourierParcel } from "../context/AppContext";
import BottomSheet from "../components/BottomSheet";

interface DeliveryAggregatorProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

type Courier = CourierParcel["courier"];
type Status = CourierParcel["status"];
type Zone = "accra" | "greater" | "upcountry";

// Ids match the courier values stored on each parcel.
const COURIERS: Array<{ id: Courier; name: string }> = [
  { id: "steadfast", name: "Yango" },
  { id: "pathao", name: "Bolt" },
  { id: "redx", name: "Glovo" },
  { id: "ecourier", name: "Swift" },
];
const courierName = (id: string) => COURIERS.find(c => c.id === id)?.name ?? id;

const ZONES: Array<{ id: Zone; label: string; fee: number }> = [
  { id: "accra", label: "Accra", fee: 20 },
  { id: "greater", label: "Greater Accra", fee: 30 },
  { id: "upcountry", label: "Upcountry", fee: 45 },
];

const STEPS: Status[] = ["booked", "picked_up", "in_transit", "delivered"];
const STATUS_LABEL: Record<Status, { en: string; bn: string }> = {
  booked: { en: "Booked", bn: "Wɔakora" },
  picked_up: { en: "Picked up", bn: "Wɔafa" },
  in_transit: { en: "On the way", bn: "Ɛrekɔ" },
  delivered: { en: "Delivered", bn: "Aduru" },
  returned: { en: "Returned", bn: "Asan aba" },
};
const NEXT_ACTION: Partial<Record<Status, { en: string; bn: string }>> = {
  booked: { en: "Mark picked up", bn: "Wɔafa" },
  picked_up: { en: "Mark on the way", bn: "Ɛrekɔ" },
  in_transit: { en: "Mark delivered", bn: "Aduru" },
};

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";

export default function DeliveryAggregator({ lang }: DeliveryAggregatorProps) {
  const { courierParcels, bookCourierParcel, updateParcelStatus, sales, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [filter, setFilter] = useState<"active" | "delivered" | "returned" | "all">("active");
  const [openId, setOpenId] = useState<string | null>(null);

  // Book a parcel
  const [showBook, setShowBook] = useState(false);
  const [saleId, setSaleId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [destination, setDestination] = useState("");
  const [courier, setCourier] = useState<Courier>("steadfast");
  const [zone, setZone] = useState<Zone>("accra");
  const [codAmount, setCodAmount] = useState("");
  const fee = ZONES.find(z => z.id === zone)!.fee;

  const isActive = (p: CourierParcel) => p.status !== "delivered" && p.status !== "returned";
  const active = courierParcels.filter(isActive);
  const delivered = courierParcels.filter(p => p.status === "delivered");
  const returned = courierParcels.filter(p => p.status === "returned");
  // Cash the couriers still have to bring in — returned parcels bring nothing
  const codToCollect = active.reduce((s, p) => s + p.codAmount, 0);

  const list = filter === "all" ? courierParcels : filter === "active" ? active : filter === "delivered" ? delivered : returned;

  const recentSales = sales.slice(0, 25);
  const openBook = () => {
    setSaleId("");
    setCustomerName("");
    setCustomerPhone("");
    setDestination("");
    setCourier("steadfast");
    setZone("accra");
    setCodAmount("");
    setShowBook(true);
  };
  const pickSale = (id: string) => {
    setSaleId(id);
    const s = sales.find(x => x.id === id);
    if (!s) return;
    setCustomerName(s.customer);
    if (s.customerPhone) setCustomerPhone(s.customerPhone);
    setCodAmount(s.due > 0 ? String(s.due) : "0");
  };
  const canBook = customerName.trim().length > 1 && customerPhone.replace(/\D/g, "").length >= 9 && destination.trim().length > 1;
  const book = () => {
    if (!canBook) return;
    const s = sales.find(x => x.id === saleId);
    bookCourierParcel({
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      destination: destination.trim(),
      courier,
      codAmount: Math.max(0, Number(codAmount) || 0),
      deliveryFee: fee,
      invoiceNo: s?.invoiceNo || "—",
    });
    setShowBook(false);
    setFilter("active");
  };

  const open = courierParcels.find(p => p.id === openId) || null;
  const statusTone = (st: Status) => (st === "delivered" ? "text-em-700" : st === "returned" ? "text-ink" : "text-ink/55");

  return (
    <div className="p-3 sm:p-6 space-y-4 sm:space-y-5 pb-6 lg:pb-8">
      {/* Primary action */}
      <div className="flex sm:justify-end">
        <button
          onClick={openBook}
          className="w-full sm:w-auto h-12 sm:h-10 px-5 flex items-center justify-center gap-2 bg-em-700 hover:bg-em-800 active:bg-em-900 text-white rounded-xl text-sm font-bold cursor-pointer transition-colors whitespace-nowrap"
        >
          <Plus size={18} /> {isBn ? "Kora parcel" : "Book a parcel"}
        </button>
      </div>

      {/* Summary — parcel counts show on the filter below */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
        <div className="grid grid-cols-2 divide-x divide-nv-100">
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Sika a ɛbɛba" : "To collect"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(codToCollect)}</div>
          </div>
          <button onClick={() => setFilter("active")} className="p-4 sm:p-5 min-w-0 text-left hover:bg-nv-50 cursor-pointer">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Ɛrekɔ" : "On the way"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1">{tNum(active.length)}</div>
          </button>
        </div>
      </div>

      {/* Filter — full width, equal parts, with counts */}
      <div className="grid grid-cols-4 p-0.5 bg-nv-100 border border-nv-200 rounded-lg">
        {([
          { id: "active", label: isBn ? "Ɛrekɔ" : "Active", n: active.length },
          { id: "delivered", label: isBn ? "Aduru" : "Delivered", n: delivered.length },
          { id: "returned", label: isBn ? "Asan" : "Returned", n: returned.length },
          { id: "all", label: isBn ? "Nyinaa" : "All", n: courierParcels.length },
        ] as const).map(f => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`px-1 py-1.5 rounded-md text-xs text-center whitespace-nowrap cursor-pointer ${
              filter === f.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink font-medium"
            }`}
          >
            {f.label} <span className="num text-ink/50">{tNum(f.n)}</span>
          </button>
        ))}
      </div>

      {/* Parcels */}
      <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
        <div className="divide-y divide-nv-100">
          {list.map(p => (
            <button key={p.id} onClick={() => setOpenId(p.id)} className="w-full px-4 py-3.5 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-ink truncate">{p.customerName}</div>
                <div className="text-xs text-ink/50 truncate mt-0.5">
                  {p.destination} · {courierName(p.courier)}
                </div>
              </div>
              <div className="text-right flex-shrink-0">
                <div className="num text-sm font-bold text-ink">{p.codAmount > 0 ? formatTaka(p.codAmount) : isBn ? "Wɔatua" : "Prepaid"}</div>
                <div className={`text-xs mt-0.5 ${statusTone(p.status)}`}>{isBn ? STATUS_LABEL[p.status].bn : STATUS_LABEL[p.status].en}</div>
              </div>
              <ChevronRight size={16} className="hidden sm:block text-ink/25 flex-shrink-0" />
            </button>
          ))}
          {list.length === 0 && <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Parcel biara nni hɔ." : "No parcels here."}</div>}
        </div>
      </div>

      {/* ---------------- One parcel ---------------- */}
      <BottomSheet
        open={!!open}
        onClose={() => setOpenId(null)}
        title={open?.customerName || ""}
        subtitle={open ? `${open.trackingCode} · ${courierName(open.courier)}` : ""}
        footer={
          open && NEXT_ACTION[open.status] ? (
            <div className="flex gap-2">
              <button
                onClick={() => updateParcelStatus(open.id, "returned")}
                className="h-12 px-4 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer"
              >
                {isBn ? "Asan aba" : "Returned"}
              </button>
              <button
                onClick={() => updateParcelStatus(open.id, STEPS[STEPS.indexOf(open.status) + 1])}
                className="flex-1 h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Check size={18} /> {isBn ? NEXT_ACTION[open.status]!.bn : NEXT_ACTION[open.status]!.en}
              </button>
            </div>
          ) : (
            <button onClick={() => setOpenId(null)} className="w-full h-11 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer">
              {isBn ? "To mu" : "Close"}
            </button>
          )
        }
      >
        {open && (
          <div className="space-y-5">
            {/* Progress */}
            {open.status === "returned" ? (
              <div className="rounded-xl bg-em-50 border border-em-100 px-3.5 py-3 text-sm text-ink">
                {isBn ? "Parcel no asan aba. Sika biara mmaeɛ." : "This parcel came back — no cash was collected."}
              </div>
            ) : (
              <div>
                <div className="grid grid-cols-4 gap-1.5">
                  {STEPS.map((st, i) => (
                    <div key={st} className={`h-1.5 rounded-full ${i <= STEPS.indexOf(open.status) ? "bg-em-600" : "bg-nv-200"}`} />
                  ))}
                </div>
                <div className="grid grid-cols-4 gap-1.5 mt-1.5">
                  {STEPS.map((st, i) => (
                    <span key={st} className={`text-[11px] ${i <= STEPS.indexOf(open.status) ? "text-ink font-medium" : "text-ink/40"}`}>
                      {isBn ? STATUS_LABEL[st].bn : STATUS_LABEL[st].en}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="divide-y divide-nv-100 border-y border-nv-100">
              {[
                [isBn ? "Kɔ" : "Deliver to", open.destination],
                [isBn ? "Sika a wɔbɛgye (COD)" : "Cash to collect", open.codAmount > 0 ? formatTaka(open.codAmount) : isBn ? "Wɔatua dada" : "Prepaid"],
                [isBn ? "Delivery ka" : "Delivery fee", formatTaka(open.deliveryFee)],
                [isBn ? "Invois" : "Invoice", open.invoiceNo],
                [isBn ? "Da" : "Booked", open.date],
              ].map(([k, v]) => (
                <div key={k} className="py-2.5 flex items-baseline justify-between gap-3">
                  <span className="text-sm text-ink/55">{k}</span>
                  <span className="text-sm font-medium text-ink text-right">{v}</span>
                </div>
              ))}
            </div>

            <a
              href={`tel:${open.customerPhone.replace(/\s/g, "")}`}
              className="w-full h-11 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 flex items-center justify-center gap-1.5"
            >
              <Phone size={16} /> {isBn ? "Frɛ" : "Call"} {open.customerPhone}
            </a>
          </div>
        )}
      </BottomSheet>

      {/* ---------------- Book a parcel ---------------- */}
      <BottomSheet
        open={showBook}
        onClose={() => setShowBook(false)}
        title={isBn ? "Kora parcel" : "Book a parcel"}
        footer={
          <div className="flex gap-2">
            <button onClick={() => setShowBook(false)} className="h-12 px-5 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer">
              {isBn ? "Gyae" : "Cancel"}
            </button>
            <button
              onClick={book}
              disabled={!canBook}
              className="flex-1 h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              <Check size={18} /> {isBn ? "Kora" : "Book"} · {courierName(courier)} · <span className="num">{formatTaka(fee)}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className={label}>
              {isBn ? "Fi tɔn bi mu" : "From a sale"} <span className="font-normal text-ink/40">({isBn ? "sɛ ɛwɔ hɔ" : "optional"})</span>
            </label>
            <select value={saleId} onChange={e => pickSale(e.target.value)} className={`${field} cursor-pointer`}>
              <option value="">{isBn ? "Paw tɔn" : "Choose a sale to fill in details"}</option>
              {recentSales.map(s => (
                <option key={s.id} value={s.id}>
                  {s.invoiceNo} · {s.customer} · {formatTaka(s.grandTotal)}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className={label}>{isBn ? "Otɔfoɔ" : "Customer"}</label>
              <input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="e.g. Ama Serwaa" className={field} />
            </div>
            <div className="min-w-0">
              <label className={label}>{isBn ? "Fon" : "Phone"}</label>
              <input type="tel" inputMode="tel" value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} placeholder="024 412 3456" className={`${field} num`} />
            </div>
          </div>
          <div>
            <label className={label}>{isBn ? "Kɔ he" : "Deliver to"}</label>
            <input value={destination} onChange={e => setDestination(e.target.value)} placeholder="e.g. East Legon, Accra" className={field} />
          </div>
          <div>
            <label className={label}>{isBn ? "Kɔmafoɔ" : "Courier"}</label>
            <div className="grid grid-cols-4 gap-1 p-1 bg-nv-100 rounded-xl">
              {COURIERS.map(c => (
                <button
                  key={c.id}
                  onClick={() => setCourier(c.id)}
                  className={`h-9 rounded-lg text-xs cursor-pointer ${courier === c.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink/70 font-medium"}`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={label}>{isBn ? "Mmeaeɛ" : "Area"}</label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-nv-100 rounded-xl">
              {ZONES.map(z => (
                <button
                  key={z.id}
                  onClick={() => setZone(z.id)}
                  className={`h-11 rounded-lg text-xs cursor-pointer leading-tight ${zone === z.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink/70 font-medium"}`}
                >
                  {z.label}
                  <span className="block num text-[11px] text-ink/50 font-medium">{formatTaka(z.fee)}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={label}>
              {isBn ? "Sika a kɔmafoɔ no bɛgye (COD)" : "Cash the courier collects (COD)"} <span className="font-normal text-ink/40">({isBn ? "0 sɛ wɔatua" : "0 if prepaid"})</span>
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink/45">₵</span>
              <input type="number" min="0" step="any" value={codAmount} onChange={e => setCodAmount(e.target.value)} placeholder="0" className={`${field} num pl-7`} />
            </div>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
