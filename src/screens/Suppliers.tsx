import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Search, Plus, X, ShoppingBasket, CupSoda, House, Sprout, Ellipsis } from "lucide-react";
import { useApp, Supplier } from "../context/AppContext";
import { useKept } from "../context/Trail";
import ContactRow from "../components/ContactRow";
import EditDelete from "../components/EditDelete";
import { shortDay } from "../components/DateRangeCalendar";
import PlainPage, { BarRow, ListRow, Seg, plain } from "../components/PlainPage";
import PlainSheet, { BigField, Ends, Field, Hero, Part, Question, Row, Stack, Steps, Tap, canType, mainButton, rawAmount } from "../components/SheetKit";
import { toast } from "../components/Toast";
import useAccountPick from "../components/useAccountPick";
import { initialsOf, shortName, tradingName } from "../utils/avatar";
import { dayWithoutYear } from "../utils/erpCalculations";
import { phoneFits } from "../utils/phoneCheck";

interface SuppliersProps {
  lang: "en" | "bn";
  setScreen?: (s: string) => void;
  onBack?: () => void;
  /** Open this supplier's sheet straight away (from Home's "Pay" row). */
  focusId?: number;
}

const ORDER_STATUS: Record<string, { label: string; labelBn: string }> = {
  paid: { label: "Paid", labelBn: "Wɔatua" },
  partial: { label: "Part paid", labelBn: "Wɔatua fa" },
  credit: { label: "Unpaid", labelBn: "Wɔntuaeɛ" },
};

const CATEGORIES = [
  { name: "Food & FMCG", icon: ShoppingBasket },
  { name: "Beverages", icon: CupSoda },
  { name: "Household", icon: House },
  { name: "Farm produce", icon: Sprout },
  { name: "Other", icon: Ellipsis },
];

/** The day a supplier is paid by, as it is kept. */
const payDay = (day: number | null) => (day === null ? "—" : new Date(day).toLocaleDateString("en-US", { month: "short", day: "numeric" }));

