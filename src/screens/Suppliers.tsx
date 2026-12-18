import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Search, Plus, Phone, MessageCircle, MessagesSquare, Check, ChevronRight, CalendarClock, X } from "lucide-react";
import { useApp, Supplier } from "../context/AppContext";
import BottomSheet from "../components/BottomSheet";
import PlainPage, { BarRow, Seg, plain } from "../components/PlainPage";
import { initialsOf, shortName } from "../utils/avatar";
import { toWhatsAppNumber } from "../utils/receiptPdf";
import { parseDateInput } from "../utils/erpCalculations";

interface SuppliersProps {
  lang: "en" | "bn";
  setScreen?: (s: string) => void;
  onBack?: () => void;
  /** Open this supplier's sheet straight away (from Home's "Pay" row). */
  focusId?: number;
}

const ORDER_STATUS: Record<string, { label: string; labelBn: string; text: string }> = {
  paid: { label: "Paid", labelBn: "Wɔatua", text: "text-em-700" },
  partial: { label: "Part paid", labelBn: "Wɔatua fa", text: "text-ink" },
  credit: { label: "Unpaid", labelBn: "Wɔntuaeɛ", text: "text-ink" },
};

const CATEGORIES = ["Food & FMCG", "Beverages", "Household", "Farm produce", "Other"];

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";

