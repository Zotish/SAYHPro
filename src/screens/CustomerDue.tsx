import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Search, Check, X, UserPlus } from "lucide-react";
import { useApp, Customer } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { useWhen } from "../context/useWhen";
import ContactRow from "../components/ContactRow";
import { isPhoneNumber } from "../utils/auth";
import PlainPage, { BarRow, plain } from "../components/PlainPage";
import PlainSheet, { Field, Hero, Part, Row, Stack, canType, greenLink, mainButton, rawAmount } from "../components/SheetKit";
import useAccountPick from "../components/useAccountPick";
import { initialsOf } from "../utils/avatar";
import { dayWithoutYear } from "../utils/erpCalculations";
import { phoneFits } from "../utils/phoneCheck";

interface CustomerDueProps {
  lang: "en" | "bn";
  showDetail?: boolean;
  setScreen: (s: string) => void;
  onBack?: () => void;
  /** Open this customer's sheet straight away (from Home's "Collect" row). */
  focusId?: number;
}

/** Debts drawn as bars before the rest fold behind "See all". */
const BAR_ROWS = 8;

export default function CustomerDue({ lang, focusId }: CustomerDueProps) {
  const { customers, recordCustomerPayment, settings, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [search, setSearch] = useKept("dues.search", "");
  const [searching, setSearching] = useState(!!search);
  const [showAll, setShowAll] = useKept("dues.all", false);
  // The phone app bar's slot for this page's own icon
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  useEffect(() => setBarEl(document.getElementById("mobile-bar-actions")), []);
  const [openId, setOpenId] = useKept<number | null>("dues.open", focusId ?? null);

  const [showAdd, setShowAdd] = useState(false);

  const owing = customers.filter(c => c.due > 0).sort((a, b) => b.due - a.due);
  const totalDue = owing.reduce((s, c) => s + c.due, 0);
  const q = search.toLowerCase().replace(/\s/g, "");
  const filtered = owing.filter(c => c.name.toLowerCase().replace(/\s/g, "").includes(q) || c.phone.replace(/\s/g, "").includes(q));

  const reminder = (c: Customer) =>
    isBn
      ? `${c.name}, nkaebɔ: wo ka a ɛda hɔ wɔ ${settings.shopName} yɛ ₵${c.due.toLocaleString()}. Tua wɔ MTN MoMo so kɔ ${settings.phone}. Medaase!`
      : `Hello ${c.name}, a friendly reminder that your balance at ${settings.shopName} is ₵${c.due.toLocaleString()}. You can pay by MTN MoMo to ${settings.phone}. Thank you!`;

  const open = customers.find(c => c.id === openId) || null;

  // Bars compare each debt with the largest one
  const largest = owing[0]?.due || 1;
  const shown = showAll || q ? filtered : filtered.slice(0, BAR_ROWS);
  // The two debts that have waited longest
  const sinceTime = (c: Customer) => (c.dueSince ? dayWithoutYear(c.dueSince, Date.now(), true) : NaN);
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
        autoFocus={searching && !search}
        aria-label={isBn ? "Hwehwɛ" : "Search"}
        placeholder={isBn ? "Hwehwɛ din anaa fon nɔma" : "Search name or phone"}
        className="w-full h-[46px] pl-10 pr-3 text-[15px] bg-white border border-nv-200 rounded-xl placeholder:text-ink/40 focus:border-ink focus:outline-hidden focus:shadow-none!"
      />
    </div>
  );

  return (
    <PlainPage
      footer={
        <button onClick={() => setShowAdd(true)} className={plain.btn}>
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
              <BarRow light key={c.id} label={isBn ? c.nameBn : c.name} value={formatTaka(c.due)} share={(c.due / largest) * 100} onClick={() => setOpenId(c.id)} />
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
          isBn={isBn}
          onClose={() => setOpenId(null)}
          onCollect={(amount, account, note) => {
            recordCustomerPayment(open.id, amount, account, note);
            // Left open, the same button would at once offer the rest of the balance to a second tap
            setOpenId(null);
          }}
          formatTaka={formatTaka}
        />
      )}

      {showAdd && <NewDueSheet isBn={isBn} onClose={() => setShowAdd(false)} />}
    </PlainPage>
  );
}

