import { useState } from "react";
import { Plus, Phone, Check, ChevronRight } from "lucide-react";
import { useApp, CourierParcel } from "../context/AppContext";
import BottomSheet from "../components/BottomSheet";
import PlainPage, { Seg, plain } from "../components/PlainPage";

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
    <PlainPage
      footer={
        <button onClick={openBook} className={plain.btn}>
          {isBn ? "Kora parcel" : "Book a parcel"}
        </button>
      }
    >
      <Seg
        items={(
          [
            { id: "active", label: isBn ? "Ɛrekɔ" : "Active", n: active.length },
            { id: "delivered", label: isBn ? "Aduru" : "Delivered", n: delivered.length },
            { id: "returned", label: isBn ? "Asan" : "Returned", n: returned.length },
            { id: "all", label: isBn ? "Nyinaa" : "All", n: courierParcels.length },
          ] as const
        ).map(f => ({
          id: f.id,
          label: (
            <>
              {f.label} <span className="num">{tNum(f.n)}</span>
            </>
          ),
        }))}
        value={filter}
        onChange={setFilter}
      />

      {/* Cash the couriers still have to bring in */}
      <div className="flex items-baseline justify-between gap-3">
        <span className={plain.label}>{isBn ? "Sika a ɛbɛba" : "To collect"}</span>
        <span className={plain.mid}>{formatTaka(codToCollect)}</span>
      </div>

      {list.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink/55">{isBn ? "Parcel biara nni hɔ" : "No parcels here"}</p>
      ) : (
        <>
          {/* The four stops every parcel passes */}
          <div className="grid grid-cols-4 gap-[3px] text-[11px] text-ink/55 text-center">
            {STEPS.map(st => (
              <span key={st} className="truncate">
                {isBn ? STATUS_LABEL[st].bn : STATUS_LABEL[st].en}
              </span>
            ))}
          </div>
          <div className="flex flex-col gap-[18px]">
            {list.map(p => {
              const reached = STEPS.indexOf(p.status); // -1 when returned
              return (
                <button key={p.id} onClick={() => setOpenId(p.id)} className="block w-full text-left cursor-pointer">
                  <span className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="min-w-0 truncate text-ink">{p.customerName}</span>
                    <span className="num font-medium text-ink flex-shrink-0">{p.codAmount > 0 ? formatTaka(p.codAmount) : isBn ? "Wɔatua" : "Prepaid"}</span>
                  </span>
                  <span className="grid grid-cols-4 gap-[3px] mt-1.5" aria-hidden>
                    {STEPS.map((st, i) => (
                      <span key={st} className={`h-1.5 rounded-full ${i <= reached ? "bg-em-700" : "bg-nv-100"}`} />
                    ))}
                  </span>
                  <span className={`block text-[13px] mt-[5px] ${statusTone(p.status)}`}>{isBn ? STATUS_LABEL[p.status].bn : STATUS_LABEL[p.status].en}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* ---------------- One parcel ---------------- */}
      <BottomSheet
        open={!!open}
        onClose={() => setOpenId(null)}
        title={open?.customerName || ""}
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
            <div className="grid grid-cols-4 gap-2">
              {COURIERS.map(c => (
                <button
                  key={c.id}
                  onClick={() => setCourier(c.id)}
                  className={`h-9 rounded-xl border text-xs cursor-pointer ${courier === c.id ? "border-em-600 bg-em-50 text-ink font-medium" : "border-nv-200 bg-white text-ink/70"}`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={label}>{isBn ? "Mmeaeɛ" : "Area"}</label>
            <div className="grid grid-cols-3 gap-2">
              {ZONES.map(z => (
                <button
                  key={z.id}
                  onClick={() => setZone(z.id)}
                  className={`h-11 rounded-xl border text-xs cursor-pointer leading-tight ${zone === z.id ? "border-em-600 bg-em-50 text-ink font-medium" : "border-nv-200 bg-white text-ink/70"}`}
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
    </PlainPage>
  );
}