export default function Suppliers({ lang, setScreen, focusId }: SuppliersProps) {
  const { suppliers, purchases, addSupplier, recordSupplierPayment, accounts, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  // The phone app bar's slot for this page's own icons
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  useEffect(() => setBarEl(document.getElementById("mobile-bar-actions")), []);
  const [filter, setFilter] = useState<"all" | "owed" | "clear">("all");
  const [openId, setOpenId] = useState<number | null>(focusId ?? null);

  // Add supplier
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [openingDue, setOpeningDue] = useState("");
  const [payBy, setPayBy] = useState("");

  const q = search.toLowerCase();
  const filtered = suppliers
    .filter(s => (filter === "all" ? true : filter === "owed" ? s.due > 0 : s.due <= 0))
    .filter(s => s.name.toLowerCase().includes(q) || s.nameBn.toLowerCase().includes(q) || s.contact.replace(/\s/g, "").includes(q.replace(/\s/g, "")))
    .sort((a, b) => b.due - a.due);

  const totalDue = suppliers.reduce((s, sup) => s + sup.due, 0);
  const totalBought = suppliers.reduce((s, sup) => s + sup.totalPurchases, 0);
  const totalPaid = suppliers.reduce((s, sup) => s + sup.paid, 0);

  const openAdd = () => {
    setName("");
    setContact("");
    setCategory(CATEGORIES[0]);
    setOpeningDue("");
    setPayBy("");
    setShowAdd(true);
  };
  const canSave = name.trim().length > 1 && contact.replace(/\D/g, "").length >= 9;
  const saveSupplier = () => {
    if (!canSave) return;
    addSupplier({
      name: name.trim(),
      nameBn: name.trim(),
      contact: contact.trim(),
      category,
      due: Math.max(0, Number(openingDue) || 0),
      nextPayment: payBy ? parseDateInput(payBy).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "—",
    });
    setShowAdd(false);
  };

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
        autoFocus={searching}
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
            <button onClick={openAdd} aria-label={isBn ? "Agorɔfoɔ foforɔ" : "Add supplier"} className={iconBtn}>
              <Plus size={20} />
            </button>
          </>,
          barEl
        )}
      {searching ? <div className="lg:hidden">{searchField}</div> : null}
      <div className="hidden lg:flex items-center gap-3">
        <div className="flex-1">{searchField}</div>
        <button onClick={openAdd} className={`${plain.btn} w-auto! px-5`}>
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
          <div className={plain.section}>{isBn ? "Wɔatua" : "Paid up"}</div>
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
      {open && (
        <SupplierSheet
          key={`${open.id}-${open.due}`}
          supplier={open}
          isBn={isBn}
          orders={purchases.filter(p => p.supplier === open.name)}
          accounts={accounts}
          onClose={() => setOpenId(null)}
          onPay={(amount, account) => recordSupplierPayment(open.id, amount, account)}
          onChat={setScreen ? () => setScreen("messages") : undefined}
          formatTaka={formatTaka}
          tNum={tNum}
        />
      )}

      {/* ---------------- Add supplier ---------------- */}
      <BottomSheet
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title={isBn ? "Agorɔfoɔ foforɔ" : "New supplier"}
        footer={
          <div className="flex gap-2">
            <button
              onClick={() => setShowAdd(false)}
              className="h-12 px-5 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer"
            >
              {isBn ? "Gyae" : "Cancel"}
            </button>
            <button
              onClick={saveSupplier}
              disabled={!canSave}
              className="flex-1 h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              <Check size={18} /> {isBn ? "Kora" : "Save supplier"}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className={label}>{isBn ? "Adwumakuo din" : "Company or name"}</label>
            <input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Wilmar Africa Ltd" className={field} />
          </div>
          <div>
            <label className={label}>{isBn ? "Fon nɔma" : "Phone number"}</label>
            <input type="tel" inputMode="tel" value={contact} onChange={e => setContact(e.target.value)} placeholder="024 412 3456" className={`${field} num`} />
          </div>
          <div>
            <label className={label}>{isBn ? "Nneɛma a wɔtɔn" : "What they supply"}</label>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map(c => (
                <button
                  key={c}
                  onClick={() => setCategory(c)}
                  className={`h-9 px-3.5 rounded-full border text-xs font-semibold cursor-pointer ${
                    category === c ? "bg-em-50 border-em-500 text-em-800" : "bg-white border-nv-200 text-ink/70 hover:bg-nv-50"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className={label}>
                {isBn ? "Ka a wode wɔn" : "You already owe"} <span className="font-normal text-ink/40">({isBn ? "sɛ ɛwɔ hɔ" : "optional"})</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink/45">₵</span>
                <input type="number" min="0" step="any" value={openingDue} onChange={e => setOpeningDue(e.target.value)} placeholder="0" className={`${field} num pl-7`} />
              </div>
            </div>
            <div className="min-w-0">
              <label className={label}>{isBn ? "Tua ansa" : "Pay by"}</label>
              <input type="date" value={payBy} onChange={e => setPayBy(e.target.value)} className={field} />
            </div>
          </div>
        </div>
      </BottomSheet>
    </PlainPage>
  );
}

/** One supplier: call / WhatsApp, balance, their orders, and pay what you owe. */
function SupplierSheet({
  supplier,
  isBn,
  orders,
  accounts,
  onClose,
  onPay,
  onChat,
  formatTaka,
  tNum,
}: {
  supplier: Supplier;
  isBn: boolean;
  orders: Array<{ id: string; date: string; total: number; due: number; status: string; itemCount: number }>;
  accounts: Array<{ id: string; name: string; balance: number }>;
  onClose: () => void;
  onPay: (amount: number, accountId: string) => void;
  onChat?: () => void;
  formatTaka: (n: number) => string;
  tNum: (n: number | string) => string;
}) {
  const [amount, setAmount] = useState(String(supplier.due));
  const [account, setAccount] = useState(accounts[0]?.id || "cash");
  const pay = Math.min(supplier.due, Math.max(0, Number(amount) || 0));
  const paidPct = supplier.totalPurchases > 0 ? Math.min(100, (supplier.paid / supplier.totalPurchases) * 100) : 100;
  const wa = toWhatsAppNumber(supplier.contact);

  const action = "flex-1 h-11 rounded-xl border border-nv-200 bg-white hover:bg-nv-50 text-sm font-semibold text-ink flex items-center justify-center gap-1.5 cursor-pointer";

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={shortName(isBn ? supplier.nameBn : supplier.name)}
      footer={
        supplier.due > 0 ? (
          <button
            onClick={() => pay > 0 && onPay(pay, account)}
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
        {/* Contact */}
        <div className="flex gap-2">
          <a href={`tel:${supplier.contact.replace(/\s/g, "")}`} className={action}>
            <Phone size={16} /> {isBn ? "Frɛ" : "Call"}
          </a>
          {wa && (
            <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className={action}>
              <MessageCircle size={16} /> WhatsApp
            </a>
          )}
          {onChat && (
            <button onClick={onChat} className={action}>
              <MessagesSquare size={16} /> {isBn ? "Nkɔmbɔ" : "Chat"}
            </button>
          )}
        </div>

        {/* Balance */}
        <div className="rounded-2xl bg-nv-50 border border-nv-200 p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-ink/55">{isBn ? "Ka a wode wɔn" : "You owe"}</div>
              <div className={`num text-2xl font-extrabold ${supplier.due > 0 ? "text-ink" : "text-em-700"}`}>{formatTaka(supplier.due)}</div>
            </div>
            {supplier.due > 0 && supplier.nextPayment && supplier.nextPayment !== "—" && (
              <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-nv-200 text-xs font-semibold text-ink/70">
                <CalendarClock size={13} /> {isBn ? "Tua ansa" : "Pay by"} {supplier.nextPayment}
              </span>
            )}
          </div>
          <div className="h-2 rounded-full bg-white border border-nv-200 overflow-hidden">
            <div className="h-full rounded-full bg-em-600" style={{ width: `${paidPct}%` }} />
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-ink/60">
              {isBn ? "Woatua" : "Paid"} <span className="num font-semibold text-ink">{formatTaka(supplier.paid)}</span>
            </span>
            <span className="text-ink/60">
              {isBn ? "Woatɔ" : "Bought"} <span className="num font-semibold text-ink">{formatTaka(supplier.totalPurchases)}</span>
            </span>
          </div>
        </div>

        {/* Orders */}
        <div>
          <div className="text-xs font-semibold text-ink/70 mb-1.5">
            {orders.length > 0 ? `${isBn ? "Ntɔdeɛ" : "Orders"} ${tNum(orders.length)}` : isBn ? "Ntɔdeɛ" : "Orders"}
          </div>
          {orders.length === 0 ? (
            <p className="text-sm text-ink/50 py-3">{isBn ? "Wonntɔɔ biribiara fi wɔn hɔ nnya." : "No orders recorded yet."}</p>
          ) : (
            <div className="divide-y divide-nv-100">
              {orders.map(o => {
                const st = ORDER_STATUS[o.status] || ORDER_STATUS.paid;
                return (
                  <div key={o.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink">{o.date}</div>
                      <div className="text-xs text-ink/50">
                        {o.id} · {isBn ? "Nneɛma" : "Items"} {tNum(o.itemCount)}
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <div className="num text-sm font-bold text-ink">{formatTaka(o.total)}</div>
                      <div className={`num text-xs font-semibold ${st.text}`}>
                        {o.status === "partial" ? `${formatTaka(o.due)} ${isBn ? "aka" : "due"}` : isBn ? st.labelBn : st.label}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Pay */}
        {supplier.due > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-ink/70">{isBn ? "Tua ka no" : "Make a payment"}</div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="relative min-w-0">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink/45">₵</span>
                <input type="number" min="0" step="any" value={amount} onChange={e => setAmount(e.target.value)} className={`${field} num pl-7 font-bold`} />
              </div>
              <select value={account} onChange={e => setAccount(e.target.value)} className={`${field} min-w-0 cursor-pointer`}>
                {accounts.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            {orders.some(o => o.due > 0) && (
              <p className="text-[11px] text-ink/45">{isBn ? "Ɛbɛtua ntɔdeɛ a ɛkyɛ kan." : "Pays off the oldest unpaid orders first."}</p>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
