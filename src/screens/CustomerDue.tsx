import { useState } from "react";
import { Search, Plus, Phone, MessageCircle, MessageSquare, Check, ChevronRight } from "lucide-react";
import { useApp, Customer } from "../context/AppContext";
import BottomSheet from "../components/BottomSheet";
import { initialsOf } from "../utils/avatar";
import { toWhatsAppNumber } from "../utils/receiptPdf";

interface CustomerDueProps {
  lang: "en" | "bn";
  showDetail?: boolean;
  setScreen: (s: string) => void;
  onBack?: () => void;
}

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";
const todayShort = () => new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });

export default function CustomerDue({ lang }: CustomerDueProps) {
  const { customers, recordCustomerPayment, addCustomer, updateCustomer, accounts, settings, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);

  // Record a new due (goods given on credit)
  const [showAdd, setShowAdd] = useState(false);
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [pickId, setPickId] = useState<number | null>(null);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [dueAmount, setDueAmount] = useState("");

  const owing = customers.filter(c => c.due > 0).sort((a, b) => b.due - a.due);
  const totalDue = owing.reduce((s, c) => s + c.due, 0);
  const q = search.toLowerCase().replace(/\s/g, "");
  const filtered = owing.filter(c => c.name.toLowerCase().replace(/\s/g, "").includes(q) || c.phone.replace(/\s/g, "").includes(q));

  const openAdd = () => {
    setMode(customers.length ? "existing" : "new");
    setPickId(customers[0]?.id ?? null);
    setNewName("");
    setNewPhone("");
    setDueAmount("");
    setShowAdd(true);
  };
  const amountNum = Math.max(0, Number(dueAmount) || 0);
  const canSave = amountNum > 0 && (mode === "existing" ? pickId !== null : newName.trim().length > 1 && newPhone.replace(/\D/g, "").length >= 9);
  const saveDue = () => {
    if (!canSave) return;
    if (mode === "existing") {
      const c = customers.find(x => x.id === pickId);
      if (!c) return;
      updateCustomer(c.id, {
        due: c.due + amountNum,
        totalPurchases: c.totalPurchases + amountNum,
        status: c.status === "vip" ? "vip" : "due",
        dueSince: c.due > 0 ? c.dueSince : todayShort(),
      });
    } else {
      addCustomer({
        name: newName.trim(),
        nameBn: newName.trim(),
        phone: newPhone.trim(),
        address: "",
        totalPurchases: amountNum,
        due: amountNum,
        status: "due",
        dueSince: todayShort(),
      });
    }
    setShowAdd(false);
  };

  const reminder = (c: Customer) =>
    isBn
      ? `${c.name}, nkaebɔ: wo ka a ɛda hɔ wɔ ${settings.shopName} yɛ ₵${c.due.toLocaleString()}. Tua wɔ MTN MoMo so kɔ ${settings.phone}. Medaase!`
      : `Hello ${c.name}, a friendly reminder that your balance at ${settings.shopName} is ₵${c.due.toLocaleString()}. You can pay by MTN MoMo to ${settings.phone}. Thank you!`;

  const open = customers.find(c => c.id === openId) || null;

  return (
    <div className="p-3 sm:p-6 space-y-4 sm:space-y-5 pb-6 lg:pb-8">
      {/* Primary action */}
      <div className="flex sm:justify-end">
        <button
          onClick={openAdd}
          className="w-full sm:w-auto h-12 sm:h-10 px-5 flex items-center justify-center gap-2 bg-em-700 hover:bg-em-800 active:bg-em-900 text-white rounded-xl text-sm font-bold cursor-pointer transition-colors whitespace-nowrap"
        >
          <Plus size={18} /> {isBn ? "Kyerɛw ka foforɔ" : "Record a due"}
        </button>
      </div>

      {/* To collect */}
      <div className="bg-white rounded-2xl border border-nv-200 grid grid-cols-2 divide-x divide-nv-100">
        <div className="p-4 sm:p-5 min-w-0">
          <div className="text-[13px] font-medium text-ink/60">{isBn ? "Sika a ɛsɛ sɛ wogye" : "To collect"}</div>
          <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(totalDue)}</div>
        </div>
        <div className="p-4 sm:p-5 min-w-0">
          <div className="text-[13px] font-medium text-ink/60">{isBn ? "Atɔfoɔ" : "Customers"}</div>
          <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1">{tNum(owing.length)}</div>
        </div>
      </div>

      {/* Who owes */}
      {owing.length > 0 && (
        <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
          <div className="p-3 sm:p-4 space-y-3 border-b border-nv-100">
            <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Wɔn a wɔde wo ka" : "Who owes you"}</h3>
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
              <button key={c.id} onClick={() => setOpenId(c.id)} className="w-full px-4 py-3.5 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer">
                <div className="w-10 h-10 rounded-full bg-white border border-nv-200 text-ink/70 flex items-center justify-center text-sm font-semibold flex-shrink-0">
                  {initialsOf(c.name)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm text-ink truncate">{isBn ? c.nameBn : c.name}</div>
                  <div className="text-xs text-ink/50 truncate mt-0.5">
                    {c.dueSince ? `${isBn ? "Efi" : "Since"} ${c.dueSince} · ` : ""}
                    {c.phone}
                  </div>
                </div>
                <div className="num text-sm font-bold text-ink flex-shrink-0">{formatTaka(c.due)}</div>
                <ChevronRight size={16} className="hidden sm:block text-ink/25 flex-shrink-0" />
              </button>
            ))}
            {filtered.length === 0 && <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Biribiara nni hɔ." : "No match."}</div>}
          </div>
        </div>
      )}

      {/* ---------------- One due ---------------- */}
      {open && (
        <DueSheet
          key={`${open.id}-${open.due}`}
          customer={open}
          message={reminder(open)}
          accounts={accounts}
          isBn={isBn}
          onClose={() => setOpenId(null)}
          onCollect={(amount, account, note) => recordCustomerPayment(open.id, amount, account, note)}
          formatTaka={formatTaka}
        />
      )}

      {/* ---------------- Record a due ---------------- */}
      <BottomSheet
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title={isBn ? "Kyerɛw ka" : "Record a due"}
        subtitle={isBn ? "Nneɛma a wɔde kɔɔ a wɔntuaa ho ka" : "Goods given on credit"}
        footer={
          <div className="flex gap-2">
            <button onClick={() => setShowAdd(false)} className="h-12 px-5 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer">
              {isBn ? "Gyae" : "Cancel"}
            </button>
            <button
              onClick={saveDue}
              disabled={!canSave}
              className="flex-1 h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              <Check size={18} /> {amountNum > 0 ? <>{isBn ? "Kyerɛw" : "Save"} · <span className="num">{formatTaka(amountNum)}</span></> : isBn ? "Ka sika dodoɔ" : "Enter an amount"}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 bg-nv-100 rounded-xl">
            {([
              { id: "existing", label: "Existing customer", labelBn: "Otɔfoɔ dada" },
              { id: "new", label: "New customer", labelBn: "Otɔfoɔ foforɔ" },
            ] as const).map(m => (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                className={`h-9 rounded-lg text-xs cursor-pointer ${mode === m.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink/70 font-medium"}`}
              >
                {isBn ? m.labelBn : m.label}
              </button>
            ))}
          </div>

          {mode === "existing" ? (
            <div>
              <label className={label}>{isBn ? "Otɔfoɔ" : "Customer"}</label>
              <select value={pickId ?? ""} onChange={e => setPickId(Number(e.target.value))} className={`${field} cursor-pointer`}>
                {customers.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.due > 0 ? ` · owes ${formatTaka(c.due)}` : ""}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <>
              <div>
                <label className={label}>{isBn ? "Din" : "Name"}</label>
                <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="e.g. Ama Serwaa" className={field} />
              </div>
              <div>
                <label className={label}>{isBn ? "Fon nɔma" : "Phone number"}</label>
                <input type="tel" inputMode="tel" value={newPhone} onChange={e => setNewPhone(e.target.value)} placeholder="024 412 3456" className={`${field} num`} />
              </div>
            </>
          )}

          <div>
            <label className={label}>{isBn ? "Sika dodoɔ" : "Amount owed"}</label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-semibold text-ink/45">₵</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={dueAmount}
                onChange={e => setDueAmount(e.target.value)}
                placeholder="0"
                style={{ fontSize: 22 }}
                className="num w-full h-14 pl-10 pr-3 bg-nv-50 border border-nv-200 rounded-2xl font-bold text-ink focus:bg-white focus:border-em-600 focus:outline-hidden"
              />
            </div>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}

