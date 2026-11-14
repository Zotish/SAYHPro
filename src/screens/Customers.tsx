import { useState } from "react";
import { Search, Plus, Phone, MessageCircle, MessagesSquare, Check, ChevronRight, Trash2 } from "lucide-react";
import { useApp, Customer, Sale } from "../context/AppContext";
import BottomSheet from "../components/BottomSheet";
import { initialsOf } from "../utils/avatar";
import { toWhatsAppNumber } from "../utils/receiptPdf";

interface CustomersProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";

export default function Customers({ lang, setScreen }: CustomersProps) {
  const { customers, sales, addCustomer, deleteCustomer, recordCustomerPayment, accounts, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "owe" | "vip">("all");
  const [openId, setOpenId] = useState<number | null>(null);

  // Add customer
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [openingDue, setOpeningDue] = useState("");

  const q = search.toLowerCase().replace(/\s/g, "");
  const filtered = customers
    .filter(c => (filter === "all" ? true : filter === "owe" ? c.due > 0 : c.status === "vip"))
    .filter(c => c.name.toLowerCase().replace(/\s/g, "").includes(q) || c.phone.replace(/\s/g, "").includes(q))
    .sort((a, b) => b.due - a.due || b.totalPurchases - a.totalPurchases);

  const totalDue = customers.reduce((s, c) => s + c.due, 0);
  const totalBought = customers.reduce((s, c) => s + c.totalPurchases, 0);
  const owingCount = customers.filter(c => c.due > 0).length;

  const openAdd = () => {
    setName("");
    setPhone("");
    setAddress("");
    setOpeningDue("");
    setShowAdd(true);
  };
  const canSave = name.trim().length > 1 && phone.replace(/\D/g, "").length >= 9;
  const saveCustomer = () => {
    if (!canSave) return;
    const due = Math.max(0, Number(openingDue) || 0);
    addCustomer({ name: name.trim(), nameBn: name.trim(), phone: phone.trim(), address: address.trim(), due, status: due > 0 ? "due" : "new" });
    setShowAdd(false);
  };

  const open = customers.find(c => c.id === openId) || null;

  return (
    <div className="p-3 sm:p-6 space-y-4 sm:space-y-5 pb-6 lg:pb-8">
      {/* Primary action */}
      <div className="flex sm:justify-end">
        <button
          onClick={openAdd}
          className="w-full sm:w-auto h-12 sm:h-10 px-5 flex items-center justify-center gap-2 bg-em-700 hover:bg-em-800 active:bg-em-900 text-white rounded-xl text-sm font-bold cursor-pointer transition-colors whitespace-nowrap"
        >
          <Plus size={18} /> {isBn ? "Otɔfoɔ Foforɔ" : "Add Customer"}
        </button>
      </div>

      {/* Summary */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
        <div className="grid grid-cols-2 divide-x divide-nv-100">
          <button
            onClick={() => setFilter(filter === "owe" ? "all" : "owe")}
            className="p-4 sm:p-5 min-w-0 text-left flex flex-col justify-start hover:bg-nv-50 cursor-pointer"
          >
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Ka a wobɛgye" : "Receivables"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(totalDue)}</div>
            <div className="text-xs text-ink/55 mt-1.5 whitespace-nowrap">
              {isBn ? "Wɔde ka" : "Owing"} <span className="num font-semibold text-ink">{tNum(owingCount)}</span>
            </div>
          </button>
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Wɔatɔ" : "Bought"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(totalBought)}</div>
            <div className="text-xs text-ink/55 mt-1.5 whitespace-nowrap">
              {isBn ? "Atɔfoɔ" : "Customers"} <span className="num font-semibold text-ink">{tNum(customers.length)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* List */}
      <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
        <div className="p-3 sm:p-4 space-y-3 border-b border-nv-100">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Atɔfoɔ" : "Customers"}</h3>
            <div className="inline-flex items-center p-0.5 bg-nv-100 border border-nv-200 rounded-lg">
              {([
                { id: "all", label: "All", labelBn: "Nyinaa" },
                { id: "owe", label: "Owe you", labelBn: "Wɔde ka" },
                { id: "vip", label: "VIP", labelBn: "VIP" },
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
          {filtered.map(c => (
            <button
              key={c.id}
              onClick={() => setOpenId(c.id)}
              className="w-full px-4 py-3.5 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer"
            >
              <div className="w-10 h-10 rounded-full bg-white border border-nv-200 text-ink/70 flex items-center justify-center text-sm font-semibold flex-shrink-0">
                {initialsOf(c.name)}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-semibold text-sm text-ink truncate">{isBn ? c.nameBn : c.name}</span>
                  {c.status === "vip" && <span className="text-[10px] font-semibold text-ink/50 border border-nv-200 rounded px-1 flex-shrink-0">VIP</span>}
                </div>
                <div className="text-xs text-ink/50 truncate mt-0.5">{c.phone}</div>
              </div>
              <div className="text-right flex-shrink-0">
                {c.due > 0 ? (
                  <>
                    <div className="num text-sm font-bold text-ink">{formatTaka(c.due)}</div>
                    <div className="text-xs text-ink/45 mt-0.5">{isBn ? "aka" : "owes"}</div>
                  </>
                ) : (
                  <>
                    <div className="num text-sm font-semibold text-ink/70">{formatTaka(c.totalPurchases)}</div>
                    <div className="text-xs text-ink/45 mt-0.5">{isBn ? "wɔatɔ" : "bought"}</div>
                  </>
                )}
              </div>
              <ChevronRight size={16} className="hidden sm:block text-ink/25 flex-shrink-0" />
            </button>
          ))}
          {filtered.length === 0 && <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Otɔfoɔ biara nni hɔ." : "No customers here."}</div>}
        </div>
      </div>

      {/* ---------------- One customer ---------------- */}
      {open && (
        <CustomerSheet
          key={`${open.id}-${open.due}`}
          customer={open}
          sales={sales.filter(s => s.customer === open.name)}
          accounts={accounts}
          isBn={isBn}
          onClose={() => setOpenId(null)}
          onCollect={(amount, account) => recordCustomerPayment(open.id, amount, account)}
          onDelete={() => {
            deleteCustomer(open.id);
            setOpenId(null);
          }}
          onChat={() => setScreen("messages")}
          formatTaka={formatTaka}
          tNum={tNum}
        />
      )}

      {/* ---------------- Add customer ---------------- */}
      <BottomSheet
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title={isBn ? "Otɔfoɔ foforɔ" : "New customer"}
        footer={
          <div className="flex gap-2">
            <button onClick={() => setShowAdd(false)} className="h-12 px-5 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer">
              {isBn ? "Gyae" : "Cancel"}
            </button>
            <button
              onClick={saveCustomer}
              disabled={!canSave}
              className="flex-1 h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              <Check size={18} /> {isBn ? "Kora" : "Save customer"}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className={label}>{isBn ? "Din" : "Name"}</label>
            <input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Ama Serwaa" className={field} />
          </div>
          <div>
            <label className={label}>{isBn ? "Fon nɔma" : "Phone number"}</label>
            <input type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="024 412 3456" className={`${field} num`} />
          </div>
          <div>
            <label className={label}>
              {isBn ? "Beaeɛ" : "Area"} <span className="font-normal text-ink/40">({isBn ? "sɛ ɛwɔ hɔ" : "optional"})</span>
            </label>
            <input value={address} onChange={e => setAddress(e.target.value)} placeholder="e.g. Osu, Accra" className={field} />
          </div>
          <div>
            <label className={label}>
              {isBn ? "Ka a ɔde wo dada" : "Already owes you"} <span className="font-normal text-ink/40">({isBn ? "sɛ ɛwɔ hɔ" : "optional"})</span>
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink/45">₵</span>
              <input type="number" min="0" step="any" value={openingDue} onChange={e => setOpeningDue(e.target.value)} placeholder="0" className={`${field} num pl-7`} />
            </div>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}

/** One customer: contact, what they owe, recent purchases, collect payment. */
function CustomerSheet({
  customer,
  sales,
  accounts,
  isBn,
  onClose,
  onCollect,
  onDelete,
  onChat,
  formatTaka,
  tNum,
}: {
  customer: Customer;
  sales: Sale[];
  accounts: Array<{ id: string; name: string }>;
  isBn: boolean;
  onClose: () => void;
  onCollect: (amount: number, accountId: string) => void;
  onDelete: () => void;
  onChat: () => void;
  formatTaka: (n: number) => string;
  tNum: (n: number | string) => string;
}) {
  const [amount, setAmount] = useState(String(customer.due));
  const [account, setAccount] = useState(accounts[0]?.id || "cash");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pay = Math.min(customer.due, Math.max(0, Number(amount) || 0));
  const wa = toWhatsAppNumber(customer.phone);
  const action = "flex-1 h-11 rounded-xl border border-nv-200 bg-white hover:bg-nv-50 text-sm font-semibold text-ink flex items-center justify-center gap-1.5 cursor-pointer";

  const stat = (k: string, v: string) => (
    <div className="min-w-0">
      <div className="text-[11px] text-ink/50">{k}</div>
      <div className="num text-sm font-semibold text-ink truncate mt-0.5">{v}</div>
    </div>
  );

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={isBn ? customer.nameBn : customer.name}
      subtitle={[customer.phone, customer.address].filter(Boolean).join(" · ")}
      footer={
        customer.due > 0 ? (
          <button
            onClick={() => pay > 0 && onCollect(pay, account)}
            disabled={pay <= 0}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
          >
            <Check size={18} /> {isBn ? "Gye" : "Collect"} <span className="num">{formatTaka(pay)}</span>
          </button>
        ) : (
          <button onClick={onClose} className="w-full h-11 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer">
            {isBn ? "To mu" : "Close"}
          </button>
        )
      }
    >
      <div className="space-y-5">
        <div className="flex gap-2">
          <a href={`tel:${customer.phone.replace(/\s/g, "")}`} className={action}>
            <Phone size={16} /> {isBn ? "Frɛ" : "Call"}
          </a>
          {wa && (
            <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className={action}>
              <MessageCircle size={16} /> WhatsApp
            </a>
          )}
          <button onClick={onChat} className={action}>
            <MessagesSquare size={16} /> {isBn ? "Nkɔmbɔ" : "Chat"}
          </button>
        </div>

        <div className="rounded-2xl border border-nv-200 p-4">
          <div className="text-xs text-ink/55">{customer.due > 0 ? (isBn ? "Ɔde wo ka" : "Owes you") : isBn ? "Aka biara nni hɔ" : "Nothing owed"}</div>
          <div className={`num text-2xl font-bold mt-0.5 ${customer.due > 0 ? "text-ink" : "text-ink"}`}>{formatTaka(customer.due)}</div>
          {customer.due > 0 && customer.dueSince && (
            <div className="text-xs text-ink/50 mt-0.5">
              {isBn ? "Efi" : "Since"} {customer.dueSince}
            </div>
          )}
          <div className="grid grid-cols-3 gap-3 mt-4 pt-3 border-t border-nv-100">
            {stat(isBn ? "Wɔatɔ" : "Bought", formatTaka(customer.totalPurchases))}
            {stat(isBn ? "Mpɛn" : "Visits", tNum(customer.visits))}
            {stat(isBn ? "Bae a etwa to" : "Last visit", customer.lastVisit)}
          </div>
        </div>

        {sales.length > 0 && (
          <div>
            <div className="text-xs font-semibold text-ink/70 mb-1">{isBn ? "Deɛ wɔtɔɔ nnansa yi" : "Recent purchases"}</div>
            <div className="divide-y divide-nv-100">
              {sales.slice(0, 5).map(s => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm text-ink">
                      {s.date} · {s.time}
                    </div>
                    <div className="text-xs text-ink/50">
                      {isBn ? "Nneɛma" : "Items"} {tNum(s.items.length)}
                      {s.due > 0 ? ` · ${isBn ? "bosea" : "on credit"}` : ""}
                    </div>
                  </div>
                  <span className="num text-sm font-semibold text-ink">{formatTaka(s.grandTotal)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {customer.due > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-ink/70">{isBn ? "Gye sika" : "Collect payment"}</div>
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
          </div>
        )}

        <button
          onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}
          className={`w-full h-10 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
            confirmDelete ? "bg-ink text-white" : "text-ink hover:bg-nv-100"
          }`}
        >
          <Trash2 size={14} /> {confirmDelete ? (isBn ? "Tap bio na pepa" : "Tap again to delete this customer") : isBn ? "Pepa otɔfoɔ yi" : "Delete customer"}
        </button>
      </div>
    </BottomSheet>
  );
}
