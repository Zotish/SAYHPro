import { useState } from "react";
import { Plus } from "lucide-react";
import { useApp, isReturn, Customer, Sale } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { usePaidNow } from "../context/usePaidNow";
import { useWhen } from "../context/useWhen";
import ContactRow from "../components/ContactRow";
import CustomerCard from "../components/CustomerCard";
import EditDelete from "../components/EditDelete";
import usePageSearch from "../components/PageSearch";
import PlainPage, { Figure, Legend, ListRow, Split, UTabs, counted, plain } from "../components/PlainPage";
import Ring from "../components/Ring";
import PlainSheet, { Ends, Field, Hero, MainButton, Part, Row, Stack, greenLink, rawAmount } from "../components/SheetKit";
import TitleBar, { BarIcon } from "../components/TitleBar";
import { toast } from "../components/Toast";
import useAccountPick from "../components/useAccountPick";
import { isPhoneNumber } from "../utils/auth";
import { initialsOf } from "../utils/avatar";
import { phoneFits } from "../utils/phoneCheck";
import { cardOf } from "../utils/points";
import { returnMarks, returnWord } from "../utils/returns";

interface CustomersProps {
  lang: "en" | "bn";
  setScreen: (s: string, focusId?: number) => void;
  onBack?: () => void;
  /** Open this customer's sheet straight away (from their chat). */
  focusId?: number;
}