/** Goods given on credit: who, how much, and what that makes them owe. */
function NewDueSheet({ isBn, onClose }: { isBn: boolean; onClose: () => void }) {
  const { customers, addCustomer, updateCustomer, formatTaka } = useApp();
  const [isNew, setIsNew] = useState(customers.length === 0);
  // Nobody is chosen for them: a due written down in a hurry must not land on the wrong person
  const [pickId, setPickId] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");

  const customer = isNew ? undefined : customers.find(c => c.id === pickId);
  const owesNow = customer?.due ?? 0;
  const added = Number(amount) || 0;
  const canSave = added > 0 && (isNew ? name.trim().length > 1 : !!customer);

  const save = () => {
    if (!canSave) return;
    if (customer) {
      updateCustomer(customer.id, {
        due: customer.due + added,
        totalPurchases: customer.totalPurchases + added,
        status: customer.status === "vip" ? "vip" : "due",
      });
    } else {
      if (!phoneFits(phone, isBn, true)) return;
      addCustomer({
        name: name.trim(),
        nameBn: name.trim(),
        phone: phone.trim(),
        address: "",
        totalPurchases: added,
        due: added,
        status: "due",
      });
    }
    onClose();
  };

  return (
    <PlainSheet
      isBn={isBn}
      // Closing the customer list goes back to the form, so nothing typed there is lost
      onClose={picking ? () => setPicking(false) : onClose}
      depth={picking ? 2 : 1}
      title={picking ? (isBn ? "Paw otɔfoɔ" : "Choose customer") : isBn ? "Ka foforɔ" : "New due"}
      footer={
        picking ? undefined : (
          <button onClick={save} disabled={!canSave} className={mainButton}>
            {isBn ? "Kora" : "Save"}
            {added > 0 ? ` · ${formatTaka(added)}` : ""}
          </button>
        )
      }
    >
      {picking ? (
        <CustomerPicker
          customers={customers}
          pickId={pickId}
          isBn={isBn}
          formatTaka={formatTaka}
          onPick={id => {
            setPickId(id);
            setPicking(false);
          }}
          onAddNew={text => {
            // What was typed is kept: a number as the phone, anything else as the name
            const isPhone = /^[+\d\s()-]+$/.test(text);
            setName(isPhone ? "" : text);
            setPhone(isPhone ? text : "");
            setIsNew(true);
            setPicking(false);
          }}
        />
      ) : (
        <>
          {isNew ? (
            <>
              <Field label={isBn ? "Din" : "Name"} value={name} onChange={setName} placeholder="Ama Serwaa" autoFocus={canType() && !name} />
              <Field label={isBn ? "Fon" : "Phone"} type="tel" value={phone} onChange={setPhone} placeholder="024 412 3456" autoFocus={canType() && !!name} end />
            </>
          ) : (
            <Row label={isBn ? "Otɔfoɔ" : "Customer"} onClick={() => setPicking(true)} end>
              {customer ? (isBn ? customer.nameBn : customer.name) : <span className="text-ink/55">{isBn ? "Paw" : "Choose"}</span>}
            </Row>
          )}
          <Hero label={isBn ? "Ɛbɛka" : "Will owe"}>{formatTaka(owesNow + added)}</Hero>
          <Stack parts={[{ value: owesNow }, { value: added, tone: "light" }]} />
          <div className="h-2" />
          {isNew ? null : (
            <Row label={isBn ? "Ɔde wo ka" : "Owes now"} dot="dark">
              {formatTaka(owesNow)}
            </Row>
          )}
          <Field label={isBn ? "Ka foforɔ" : "New due"} dot="light" money value={amount} onChange={setAmount} autoFocus={!isNew && canType()} />
          {customers.length > 0 ? (
            <button type="button" onClick={() => setIsNew(!isNew)} className={`${greenLink} mt-1.5 py-1.5 block`}>
              {isNew ? (isBn ? "Otɔfoɔ dada" : "Existing customer") : isBn ? "+ Otɔfoɔ foforɔ" : "+ New customer"}
            </button>
          ) : null}
        </>
      )}
    </PlainSheet>
  );
}

/**
 * The customer list inside the New due sheet: search by name or phone,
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
          autoFocus={canType()}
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

interface DueSheetProps {
  customer: Customer;
  message: string;
  isBn: boolean;
  onClose: () => void;
  onCollect: (amount: number, accountId: string, note?: string) => void;
  formatTaka: (n: number) => string;
}

/** One customer's due: remind them, or collect a payment. */
function DueSheet({ customer, message, isBn, onClose, onCollect, formatTaka }: DueSheetProps) {
  const [amount, setAmount] = useState(rawAmount(customer.due));
  const into = useAccountPick(isBn ? "Kɔ" : "Into");
  const lastPayment = useWhen(isBn).lastPayment(customer);
  const pay = Math.min(customer.due, Number(amount) || 0);

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? customer.nameBn : customer.name}
      footer={
        <button onClick={() => onCollect(pay, into.accountId)} disabled={pay <= 0} className={mainButton}>
          {isBn ? "Gye" : "Collect"} · {formatTaka(pay)}
        </button>
      }
      list={into.list}
      onPickClose={into.close}
    >
      <Hero
        end
        label={isBn ? "Ɔde wo ka" : "Owes you"}
        right={
          <span className="num">
            {[
              customer.dueSince ? `${isBn ? "Efi" : "Since"} ${customer.dueSince}` : "",
              lastPayment ? `${isBn ? "Tuaa a etwa to" : "last paid"} ${lastPayment}` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        }
      >
        {formatTaka(customer.due)}
      </Hero>

      {isPhoneNumber(customer.phone) ? (
        <>
          <Part>{isBn ? "Kae no" : "Send a reminder"}</Part>
          <ContactRow isBn={isBn} phone={customer.phone} message={message} ways={["whatsapp", "sms", "call"]} />
          <p className="num pt-3 text-[13px] leading-5 text-ink/55">{message}</p>
        </>
      ) : null}

      <div className="flex items-end justify-between">
        <Part>{isBn ? "Gye sika" : "Collect payment"}</Part>
        <span className="flex">
          <button type="button" onClick={() => setAmount(rawAmount(Math.round(customer.due / 2)))} className={`${greenLink} px-3 pt-3 pb-1`}>
            {isBn ? "Fa" : "Half"}
          </button>
          <button type="button" onClick={() => setAmount(rawAmount(customer.due))} className={`${greenLink} pl-3 pt-3 pb-1`}>
            {isBn ? "Nyinaa" : "Full"}
          </button>
        </span>
      </div>
      <Field label={isBn ? "Sika dodoɔ" : "Amount"} money value={amount} onChange={setAmount} />
      {into.accountLine(pay === 0 || pay >= customer.due)}
      {pay > 0 && pay < customer.due ? (
        <Row label={isBn ? "Ɛbɛka" : "Will still owe"} end>
          {formatTaka(customer.due - pay)}
        </Row>
      ) : null}
    </PlainSheet>
  );
}