export default function Suppliers({ lang, setScreen, focusId }: SuppliersProps) {
  const { suppliers, purchases, recordSupplierPayment, deleteSupplier, askIfShort, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [search, setSearch] = useKept("suppliers.search", "");
  const [searching, setSearching] = useState(!!search);
  // The phone app bar's slot for this page's own icons
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  useEffect(() => setBarEl(document.getElementById("mobile-bar-actions")), []);
  const [filter, setFilter] = useKept<"all" | "owed" | "clear">("suppliers.filter", "all");
  const [openId, setOpenId] = useKept<number | null>("suppliers.open", focusId ?? null);

  const [showAdd, setShowAdd] = useState(false);
  /** The open supplier's name and number are being put right. */
  const [editing, setEditing] = useState(false);

  const q = search.toLowerCase();
  const filtered = suppliers
    .filter(s => (filter === "all" ? true : filter === "owed" ? s.due > 0 : s.due <= 0))
    .filter(s => s.name.toLowerCase().includes(q) || s.nameBn.toLowerCase().includes(q) || s.contact.replace(/\s/g, "").includes(q.replace(/\s/g, "")))
    .sort((a, b) => b.due - a.due);

  const totalDue = suppliers.reduce((s, sup) => s + sup.due, 0);
  const totalBought = suppliers.reduce((s, sup) => s + sup.totalPurchases, 0);
  const totalPaid = suppliers.reduce((s, sup) => s + sup.paid, 0);

  const open = suppliers.find(s => s.id === openId) || null;

  const owed = filtered.filter(x => x.due > 0);
  const paidUp = filtered.filter(x => x.due <= 0).sort((x, y) => y.totalPurchases - x.totalPurchases);
  // Bars compare each debt with the largest one
  const largestDue = Math.max(1, ...suppliers.map(x => x.due));

  const searchField = (
    <div className="relative">
      <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40" />
      <input
        value={search}
        onChange={e => setSearch(e.target.value)}
        type="text"
        autoFocus={searching && !search}
        aria-label={isBn ? "Hwehwɛ" : "Search"}
        placeholder={isBn ? "Hwehwɛ din anaa fon nɔma" : "Search name or phone"}
        className="w-full h-[46px] pl-10 pr-3 text-[15px] bg-white border border-nv-200 rounded-xl placeholder:text-ink/40 focus:border-ink focus:outline-hidden focus:shadow-none!"
      />
    </div>
  );
  const iconBtn = "w-10 h-10 rounded-full flex items-center justify-center text-ink hover:bg-nv-100 active:bg-nv-100 cursor-pointer";

  return (
    <PlainPage>
      {/* Search and Add live in the app bar on phones */}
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
            <button onClick={() => setShowAdd(true)} aria-label={isBn ? "Agorɔfoɔ foforɔ" : "Add supplier"} className={iconBtn}>
              <Plus size={20} />
            </button>
          </>,
          barEl
        )}
      {searching ? <div className="lg:hidden">{searchField}</div> : null}
      <div className="hidden lg:flex items-center gap-3">
        <div className="flex-1">{searchField}</div>
        <button onClick={() => setShowAdd(true)} className={`${plain.btn} w-auto! px-5`}>
          {isBn ? "Agorɔfoɔ foforɔ" : "Add supplier"}
        </button>
      </div>

      <Seg
        items={[
          { id: "all", label: isBn ? "Nyinaa" : "All" },
          { id: "owed", label: isBn ? "Aka" : "To pay" },
          { id: "clear", label: isBn ? "Wɔatua" : "Paid up" },
        ]}
        value={filter}
        onChange={setFilter}
      />

      {/* Everything bought: the part paid, and the part still owed */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <span className={plain.label}>{isBn ? "Nea wotɔeɛ" : "Bought"}</span>
          <span className={plain.mid}>{formatTaka(totalBought)}</span>
        </div>
        <div className="flex gap-0.5 h-1.5" aria-hidden>
          {totalPaid > 0 && <span className="rounded-full bg-em-700" style={{ flex: `${totalPaid} 0 0` }} />}
          {totalDue > 0 && <span className="rounded-full bg-em-300" style={{ flex: `${totalDue} 0 0` }} />}
          {totalPaid + totalDue <= 0 && <span className="flex-1 rounded-full bg-nv-100" />}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink/55">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-em-700" />
            {isBn ? "Wɔatua" : "Paid"} <span className="num">{formatTaka(totalPaid)}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-em-300" />
            {isBn ? "Ka" : "Payables"} <span className="num">{formatTaka(totalDue)}</span>
          </span>
        </div>
      </div>

      {filtered.length === 0 && <p className="py-8 text-center text-sm text-ink/55">{isBn ? "Agorɔfoɔ biara nni hɔ" : "No suppliers here"}</p>}

      {owed.length > 0 && (
        <>
          <div className={plain.section}>{isBn ? "Aka" : "To pay"}</div>
          <div className="flex flex-col gap-3 -mt-2">
            {owed.map(x => (
              <BarRow
                key={x.id}
                label={shortName(isBn ? x.nameBn : x.name)}
                value={formatTaka(x.due)}
                share={(x.due / largestDue) * 100}
                light
                onClick={() => setOpenId(x.id)}
              />
            ))}
          </div>
        </>
      )}

      {paidUp.length > 0 && (
        <>
          <div className={plain.section}>
            {isBn ? "Wɔatua" : "Paid up"}
            {/* Nothing is owed here: the amounts are what was bought from them */}
            <span className="font-normal">{isBn ? "Nea wotɔeɛ" : "Bought"}</span>
          </div>
          <div className={`${plain.list} -mt-2.5`}>
            {paidUp.map(x => (
              <button key={x.id} onClick={() => setOpenId(x.id)} className={`${plain.row} cursor-pointer`}>
                <span className="flex items-center gap-3 min-w-0">
                  <span className={plain.avatar}>{initialsOf(x.name)}</span>
                  <span className="min-w-0">
                    <span className="block truncate">{shortName(isBn ? x.nameBn : x.name)}</span>
                    <span className={`block truncate ${plain.sub}`}>{x.category}</span>
                  </span>
                </span>
                <span className="num font-medium flex-shrink-0">{formatTaka(x.totalPurchases)}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {/* ---------------- Supplier detail ---------------- */}
      {open && !editing && (
        <SupplierSheet
          key={`${open.id}-${open.due}`}
          supplier={open}
          isBn={isBn}
          orders={purchases.filter(p => p.supplier === open.name)}
          onClose={() => setOpenId(null)}
          onPay={(amount, account) =>
            askIfShort(account, amount, () => {
              recordSupplierPayment(open.id, amount, account);
              // Left open, the same button would at once offer the rest of the balance to a second tap
              setOpenId(null);
            })
          }
          onChat={setScreen ? () => setScreen("messages") : undefined}
          onEdit={() => setEditing(true)}
          onDelete={() => {
            if (deleteSupplier(open.id)) setOpenId(null);
          }}
          formatTaka={formatTaka}
          tNum={tNum}
        />
      )}

      {open && editing && (
        <EditSupplierSheet
          isBn={isBn}
          supplier={open}
          onBack={() => setEditing(false)}
          onClose={() => {
            setEditing(false);
            setOpenId(null);
          }}
        />
      )}

      {showAdd && <NewSupplierSheet isBn={isBn} onClose={() => setShowAdd(false)} />}
    </PlainPage>
  );
}

/** A new supplier, one question at a time: name, phone, what they sell, what you owe. */
function NewSupplierSheet({ isBn, onClose }: { isBn: boolean; onClose: () => void }) {
  const { addSupplier } = useApp();
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0].name);
  const [owe, setOwe] = useState("");
  const [payBy, setPayBy] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);

  const ready = step === 1 ? name.trim().length > 1 : step === 2 ? !!phone.trim() : true;
  const next = () => {
    if (!ready || (step === 2 && !phoneFits(phone, isBn))) return;
    if (step < 4) return setStep(step + 1);
    addSupplier({
      name: name.trim(),
      nameBn: name.trim(),
      contact: phone.trim(),
      category,
      due: Number(owe) || 0,
      nextPayment: payDay(payBy),
    });
    onClose();
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      onBack={step > 1 ? () => setStep(step - 1) : undefined}
      depth={step}
      title={(step > 1 && name.trim()) || (isBn ? "Agorɔfoɔ foforɔ" : "New supplier")}
      footer={
        <button onClick={next} disabled={!ready} className={mainButton}>
          {step < 4 ? (isBn ? "Toa so" : "Next") : isBn ? "Kora" : "Save supplier"}
        </button>
      }
      calendar={
        picking
          ? {
              title: isBn ? "Tua ansa" : "Pay by",
              day: payBy,
              min: Date.now(),
              onPick: day => {
                setPayBy(day);
                setPicking(false);
              },
              onClear:
                payBy === null
                  ? undefined
                  : () => {
                      setPayBy(null);
                      setPicking(false);
                    },
            }
          : null
      }
      onPickClose={() => setPicking(false)}
    >
      <Steps at={step} of={4} />
      {step === 1 ? (
        <>
          <Question>{isBn ? "Adwumakuo din" : "Company or name"}</Question>
          <BigField name={isBn ? "Adwumakuo din" : "Company or name"} value={name} onChange={setName} placeholder="Wilmar Africa Ltd" autoFocus onEnter={next} />
        </>
      ) : step === 2 ? (
        <>
          <Question>{isBn ? "Fon nɔma" : "Phone number"}</Question>
          <BigField name={isBn ? "Fon nɔma" : "Phone number"} type="tel" value={phone} onChange={setPhone} placeholder="024 412 3456" autoFocus onEnter={next} />
        </>
      ) : step === 3 ? (
        <>
          <Question>{isBn ? "Nneɛma a wɔtɔn" : "What do they sell?"}</Question>
          {CATEGORIES.map((c, i) => (
            <Tap key={c.name} label={c.name} icon={c.icon} on={category === c.name} end={i === CATEGORIES.length - 1} onClick={() => setCategory(c.name)} />
          ))}
        </>
      ) : (
        <>
          <Question>{isBn ? "Ka a wode wɔn" : "Do you owe them?"}</Question>
          <Field label={isBn ? "Sika dodoɔ" : "You owe"} money value={owe} onChange={setOwe} autoFocus={canType()} />
          <Row label={isBn ? "Tua ansa" : "Pay by"} onClick={() => setPicking(true)} end>
            {payBy === null ? <span className="text-ink/35">{isBn ? "Paw da" : "Pick a day"}</span> : shortDay(payBy)}
          </Row>
        </>
      )}
    </PlainSheet>
  );
}

/** Puts a supplier right: name, phone, what they sell, and the day they are paid by. */
function EditSupplierSheet({ supplier, isBn, onBack, onClose }: { supplier: Supplier; isBn: boolean; onBack: () => void; onClose: () => void }) {
  const { suppliers, updateSupplier } = useApp();
  const [name, setName] = useState(supplier.name);
  const [phone, setPhone] = useState(supplier.contact);
  const [category, setCategory] = useState(supplier.category);
  const [payBy, setPayBy] = useState(supplier.nextPayment);
  const [picking, setPicking] = useState<"category" | "day" | null>(null);
  const day = dayWithoutYear(payBy, Date.now(), false);
  const canSave = name.trim().length > 1 && !!phone.trim();

  const save = () => {
    if (!canSave || !phoneFits(phone, isBn)) return;
    const now = { name: name.trim(), contact: phone.trim(), category, nextPayment: payBy };
    // Purchases find their supplier by name, so no two may share one
    if (suppliers.some(s => s.id !== supplier.id && s.name.toLowerCase() === now.name.toLowerCase())) {
      toast({ type: "warning", lead: tradingName(now.name), title: isBn ? "wɔ hɔ dada" : "is already listed" });
      return;
    }
    updateSupplier(supplier.id, now.name === supplier.name ? now : { ...now, nameBn: now.name });
    onClose();
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      onBack={onBack}
      title={isBn ? "Sesa agorɔfoɔ" : "Edit supplier"}
      footer={
        <button onClick={save} disabled={!canSave} className={mainButton}>
          {isBn ? "Kora" : "Save supplier"}
        </button>
      }
      list={
        picking === "category"
          ? {
              title: isBn ? "Nneɛma a wɔtɔn" : "They sell",
              value: category,
              items: CATEGORIES.map(c => ({ id: c.name, label: c.name, icon: c.icon })),
              onPick: id => {
                setCategory(id);
                setPicking(null);
              },
            }
          : null
      }
      calendar={
        picking === "day"
          ? {
              title: isBn ? "Tua ansa" : "Pay by",
              day: isNaN(day) ? null : day,
              onPick: d => {
                setPayBy(payDay(d));
                setPicking(null);
              },
              onClear: isNaN(day)
                ? undefined
                : () => {
                    setPayBy(payDay(null));
                    setPicking(null);
                  },
            }
          : null
      }
      onPickClose={() => setPicking(null)}
    >
      <Field label={isBn ? "Din" : "Name"} value={name} onChange={setName} placeholder="Wilmar Africa Ltd" />
      <Field label={isBn ? "Fon" : "Phone"} type="tel" value={phone} onChange={setPhone} placeholder="024 412 3456" />
      <Row label={isBn ? "Nneɛma a wɔtɔn" : "They sell"} onClick={() => setPicking("category")}>
        {category}
      </Row>
      <Row label={isBn ? "Tua ansa" : "Pay by"} onClick={() => setPicking("day")} end>
        {isNaN(day) ? <span className="text-ink/35">{isBn ? "Paw da" : "Pick a day"}</span> : payBy}
      </Row>
    </PlainSheet>
  );
}

interface SupplierSheetProps {
  supplier: Supplier;
  isBn: boolean;
  orders: Array<{ id: string; date: string; total: number; due: number; status: string; itemCount: number }>;
  onClose: () => void;
  onPay: (amount: number, accountId: string) => void;
  onChat?: () => void;
  onEdit: () => void;
  onDelete: () => void;
  formatTaka: (n: number) => string;
  tNum: (n: number | string) => string;
}

/** One supplier: call / WhatsApp, balance, their orders, and pay what you owe. */
function SupplierSheet({ supplier, isBn, orders, onClose, onPay, onChat, onEdit, onDelete, formatTaka, tNum }: SupplierSheetProps) {
  const [amount, setAmount] = useState(rawAmount(supplier.due));
  const from = useAccountPick(isBn ? "Tua fi" : "From");
  const owed = supplier.due > 0;
  const pay = Math.min(supplier.due, Number(amount) || 0);

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={shortName(isBn ? supplier.nameBn : supplier.name)}
      footer={
        owed ? (
          <button onClick={() => onPay(pay, from.accountId)} disabled={pay <= 0} className={mainButton}>
            {isBn ? "Tua" : "Pay"} · {formatTaka(pay)}
          </button>
        ) : undefined
      }
      list={from.list}
      onPickClose={from.close}
    >
      <ContactRow isBn={isBn} phone={supplier.contact} ways={["call", "whatsapp", "chat"]} onChat={onChat} />
      <div className="h-4" />
      <Hero
        label={isBn ? "Ka a wode wɔn" : "You owe"}
        right={
          owed && supplier.nextPayment && supplier.nextPayment !== "—" ? (
            <span className="num">
              {isBn ? "Tua ansa" : "Pay by"} {supplier.nextPayment}
            </span>
          ) : null
        }
      >
        {formatTaka(supplier.due)}
      </Hero>
      <Stack parts={[{ value: supplier.paid }, { value: supplier.due, tone: "light" }]} height={8} />
      <Ends left={`${isBn ? "Woatua" : "Paid"} ${formatTaka(supplier.paid)}`} right={`${isBn ? "Woatɔ" : "Bought"} ${formatTaka(supplier.totalPurchases)}`} />

      <div className="pt-2" />
      <Part>
        {isBn ? "Ntɔdeɛ" : "Orders"} {orders.length > 0 ? <span className="num">{tNum(orders.length)}</span> : null}
      </Part>
      {orders.length === 0 ? <p className="py-3 text-sm text-ink/55">{isBn ? "Wonntɔɔ biribiara fi wɔn hɔ nnya." : "No orders recorded yet."}</p> : null}
      {orders.map(o => {
        const st = ORDER_STATUS[o.status] || ORDER_STATUS.paid;
        return (
          <ListRow
            key={o.id}
            tight
            name={o.date}
            sub={`${o.id} · ${isBn ? "Nneɛma" : "Items"} ${tNum(o.itemCount)}`}
            value={formatTaka(o.total)}
            valueSub={o.status === "partial" ? `${formatTaka(o.due)} ${isBn ? "aka" : "due"}` : isBn ? st.labelBn : st.label}
          />
        );
      })}

      {owed ? (
        <>
          <Part>{isBn ? "Tua ka no" : "Make a payment"}</Part>
          <Field label={isBn ? "Sika dodoɔ" : "Amount"} money value={amount} onChange={setAmount} />
          {from.accountLine()}
        </>
      ) : null}

      <div className="pt-2">
        <EditDelete isBn={isBn} what="supplier" whatBn="agorɔfoɔ" onEdit={onEdit} onDelete={onDelete} />
      </div>
    </PlainSheet>
  );
}
