import { useState } from "react";
import { Phone, Check, ChevronRight } from "lucide-react";
import { useApp, isReturn, CourierParcel } from "../context/AppContext";
import { returnMarks } from "../utils/returns";
import { useKept } from "../context/Trail";
import BottomSheet from "../components/BottomSheet";
import PlainPage, { Seg, plain } from "../components/PlainPage";
import PlainSheet, { BareInput, Field, PersonLine, Row, Words, mainButton, rawAmount } from "../components/SheetKit";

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

export default function DeliveryAggregator({ lang }: DeliveryAggregatorProps) {
  const { courierParcels, updateParcelStatus, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [filter, setFilter] = useKept<"active" | "delivered" | "returned" | "all">("delivery.filter", "active");
  const [openId, setOpenId] = useState<string | null>(null);

  const [showBook, setShowBook] = useState(false);

  const isActive = (p: CourierParcel) => p.status !== "delivered" && p.status !== "returned";
  const active = courierParcels.filter(isActive);
  const delivered = courierParcels.filter(p => p.status === "delivered");
  const returned = courierParcels.filter(p => p.status === "returned");
  // Cash the couriers still have to bring in — returned parcels bring nothing
  const codToCollect = active.reduce((s, p) => s + p.codAmount, 0);

  const list = filter === "all" ? courierParcels : filter === "active" ? active : filter === "delivered" ? delivered : returned;

  const open = courierParcels.find(p => p.id === openId) || null;
  const statusTone = (st: Status) => (st === "delivered" ? "text-em-700" : st === "returned" ? "text-ink" : "text-ink/55");

  return (
    <PlainPage
      footer={
        <button onClick={() => setShowBook(true)} className={plain.btn}>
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

      {showBook && (
        <BookParcelSheet
          isBn={isBn}
          onClose={() => setShowBook(false)}
          onBooked={() => {
            setShowBook(false);
            setFilter("active");
          }}
        />
      )}
    </PlainPage>
  );
}

/** A parcel to send, drawn as its route: from the shop, by a courier, to the customer. */
function BookParcelSheet({ isBn, onClose, onBooked }: { isBn: boolean; onClose: () => void; onBooked: () => void }) {
  const { bookCourierParcel, sales, customers, settings, formatTaka } = useApp();
  const marks = returnMarks(sales);
  const [saleId, setSaleId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [destination, setDestination] = useState("");
  const [courier, setCourier] = useState<Courier>("steadfast");
  const [zoneId, setZoneId] = useState<Zone>("accra");
  const [cash, setCash] = useState("");
  const [picking, setPicking] = useState<"sale" | "area" | null>(null);

  const sale = sales.find(x => x.id === saleId) || null;
  const zone = ZONES.find(z => z.id === zoneId) || ZONES[0];
  const canBook = name.trim().length > 1 && phone.replace(/\D/g, "").length >= 9 && destination.trim().length > 1;

  /** A sale brings its customer along, with the address when it is on file, and what is still to be paid. */
  const pickSale = (id: string) => {
    setSaleId(id);
    setPicking(null);
    const s = sales.find(x => x.id === id);
    if (!s) return;
    const known = customers.find(c => c.name === s.customer);
    setName(s.customer);
    setPhone(s.customerPhone || known?.phone || phone);
    if (known?.address && !destination.trim()) setDestination(known.address);
    setCash(rawAmount(s.due));
  };

  const book = () => {
    if (!canBook) return;
    bookCourierParcel({
      customerName: name.trim(),
      customerPhone: phone.trim(),
      destination: destination.trim(),
      courier,
      codAmount: Number(cash) || 0,
      deliveryFee: zone.fee,
      invoiceNo: sale?.invoiceNo || "—",
    });
    onBooked();
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Kora parcel" : "Book a parcel"}
      footer={
        <button onClick={book} disabled={!canBook} className={mainButton}>
          {isBn ? "Kora" : "Book"} · {formatTaka(zone.fee)}
        </button>
      }
      list={
        picking === "sale"
          ? {
              title: isBn ? "Tɔn" : "Sale",
              value: saleId || undefined,
              items: sales.filter(s => !isReturn(s) && !marks.has(s.id)).slice(0, 25).map(s => ({ id: s.id, label: s.customer, note: s.invoiceNo, value: formatTaka(s.grandTotal) })),
              onPick: pickSale,
            }
          : picking === "area"
          ? {
              title: isBn ? "Mmeaeɛ" : "Area",
              value: zone.id,
              items: ZONES.map(z => ({ id: z.id, label: z.label, value: formatTaka(z.fee) })),
              onPick: id => {
                setZoneId(id as Zone);
                setPicking(null);
              },
            }
          : null
      }
      onPickClose={() => setPicking(null)}
    >
      <div className="grid grid-cols-[11px_1fr] gap-x-5 text-base sm:text-[15px] text-ink">
        <span className="flex flex-col items-center py-[18px]" aria-hidden>
          <span className="w-[11px] h-[11px] rounded-full bg-em-700" />
          <span className="flex-1 w-0.5 my-0.5 bg-em-700" />
          <span className="w-[11px] h-[11px] rounded-full border-2 border-em-700" />
        </span>
        <div className="min-w-0">
          <div className="h-[47px] flex items-center">
            <span className="truncate">{settings.shopName}</span>
          </div>
          <button type="button" onClick={() => setPicking("area")} className="flex items-center justify-between gap-3 w-full h-[47px] text-left cursor-pointer">
            <span className="text-sm text-ink/55 truncate">
              {courierName(courier)} · {zone.label}
            </span>
            <span className="num flex items-center gap-1.5 flex-shrink-0">
              {formatTaka(zone.fee)}
              <ChevronRight size={16} strokeWidth={1.8} className="text-ink/35" aria-hidden />
            </span>
          </button>
          <div className="h-[47px] flex border-b border-transparent focus-within:border-em-700 focus-within:shadow-[0_1px_0_0_var(--color-em-700)]">
            <BareInput value={destination} onChange={setDestination} name={isBn ? "Kɔ he" : "Deliver to"} className="flex-1" />
          </div>
        </div>
      </div>
      <Words fit value={courier} onChange={setCourier} items={COURIERS.map(c => ({ id: c.id, label: c.name }))} />
      <Row label={isBn ? "Tɔn" : "Sale"} onClick={() => setPicking("sale")}>
        {sale ? sale.invoiceNo : <span className="text-ink/35">{isBn ? "Fa ka ho" : "Add"}</span>}
      </Row>
      <PersonLine
        name={name}
        phone={phone}
        onName={setName}
        onPhone={setPhone}
        namePlaceholder={isBn ? "Otɔfoɔ" : "Customer"}
        phonePlaceholder={isBn ? "Fon" : "Phone"}
      />
      <Field label={isBn ? "Sika a kɔmafoɔ no bɛgye" : "Cash to collect"} value={cash} onChange={setCash} money end />
    </PlainSheet>
  );
}
