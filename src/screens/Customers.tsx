import { useState } from "react";
import { Plus, Phone, MessageCircle, MessagesSquare, Check } from "lucide-react";
import { useApp, isReturn, Customer, Sale } from "../context/AppContext";
import { useKept } from "../context/Trail";
import BottomSheet from "../components/BottomSheet";
import EditDelete from "../components/EditDelete";
import usePageSearch from "../components/PageSearch";
import PlainPage, { Figure, Legend, UTabs, counted, plain } from "../components/PlainPage";
import Ring from "../components/Ring";
import PlainSheet, { Ends, Field, Hero, Stack, mainButton } from "../components/SheetKit";
import TitleBar, { BarIcon } from "../components/TitleBar";
import { toast } from "../components/Toast";
import { initialsOf } from "../utils/avatar";
import { returnMarks, returnWord } from "../utils/returns";
import { toWhatsAppNumber } from "../utils/receiptPdf";

interface CustomersProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";

export default function Customers({ lang, setScreen }: CustomersProps) {
  const { customers, sales, deleteCustomer, recordCustomerPayment, accounts, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [search, setSearch] = useKept("customers.search", "");
  const { searchIcon, searchBelow, searchField } = usePageSearch({ isBn, value: search, onChange: setSearch, placeholder: isBn ? "Hwehwɛ din anaa fon nɔma" : "Search name or phone" });
  const [filter, setFilter] = useKept<"all" | "owe" | "vip">("customers.filter", "all");
  const [openId, setOpenId] = useKept<number | null>("customers.open", null);

  const [showAdd, setShowAdd] = useState(false);
  /** The open customer's name and number are being put right. */
  const [editing, setEditing] = useState(false);

  const q = search.toLowerCase().replace(/\s/g, "");
  const inTab = customers.filter(c => (filter === "all" ? true : filter === "owe" ? c.due > 0 : c.status === "vip"));
  const filtered = inTab
    .filter(c => c.name.toLowerCase().replace(/\s/g, "").includes(q) || c.phone.replace(/\s/g, "").includes(q))
    .sort((a, b) => b.due - a.due || b.totalPurchases - a.totalPurchases);

  const totalDue = customers.reduce((s, c) => s + c.due, 0);
  const owingCount = customers.filter(c => c.due > 0).length;
  const groups = [
    { title: isBn ? "Wɔde ka" : "Owe you", people: filtered.filter(c => c.due > 0) },
    { title: isBn ? "Wɔatua" : "Paid up", people: filtered.filter(c => c.due <= 0) },
  ].filter(g => g.people.length > 0);

  const open = customers.find(c => c.id === openId) || null;

  return (
    <PlainPage wide>
      <TitleBar>
        {searchIcon}
        <BarIcon icon={Plus} label={isBn ? "Otɔfoɔ Foforɔ" : "Add Customer"} onClick={() => setShowAdd(true)} />
      </TitleBar>
      {searchBelow}
      <div className="hidden lg:flex items-center gap-3">
        <div className="flex-1">{searchField}</div>
        <button onClick={() => setShowAdd(true)} className={`${plain.btn} w-auto! px-5`}>
          {isBn ? "Otɔfoɔ Foforɔ" : "Add Customer"}
        </button>
      </div>

      <UTabs
        fit
        items={[
          { id: "all", label: counted(isBn ? "Nyinaa" : "All", tNum(customers.length)) },
          { id: "owe", label: counted(isBn ? "Wɔde ka" : "Owe you", tNum(owingCount)) },
          { id: "vip", label: counted("VIP", tNum(customers.filter(c => c.status === "vip").length)) },
        ]}
        value={filter}
        onChange={setFilter}
      />

      {q ? null : (
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-1.5">
            <Figure big label={isBn ? "Ka a wobɛgye" : "Receivables"}>
              {formatTaka(inTab.reduce((s, c) => s + c.due, 0))}
            </Figure>
            <Figure label={isBn ? "Wɔatɔ" : "Bought"}>{formatTaka(inTab.reduce((s, c) => s + c.totalPurchases, 0))}</Figure>
          </div>
          <Legend
            items={[
              { label: isBn ? "Wɔatua" : "Paid", tone: "bg-em-700" },
              { label: isBn ? "Aka" : "Owes", tone: "bg-em-200" },
            ]}
          />
        </div>
      )}

      {groups.map(g => (
        <section key={g.title}>
          <h2 className={plain.section}>{g.title}</h2>
          <div className="mt-5 grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-x-1 gap-y-4">
            {g.people.map(c => (
              <CustomerFace key={c.id} customer={c} name={isBn ? c.nameBn : c.name} amount={formatTaka(c.due || c.totalPurchases)} onClick={() => setOpenId(c.id)} />
            ))}
          </div>
        </section>
      ))}
      {filtered.length === 0 && <p className="py-8 text-center text-sm text-ink/55">{isBn ? "Otɔfoɔ biara nni hɔ" : "No customers here"}</p>}

      {/* ---------------- One customer ---------------- */}
      {open && !editing && (
        <CustomerSheet
          key={`${open.id}-${open.due}`}
          customer={open}
          sales={sales.filter(s => s.customer === open.name)}
          accounts={accounts}
          isBn={isBn}
          onClose={() => setOpenId(null)}
          onCollect={(amount, account) => {
            recordCustomerPayment(open.id, amount, account);
            // Left open, the same button would at once offer the rest of the balance to a second tap
            setOpenId(null);
          }}
          onEdit={() => setEditing(true)}
          onDelete={() => {
            deleteCustomer(open.id);
            setOpenId(null);
          }}
          onChat={() => setScreen("messages")}
          formatTaka={formatTaka}
          tNum={tNum}
        />
      )}

      {open && editing && (
        <NewCustomerSheet
          isBn={isBn}
          customer={open}
          onBack={() => setEditing(false)}
          onClose={() => {
            setEditing(false);
            setOpenId(null);
          }}
        />
      )}

      {showAdd && <NewCustomerSheet isBn={isBn} totalDue={totalDue} owingCount={owingCount} onClose={() => setShowAdd(false)} />}
    </PlainPage>
  );
}

/** A customer as a face: of all they bought, the ring is dark for what they paid and light for what they owe. */
function CustomerFace({ customer, name, amount, onClick }: { customer: Customer; name: string; amount: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="min-w-0 flex flex-col items-center text-center text-ink cursor-pointer">
      <Ring
        size={74}
        stroke={6}
        gap={0}
        parts={[
          { share: Math.max(0, customer.totalPurchases - customer.due), tone: "dark" },
          { share: customer.due, tone: "light" },
        ]}
      >
        <span className="text-[17px] font-medium text-ink/70">{initialsOf(customer.name)}</span>
      </Ring>
      <span className="mt-2 max-w-full truncate text-[13px] max-[380px]:text-xs leading-[18px]">{name}</span>
      <span className="num text-[15px] leading-5 font-medium">{amount}</span>
      <span className="h-4 text-xs leading-4 text-ink/50">{customer.status === "vip" ? "VIP" : ""}</span>
    </button>
  );
}

interface NewCustomerProps {
  isBn: boolean;
  /** Puts this customer right instead: name, phone and area. What they owe moves with sales and payments. */
  customer?: Customer;
  totalDue?: number;
  owingCount?: number;
  onBack?: () => void;
  onClose: () => void;
}

/** Name, phone, area, and anything they already owe, drawn against all the dues. */
function NewCustomerSheet({ isBn, customer, totalDue = 0, owingCount = 0, onBack, onClose }: NewCustomerProps) {
  const { customers, addCustomer, updateCustomer, formatTaka, tNum } = useApp();
  const [name, setName] = useState(customer?.name || "");
  const [phone, setPhone] = useState(customer?.phone || "");
  const [address, setAddress] = useState(customer?.address || "");
  const [owes, setOwes] = useState("");
  const due = Number(owes) || 0;
  const canSave = name.trim().length > 1 && (phone.replace(/\D/g, "").length >= 9 || (!!customer && phone.trim() === customer.phone));

  const save = () => {
    if (!canSave) return;
    if (customer) {
      const now = { name: name.trim(), phone: phone.trim(), address: address.trim() };
      // Sales find their customer by name, so no two may share one
      if (customers.some(c => c.id !== customer.id && c.name.toLowerCase() === now.name.toLowerCase())) {
        toast({ type: "warning", lead: now.name, title: isBn ? "wɔ hɔ dada" : "is already listed" });
        return;
      }
      updateCustomer(customer.id, now.name === customer.name ? now : { ...now, nameBn: now.name });
      onClose();
      return;
    }
    addCustomer({ name: name.trim(), nameBn: name.trim(), phone: phone.trim(), address: address.trim(), due, status: due > 0 ? "due" : "new" });
    onClose();
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      onBack={onBack}
      title={customer ? (isBn ? "Sesa otɔfoɔ" : "Edit customer") : isBn ? "Otɔfoɔ foforɔ" : "New customer"}
      footer={
        <button onClick={save} disabled={!canSave} className={mainButton}>
          {isBn ? "Kora" : "Save customer"}
        </button>
      }
    >
      <Field label={isBn ? "Din" : "Name"} value={name} onChange={setName} placeholder="Ama Serwaa" autoFocus={!customer} />
      <Field label={isBn ? "Fon" : "Phone"} type="tel" value={phone} onChange={setPhone} placeholder="024 412 3456" />
      <Field label={isBn ? "Beaeɛ" : "Area"} value={address} onChange={setAddress} placeholder="Osu, Accra" end={!!customer} />
      {customer ? null : <Field label={isBn ? "Ɔde wo ka" : "Owes you"} dot="light" money value={owes} onChange={setOwes} />}
      {!customer && totalDue + due > 0 ? (
        <div className="pt-3.5">
          <Hero label={isBn ? "Ka a wobɛgye" : "All dues"}>{formatTaka(totalDue + due)}</Hero>
          <Stack parts={[{ value: totalDue }, { value: due, tone: "light" }]} />
          <Ends
            left={`${isBn ? `Atɔfoɔ ${tNum(owingCount)}` : `${tNum(owingCount)} ${owingCount === 1 ? "customer" : "customers"}`} ${formatTaka(totalDue)}`}
            right={due > 0 ? `+ ${formatTaka(due)}` : null}
          />
        </div>
      ) : null}
    </PlainSheet>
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
  onEdit,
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
  onEdit: () => void;
  onDelete: () => void;
  onChat: () => void;
  formatTaka: (n: number) => string;
  tNum: (n: number | string) => string;
}) {
  const marks = returnMarks(sales);
  const [amount, setAmount] = useState(String(customer.due));
  const [account, setAccount] = useState(accounts[0]?.id || "cash");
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
        <div className="num mb-3 text-sm text-ink/55">{customer.phone}</div>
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
                      {isReturn(s) || marks.has(s.id) ? ` · ${returnWord(marks.get(s.id), isBn)}` : s.due > 0 ? ` · ${isBn ? "bosea" : "on credit"}` : ""}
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

        <EditDelete isBn={isBn} what="customer" whatBn="otɔfoɔ" onEdit={onEdit} onDelete={onDelete} />
      </div>
    </BottomSheet>
  );
}
