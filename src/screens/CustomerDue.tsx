import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Search, Phone, MessageCircle, MessageSquare, Check, X, ArrowLeft, ChevronDown, UserPlus } from "lucide-react";
import { useApp, Customer } from "../context/AppContext";
import BottomSheet from "../components/BottomSheet";
import PlainPage, { BarRow, plain } from "../components/PlainPage";
import { initialsOf } from "../utils/avatar";
import { toWhatsAppNumber } from "../utils/receiptPdf";

interface CustomerDueProps {
  lang: "en" | "bn";
  showDetail?: boolean;
  setScreen: (s: string) => void;
  onBack?: () => void;
  /** Open this customer's sheet straight away (from Home's "Collect" row). */
  focusId?: number;
}

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";
/** Debts drawn as bars before the rest fold behind "See all". */
const BAR_ROWS = 8;
/** A computer rather than a phone: focusing a field there does not open an on-screen keyboard. */
const hasKeyboard = () => window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ?? false;
const todayShort = () => new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });

export default function CustomerDue({ lang, focusId }: CustomerDueProps) {
  const { customers, recordCustomerPayment, addCustomer, updateCustomer, accounts, settings, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [showAll, setShowAll] = useState(false);
  // The phone app bar's slot for this page's own icon
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  useEffect(() => setBarEl(document.getElementById("mobile-bar-actions")), []);
  const [openId, setOpenId] = useState<number | null>(focusId ?? null);

  // Record a new due (goods given on credit)
  const [showAdd, setShowAdd] = useState(false);
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [pickId, setPickId] = useState<number | null>(null);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [dueAmount, setDueAmount] = useState("");
  // The same sheet turns into the customer list while one is being chosen
  const [picking, setPicking] = useState(false);
  const picked = customers.find(c => c.id === pickId) || null;
  const amountRef = useRef<HTMLInputElement>(null);
  // With a mouse and keyboard, go on to the amount once a customer is chosen.
  // On a phone that would throw the keyboard up over the sheet.
  const chosen = useRef(false);
  useEffect(() => {
    if (picking || !chosen.current) return;
    chosen.current = false;
    if (hasKeyboard()) amountRef.current?.focus();
  }, [picking]);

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
    setPicking(false);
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

  // Bars compare each debt with the largest one
  const largest = owing[0]?.due || 1;
  const shown = showAll || q ? filtered : filtered.slice(0, BAR_ROWS);
  // The two debts that have waited longest ("Nov 15" has no year: a date ahead of today is last year's)
  const sinceTime = (c: Customer) => {
    if (!c.dueSince) return NaN;
    const now = new Date();
    const d = new Date(`${c.dueSince} ${now.getFullYear()}`);
    if (isNaN(d.getTime())) return NaN;
    if (d.getTime() > now.getTime() + 86400000) d.setFullYear(now.getFullYear() - 1);
    return d.getTime();
  };
  const longest = owing
    .filter(c => !isNaN(sinceTime(c)))
    .sort((x, y) => sinceTime(x) - sinceTime(y))
    .slice(0, 2);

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

  return (
    <PlainPage
      footer={
        <button onClick={openAdd} className={plain.btn}>
          {isBn ? "Kyerɛw ka foforɔ" : "Record a due"}
        </button>
      }
    >
      {/* Search lives behind the icon in the app bar on phones; it is always there on desktop */}
      {barEl &&
        createPortal(
          <button
            onClick={() => {
              setSearching(v => !v);
              setSearch("");
            }}
            aria-label={isBn ? "Hwehwɛ" : "Search"}
            aria-pressed={searching}
            className="w-10 h-10 rounded-full flex items-center justify-center text-ink hover:bg-nv-100 active:bg-nv-100 cursor-pointer"
          >
            {searching ? <X size={19} /> : <Search size={19} />}
          </button>,
          barEl
        )}
      {searching ? <div className="lg:hidden">{searchField}</div> : null}
      <div className="hidden lg:block">{searchField}</div>

      {owing.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink/55">{isBn ? "Obiara mfa wo ka" : "Nobody owes you"}</p>
      ) : (
        <>
          {/* Who owes how much, largest first */}
          <div className="flex flex-col gap-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className={plain.label}>
                {isBn ? "Sika a ɛsɛ sɛ wogye" : "To collect"} · <span className="num">{tNum(owing.length)}</span>
              </span>
              <span className={plain.mid}>{formatTaka(totalDue)}</span>
            </div>
            {shown.map(c => (
              <BarRow key={c.id} label={isBn ? c.nameBn : c.name} value={formatTaka(c.due)} share={(c.due / largest) * 100} onClick={() => setOpenId(c.id)} />
            ))}
            {filtered.length === 0 && <p className="py-4 text-center text-sm text-ink/55">{isBn ? "Biribiara nni hɔ" : "No match"}</p>}
            {!q && !showAll && filtered.length > BAR_ROWS && (
              <button onClick={() => setShowAll(true)} className={`${plain.link} self-start`}>
                {isBn ? "Hwɛ nyinaa" : "See all"} <span className="num">{tNum(filtered.length)}</span>
              </button>
            )}
          </div>

          {!q && longest.length > 0 && (
            <>
              <div className={plain.section}>{isBn ? "Wɔn a akyɛ" : "Owing longest"}</div>
              <div className={`${plain.list} -mt-2.5`}>
                {longest.map(c => (
                  <button key={c.id} onClick={() => setOpenId(c.id)} className={`${plain.row} cursor-pointer`}>
                    <span className="flex items-center gap-3 min-w-0">
                      <span className={plain.avatar}>{initialsOf(c.name)}</span>
                      <span className="min-w-0">
                        <span className="block truncate">{isBn ? c.nameBn : c.name}</span>
                        <span className={`block ${plain.sub}`}>
                          {isBn ? "Efi" : "Since"} {c.dueSince}
                        </span>
                      </span>
                    </span>
                    <span className="num font-medium flex-shrink-0">{formatTaka(c.due)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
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
          onCollect={(amount, account, note) => {
            recordCustomerPayment(open.id, amount, account, note);
            // Paid in full: nothing is left to collect or remind about, so the sheet closes
            if (amount >= open.due - 0.005) setOpenId(null);
          }}
          formatTaka={formatTaka}
        />
      )}

      {/* ---------------- Record a due ---------------- */}
      <BottomSheet
        open={showAdd}
        // Closing the customer list goes back to the form, so nothing typed there is lost
        onClose={() => (picking ? setPicking(false) : setShowAdd(false))}
        title={
          picking ? (
            <span className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPicking(false)}
                aria-label={isBn ? "San kɔ" : "Back"}
                className="w-9 h-9 rounded-full hover:bg-nv-100 flex items-center justify-center text-ink cursor-pointer flex-shrink-0"
              >
                <ArrowLeft size={18} />
              </button>
              <span className="truncate">{isBn ? "Paw otɔfoɔ" : "Choose customer"}</span>
            </span>
          ) : isBn ? (
            "Kyerɛw ka"
          ) : (
            "Record a due"
          )
        }
        footer={picking ? undefined : (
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
        )}
      >
        {picking ? (
          <CustomerPicker
            customers={customers}
            pickId={pickId}
            isBn={isBn}
            formatTaka={formatTaka}
            onPick={id => {
              setPickId(id);
              chosen.current = true;
              setPicking(false);
            }}
            onAddNew={text => {
              // What was typed is kept: a number as the phone, anything else as the name
              const isPhone = /^[+\d\s()-]+$/.test(text);
              setNewName(isPhone ? "" : text);
              setNewPhone(isPhone ? text : "");
              setMode("new");
              setPicking(false);
            }}
          />
        ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {([
              { id: "existing", label: "Existing customer", labelBn: "Otɔfoɔ dada" },
              { id: "new", label: "New customer", labelBn: "Otɔfoɔ foforɔ" },
            ] as const).map(m => (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                className={`h-9 rounded-xl border text-xs cursor-pointer ${mode === m.id ? "border-em-600 bg-em-50 text-ink font-medium" : "border-nv-200 bg-white text-ink/70"}`}
              >
                {isBn ? m.labelBn : m.label}
              </button>
            ))}
          </div>

          {mode === "existing" ? (
            <div>
              <div className={label} id="due-customer-label">
                {isBn ? "Otɔfoɔ" : "Customer"}
              </div>
              <button
                type="button"
                onClick={() => setPicking(true)}
                aria-labelledby="due-customer-label due-customer"
                className="w-full h-14 px-3 bg-nv-50 border border-nv-200 rounded-2xl flex items-center gap-3 text-left cursor-pointer active:bg-nv-100"
              >
                {picked && <span className={`${plain.avatar} bg-white`}>{initialsOf(picked.name)}</span>}
                <span id="due-customer" className="flex-1 min-w-0">
                  <span className={`block text-[15px] truncate ${picked ? "font-medium text-ink" : "text-ink/45"}`}>
                    {picked ? (isBn ? picked.nameBn : picked.name) : isBn ? "Paw otɔfoɔ" : "Choose customer"}
                  </span>
                  {picked && picked.due > 0 && (
                    <span className="num block text-[13px] text-ink/55 truncate">
                      {isBn ? "Ɔde wo ka" : "Owes"} {formatTaka(picked.due)}
                    </span>
                  )}
                </span>
                <ChevronDown size={18} className="text-ink/45 flex-shrink-0" />
              </button>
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
                ref={amountRef}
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
        )}
      </BottomSheet>
    </PlainPage>
  );
}

/**
 * The customer list inside the Record a due sheet: search by name or phone,
 * who already owes first, then everyone else by name.
 */
function CustomerPicker({
  customers,
  pickId,
  isBn,
  formatTaka,
  onPick,
  onAddNew,
}: {
  customers: Customer[];
  pickId: number | null;
  isBn: boolean;
  formatTaka: (n: number) => string;
  onPick: (id: number) => void;
  onAddNew: (text: string) => void;
}) {
  const [query, setQuery] = useState("");
  const nameOf = (c: Customer) => (isBn ? c.nameBn || c.name : c.name);
  const squash = (t: string) => t.toLowerCase().replace(/\s/g, "");
  const q = squash(query);
  // "024 412…" also finds a number saved as "+233 24 412…"
  const isNumber = /^[+\d\s()-]+$/.test(query.trim());
  const digits = query.replace(/\D/g, "").replace(/^(233|0)/, "");
  const found = customers.filter(
    c => !q || squash(c.name).includes(q) || squash(c.nameBn || "").includes(q) || (isNumber && c.phone.replace(/\D/g, "").includes(digits))
  );
  const groups = [
    { id: "owing", title: isBn ? "Wɔde wo ka" : "Owes you", list: found.filter(c => c.due > 0).sort((a, b) => b.due - a.due) },
    { id: "rest", title: isBn ? "Atɔfoɔ a aka" : "Other customers", list: found.filter(c => c.due <= 0).sort((a, b) => nameOf(a).localeCompare(nameOf(b))) },
  ].filter(g => g.list.length > 0);

  return (
    // One height whatever the search finds, so the sheet does not jump while typing
    <div className="h-[60dvh] max-h-[460px] flex flex-col">
      <div className="relative flex-shrink-0">
        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40" aria-hidden />
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            // Enter takes the only match
            if (e.key === "Enter" && q && found.length === 1) onPick(found[0].id);
          }}
          autoFocus={hasKeyboard()}
          type="text"
          aria-label={isBn ? "Hwehwɛ otɔfoɔ" : "Search customers"}
          placeholder={isBn ? "Hwehwɛ din anaa fon nɔma" : "Search name or phone"}
          className="w-full h-[46px] pl-10 pr-11 text-[15px] bg-white border border-nv-200 rounded-xl placeholder:text-ink/40 focus:border-ink focus:outline-hidden focus:shadow-none!"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={isBn ? "Pepa" : "Clear search"}
            className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center text-ink/55 hover:text-ink cursor-pointer"
          >
            <X size={16} />
          </button>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain mt-1">
        {groups.map(g => (
          <section key={g.id}>
            <h3 className={`${plain.section} pt-3 pb-1.5`}>{g.title}</h3>
            <div className={plain.list}>
              {g.list.map(c => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onPick(c.id)}
                  aria-pressed={c.id === pickId}
                  className="w-full min-h-14 py-2 flex items-center gap-3 border-b border-nv-100 text-left cursor-pointer active:bg-nv-50"
                >
                  <span className={plain.avatar}>{initialsOf(c.name)}</span>
                  <span className="flex-1 min-w-0">
                    <span className={`block text-[15px] text-ink truncate ${c.id === pickId ? "font-medium" : ""}`}>{nameOf(c)}</span>
                    {c.phone && <span className="num block text-[13px] text-ink/55 truncate">{c.phone}</span>}
                  </span>
                  {c.due > 0 && <span className="num text-[15px] text-ink whitespace-nowrap flex-shrink-0">{formatTaka(c.due)}</span>}
                  <span className="w-[18px] flex-shrink-0 text-em-700" aria-hidden>
                    {c.id === pickId && <Check size={18} />}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ))}
        {found.length === 0 && (
          <div className="py-8 text-center">
            <p className="text-sm text-ink/55">
              {query.trim() ? (isBn ? "Biribiara nni hɔ" : "No match") : isBn ? "Otɔfoɔ biara nni hɔ" : "No customers yet"}
            </p>
            <button
              type="button"
              onClick={() => onAddNew(query.trim())}
              className="mt-3 h-11 max-w-full px-4 rounded-xl border border-nv-200 inline-flex items-center gap-2 text-sm font-medium text-ink hover:bg-nv-50 cursor-pointer"
            >
              <UserPlus size={17} className="text-em-700 flex-shrink-0" aria-hidden />
              <span className="truncate">
                {query.trim() ? `${isBn ? "Fa ka ho" : "Add"} “${query.trim()}”` : isBn ? "Otɔfoɔ foforɔ" : "New customer"}
              </span>
            </button>
          </div>
        )}
      </div>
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