export default function Customers({ lang, setScreen, focusId }: CustomersProps) {
  const { customers, sales, settings, deleteCustomer, recordCustomerPayment, setCurrentInvoice, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  const paidNow = usePaidNow();

  const [search, setSearch] = useKept("customers.search", "");
  const { searchIcon, searchBelow, searchField } = usePageSearch({ isBn, value: search, onChange: setSearch, placeholder: isBn ? "Hwehwɛ din anaa fon nɔma" : "Search name or phone" });
  const [filter, setFilter] = useKept<"all" | "owe" | "vip">("customers.filter", "all");
  const [openId, setOpenId] = useKept<number | null>("customers.open", focusId ?? null);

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
    { title: isBn ? "Wɔde ka" : "Owe you", of: "", people: filtered.filter(c => c.due > 0) },
    // Nothing is owed here: the amounts are what they have bought
    { title: isBn ? "Wɔatua" : "Paid up", of: isBn ? "Wɔatɔ" : "Bought", people: filtered.filter(c => c.due <= 0) },
  ].filter(g => g.people.length > 0);

  const open = customers.find(c => c.id === openId) || null;

  return (
    <PlainPage
      bar={
        <>
          {searchField}
          <button onClick={() => setShowAdd(true)} className={plain.headMain}>
            {isBn ? "Otɔfoɔ Foforɔ" : "Add Customer"}
          </button>
        </>
      }
    >
      <TitleBar>
        {searchIcon}
        <BarIcon icon={Plus} label={isBn ? "Otɔfoɔ Foforɔ" : "Add Customer"} onClick={() => setShowAdd(true)} />
      </TitleBar>
      {searchBelow}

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

      <Split
        folded={!!q}
        side={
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
        }
      >
        {groups.map(g => (
          <section key={g.title}>
            <h2 className={plain.section}>
              {g.title}
              <span className="font-normal">{g.of}</span>
            </h2>
            <div className="mt-5 grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 xl:max-[1400px]:grid-cols-5 gap-x-1 gap-y-4">
              {g.people.map(c => (
                <CustomerFace key={c.id} customer={c} name={isBn ? c.nameBn : c.name} amount={formatTaka(c.due || c.totalPurchases)} onClick={() => setOpenId(c.id)} />
              ))}
            </div>
          </section>
        ))}
        {filtered.length === 0 && <p className="py-8 text-center text-sm text-ink/55">{isBn ? "Otɔfoɔ biara nni hɔ" : "No customers here"}</p>}
      </Split>

      {/* ---------------- One customer ---------------- */}
      {open && !editing && (
        <CustomerSheet
          key={`${open.id}-${open.due}`}
          customer={open}
          sales={sales.filter(s => s.customer === open.name).map(paidNow)}
          isBn={isBn}
          onClose={() => setOpenId(null)}
          onCollect={(amount, account) => {
            recordCustomerPayment(open.id, amount, account);
            // Left open, the same button would at once offer the rest of the balance to a second tap
            setOpenId(null);
          }}
          onEdit={() => setEditing(true)}
          onDelete={() => {
            if (deleteCustomer(open.id)) setOpenId(null);
          }}
          onChat={isPhoneNumber(open.phone) ? () => setScreen("messages", open.id) : undefined}
          onReceipt={sale => {
            setCurrentInvoice(sale);
            setScreen("invoice");
          }}
          givesPoints={!!settings.pointsPct}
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
      <span className="h-4 text-xs leading-4 text-ink/55">{customer.status === "vip" ? "VIP" : ""}</span>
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
  const [note, setNote] = useState(customer?.note || "");
  const [owes, setOwes] = useState("");
  const due = Number(owes) || 0;
  const need = name.trim().length < 2 && (isBn ? "Din" : "Name");

  const save = () => {
    if (need || !phoneFits(phone, isBn, true)) return;
    if (customer) {
      const now = { name: name.trim(), phone: phone.trim(), address: address.trim(), note: note.trim() || undefined };
      // Sales find their customer by name, so no two may share one
      if (customers.some(c => c.id !== customer.id && c.name.toLowerCase() === now.name.toLowerCase())) {
        toast({ type: "warning", lead: now.name, title: isBn ? "wɔ hɔ dada" : "is already listed" });
        return;
      }
      updateCustomer(customer.id, now.name === customer.name ? now : { ...now, nameBn: now.name });
      onClose();
      return;
    }
    addCustomer({ name: name.trim(), nameBn: name.trim(), phone: phone.trim(), address: address.trim(), note: note.trim() || undefined, due, status: due > 0 ? "due" : "new" });
    onClose();
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      onBack={onBack}
      title={customer ? (isBn ? "Sesa otɔfoɔ" : "Edit customer") : isBn ? "Otɔfoɔ foforɔ" : "New customer"}
      footer={
        <MainButton isBn={isBn} onClick={save} need={need}>
          {isBn ? "Kora" : "Save customer"}
        </MainButton>
      }
    >
      <Field label={isBn ? "Din" : "Name"} value={name} onChange={setName} placeholder="Ama Serwaa" autoFocus={!customer} />
      <Field label={isBn ? "Fon" : "Phone"} type="tel" value={phone} onChange={setPhone} placeholder="024 412 3456" />
      <Field label={isBn ? "Beaeɛ" : "Area"} value={address} onChange={setAddress} placeholder="Osu, Accra" />
      <Field label={isBn ? "Nkyerɛkyerɛmu" : "Note"} value={note} onChange={setNote} placeholder={isBn ? "Fa ka ho" : "Add"} end={!!customer} />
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

interface CustomerSheetProps {
  customer: Customer;
  sales: Sale[];
  isBn: boolean;
  onClose: () => void;
  onCollect: (amount: number, accountId: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  onChat?: () => void;
  onReceipt: (sale: Sale) => void;
  givesPoints: boolean;
  formatTaka: (n: number) => string;
  tNum: (n: number | string) => string;
}

/** One customer: contact, what they owe, recent purchases, collect payment. */
function CustomerSheet({ customer, sales, isBn, onClose, onCollect, onEdit, onDelete, onChat, onReceipt, givesPoints, formatTaka, tNum }: CustomerSheetProps) {
  const marks = returnMarks(sales);
  const when = useWhen(isBn);
  const [amount, setAmount] = useState(rawAmount(customer.due));
  const into = useAccountPick(isBn ? "Kɔ" : "Into");
  const owes = customer.due > 0;
  const pay = Math.min(customer.due, Number(amount) || 0);
  const lastVisit = when.lastVisit(customer);
  const [page, setPage] = useKept<"main" | "card" | "bought">("customers.page", "main");
  const toMain = () => setPage("main");
  const leave = () => {
    toMain();
    onClose();
  };

  const purchase = (s: Sale) => (
    <ListRow
      key={s.id}
      tight
      leads
      name={`${s.date} · ${s.time}`}
      sub={
        <>
          {isBn ? "Nneɛma" : "Items"} {tNum(s.items.length)}
          {isReturn(s) || marks.has(s.id) ? ` · ${returnWord(marks.get(s.id), isBn)}` : s.due > 0 ? ` · ${isBn ? "bosea" : "on credit"}` : ""}
        </>
      }
      value={formatTaka(s.grandTotal)}
      onClick={() => onReceipt(s)}
    />
  );

  if (page === "card") return <CustomerCard customer={customer} isBn={isBn} depth={2} onBack={toMain} onClose={leave} />;
  if (page === "bought")
    return (
      <PlainSheet isBn={isBn} page="bought" onClose={leave} onBack={toMain} title={`${isBn ? "Wɔatɔ" : "Purchases"} · ${isBn ? customer.nameBn : customer.name}`}>
        {sales.map(purchase)}
      </PlainSheet>
    );

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? customer.nameBn : customer.name}
      footer={
        owes ? (
          <MainButton isBn={isBn} onClick={() => onCollect(pay, into.accountId)} need={pay <= 0 && (isBn ? "Sika dodoɔ" : "Amount")}>
            {isBn ? "Gye" : "Collect"} · {formatTaka(pay)}
          </MainButton>
        ) : undefined
      }
      list={into.list}
      onPickClose={into.close}
    >
      {customer.phone ? <div className="num pb-1 text-sm text-ink/55">{customer.phone}</div> : null}
      {customer.note ? <div className="pb-2 text-[15px] leading-snug text-ink break-words">{customer.note}</div> : null}
      <ContactRow isBn={isBn} phone={customer.phone} ways={["call", "whatsapp", "chat"]} onChat={onChat} />
      <div className="h-4" />
      <Hero
        label={owes ? (isBn ? "Ɔde wo ka" : "Owes you") : isBn ? "Aka biara nni hɔ" : "Nothing owed"}
        right={
          owes && customer.dueSince ? (
            <span className="num">
              {isBn ? "Efi" : "Since"} {customer.dueSince}
            </span>
          ) : null
        }
      >
        {formatTaka(customer.due)}
      </Hero>
      <Row label={isBn ? "Wɔatɔ" : "Bought"}>{formatTaka(customer.totalPurchases)}</Row>
      <Row label={isBn ? "Mpɛn" : "Visits"}>{tNum(customer.visits)}</Row>
      <Row label={isBn ? "Bae a etwa to" : "Last visit"}>{lastVisit || "—"}</Row>
      <Row label={isBn ? "Kaad" : "Card"} onClick={() => setPage("card")}>
        {givesPoints || customer.points ? `${tNum(customer.points || 0)} ${customer.points === 1 ? "point" : "points"}` : cardOf(customer)}
      </Row>

      {sales.length > 0 ? (
        <>
          <Part>{isBn ? "Deɛ wɔtɔɔ nnansa yi" : "Recent purchases"}</Part>
          {sales.slice(0, 5).map(purchase)}
          {sales.length > 5 ? (
            <button type="button" onClick={() => setPage("bought")} className={`${greenLink} h-11 pr-6`}>
              {isBn ? "Hwɛ nyinaa" : "See all"} <span className="num">{tNum(sales.length)}</span>
            </button>
          ) : null}
        </>
      ) : null}

      {owes ? (
        <>
          <Part>{isBn ? "Gye sika" : "Collect payment"}</Part>
          <Field label={isBn ? "Sika dodoɔ" : "Amount"} money value={amount} onChange={setAmount} />
          {into.accountLine()}
        </>
      ) : null}

      <div className="pt-2">
        <EditDelete isBn={isBn} what="customer" whatBn="otɔfoɔ" onEdit={onEdit} onDelete={onDelete} />
      </div>
    </PlainSheet>
  );
}
