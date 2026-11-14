import { useState } from "react";
import { Search, Plus, Phone, MessageCircle, MessagesSquare, Check, ChevronRight, CalendarClock } from "lucide-react";
import { useApp, Supplier } from "../context/AppContext";
import BottomSheet from "../components/BottomSheet";
import { initialsOf, shortName } from "../utils/avatar";
import { toWhatsAppNumber } from "../utils/receiptPdf";
import { parseDateInput } from "../utils/erpCalculations";

interface SuppliersProps {
  lang: "en" | "bn";
  setScreen?: (s: string) => void;
  onBack?: () => void;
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

export default function Suppliers({ lang, setScreen }: SuppliersProps) {
  const { suppliers, purchases, addSupplier, recordSupplierPayment, accounts, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "owed" | "clear">("all");
  const [openId, setOpenId] = useState<number | null>(null);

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
  const owedCount = suppliers.filter(s => s.due > 0).length;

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

  return (
    <div className="p-3 sm:p-6 space-y-4 sm:space-y-5 pb-6 lg:pb-8">
      {/* Primary action */}
      <div className="flex sm:justify-end">
        <button
          onClick={openAdd}
          className="w-full sm:w-auto h-12 sm:h-10 px-5 flex items-center justify-center gap-2 bg-em-700 hover:bg-em-800 active:bg-em-900 text-white rounded-xl text-sm font-bold shadow-xs cursor-pointer transition-colors whitespace-nowrap"
        >
          <Plus size={18} /> {isBn ? "Agorɔfoɔ Foforɔ" : "Add Supplier"}
        </button>
      </div>

      {/* Summary — what you owe, what you've paid */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
        <div className="grid grid-cols-2 divide-x divide-nv-100">
          <button
            onClick={() => setFilter(filter === "owed" ? "all" : "owed")}
            className="p-4 sm:p-5 min-w-0 text-left flex flex-col justify-start hover:bg-nv-50 cursor-pointer"
          >
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Ka a wobɛtua" : "Payables"}</div>
            <div className={`num text-lg sm:text-xl font-medium tracking-tight mt-1 truncate ${totalDue > 0 ? "text-ink" : "text-em-700"}`}>{formatTaka(totalDue)}</div>
            <div className="flex items-center gap-3 text-xs text-ink/55 mt-1.5">
              <span className="whitespace-nowrap">
                {isBn ? "Wɔka" : "Unpaid"} <span className="num font-semibold text-ink">{tNum(owedCount)}</span>
              </span>
              <span className="whitespace-nowrap truncate">
                {isBn ? "Agorɔfoɔ" : "Suppliers"} <span className="num font-semibold text-ink">{tNum(suppliers.length)}</span>
              </span>
            </div>
          </button>
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Woatua dada" : "Paid"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(totalPaid)}</div>
            <div className="text-xs text-ink/55 mt-1.5 truncate">
              {isBn ? "Woatɔ" : "Bought"} <span className="num font-semibold text-ink">{formatTaka(totalBought)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Supplier list */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
        <div className="p-3 sm:p-4 space-y-3 border-b border-nv-100">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Agorɔfoɔ" : "Suppliers"}</h3>
            <div className="inline-flex items-center p-0.5 bg-nv-100 border border-nv-200 rounded-lg">
              {([
                { id: "all", label: "All", labelBn: "Nyinaa" },
                { id: "owed", label: "To pay", labelBn: "Aka" },
                { id: "clear", label: "Paid up", labelBn: "Wɔatua" },
              ] as const).map(f => (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  className={`px-3 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                    filter === f.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink font-medium"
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
              placeholder={isBn ? "Hwehwɛ din anaa fon nɔma..." : "Search name or phone"}
              className="w-full h-10 pl-10 pr-3 text-sm bg-nv-50 border border-nv-200 rounded-xl focus:bg-white focus:border-em-600 focus:outline-hidden"
            />
          </div>
        </div>

        <div className="divide-y divide-nv-100">
          {filtered.map(s => (
            <button
              key={s.id}
              onClick={() => setOpenId(s.id)}
              className="w-full px-4 py-3.5 flex items-center gap-3 text-left hover:bg-nv-50 active:bg-nv-50 cursor-pointer"
            >
              <div className={`w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0 bg-white border border-nv-200 text-ink/70`}>
                {initialsOf(s.name)}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-sm text-ink truncate">{shortName(isBn ? s.nameBn : s.name)}</div>
                <div className="text-xs text-ink/50 truncate mt-0.5">
                  {s.category}
                  <span className="hidden sm:inline"> · {s.contact}</span>
                </div>
              </div>
              <div className="text-right flex-shrink-0">
                {s.due > 0 ? (
                  <>
                    <div className="num text-sm font-bold text-ink">{formatTaka(s.due)}</div>
                    <div className="text-xs text-ink/50 mt-0.5">
                      {s.nextPayment && s.nextPayment !== "—" ? `${isBn ? "Tua ansa" : "Pay by"} ${s.nextPayment}` : isBn ? "aka" : "to pay"}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-sm font-semibold text-em-700">{isBn ? "Wɔatua" : "Paid up"}</div>
                    <div className="num text-xs text-ink/50 mt-0.5">{formatTaka(s.totalPurchases)}</div>
                  </>
                )}
              </div>
              <ChevronRight size={16} className="hidden sm:block text-ink/40 flex-shrink-0" />
            </button>
          ))}
          {filtered.length === 0 && <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Agorɔfoɔ biara nni hɔ." : "No suppliers here."}</div>}
        </div>
      </div>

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
        subtitle={isBn ? "Wɔn a wotɔ nneɛma fi wɔn hɔ" : "Who you buy your stock from"}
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
    </div>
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
      subtitle={`${supplier.category} · ${supplier.contact}`}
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