/** One customer's due: remind them, or collect a payment. */
function DueSheet({
  customer,
  message,
  accounts,
  isBn,
  onClose,
  onCollect,
  formatTaka,
}: {
  customer: Customer;
  message: string;
  accounts: Array<{ id: string; name: string }>;
  isBn: boolean;
  onClose: () => void;
  onCollect: (amount: number, accountId: string, note?: string) => void;
  formatTaka: (n: number) => string;
}) {
  const [amount, setAmount] = useState(String(customer.due));
  const [account, setAccount] = useState(accounts[0]?.id || "cash");
  const pay = Math.min(customer.due, Math.max(0, Number(amount) || 0));
  const wa = toWhatsAppNumber(customer.phone);
  const tel = customer.phone.replace(/\s/g, "");
  const action = "flex-1 h-11 rounded-xl border border-nv-200 bg-white hover:bg-nv-50 text-sm font-semibold text-ink flex items-center justify-center gap-1.5 cursor-pointer";

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={isBn ? customer.nameBn : customer.name}
      subtitle={customer.phone}
      footer={
        <button
          onClick={() => pay > 0 && onCollect(pay, account)}
          disabled={pay <= 0}
          className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
        >
          <Check size={18} /> {isBn ? "Gye" : "Collect"} <span className="num">{formatTaka(pay)}</span>
        </button>
      }
    >
      <div className="space-y-5">
        <div>
          <div className="text-xs text-ink/55">{isBn ? "Ɔde wo ka" : "Owes you"}</div>
          <div className="num text-3xl font-bold text-ink mt-0.5">{formatTaka(customer.due)}</div>
          {customer.dueSince && (
            <div className="text-xs text-ink/50 mt-0.5">
              {isBn ? "Efi" : "Since"} {customer.dueSince}
              {customer.lastPayment ? ` · ${isBn ? "Tuaa a etwa to" : "last paid"} ${customer.lastPayment}` : ""}
            </div>
          )}
        </div>

        {/* Remind */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-ink/70">{isBn ? "Kae no" : "Send a reminder"}</div>
          <div className="flex gap-2">
            {wa && (
              <a href={`https://wa.me/${wa}?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className={action}>
                <MessageCircle size={16} /> WhatsApp
              </a>
            )}
            <a href={`sms:${tel}?body=${encodeURIComponent(message)}`} className={action}>
              <MessageSquare size={16} /> SMS
            </a>
            <a href={`tel:${tel}`} className={action}>
              <Phone size={16} /> {isBn ? "Frɛ" : "Call"}
            </a>
          </div>
          <p className="text-xs text-ink/50 leading-relaxed rounded-xl bg-nv-50 border border-nv-200 px-3 py-2.5">{message}</p>
        </div>

        {/* Collect */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-semibold text-ink/70">{isBn ? "Gye sika" : "Collect payment"}</span>
            <div className="flex gap-3 text-xs font-semibold text-em-700">
              <button onClick={() => setAmount(String(Math.round(customer.due / 2)))} className="cursor-pointer">
                {isBn ? "Fa" : "Half"}
              </button>
              <button onClick={() => setAmount(String(customer.due))} className="cursor-pointer">
                {isBn ? "Nyinaa" : "Full"}
              </button>
            </div>
          </div>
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
          {pay > 0 && pay < customer.due && (
            <p className="text-xs text-ink/50">
              {isBn ? "Ɛbɛka" : "Will still owe"} <span className="num font-semibold text-ink">{formatTaka(customer.due - pay)}</span>
            </p>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
