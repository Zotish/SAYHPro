import { useMemo, useState } from "react";
import {
  ArrowRightLeft, Calculator, Plus, Wallet, Smartphone, Landmark, ArrowDownLeft, FileText, Check,
  ArrowDown,
} from "lucide-react";
import { useApp, isReturn, paymentLabel, type Sale } from "../context/AppContext";
import { useKept } from "../context/Trail";
import BottomSheet from "../components/BottomSheet";
import DrawerCounts from "../components/DrawerCounts";
import DrawerSheet from "../components/DrawerSheet";
import PlainPage, { BarRow, Legend, ListRow, UTabs, plain } from "../components/PlainPage";
import RingList, { RingTotal } from "../components/RingList";
import PlainSheet, { Bars, Field, HeroField, Row as Line, greenLink, mainButton, rawAmount } from "../components/SheetKit";
import TapBars from "../components/TapBars";
import TitleBar, { BarAdd } from "../components/TitleBar";
import { shortName } from "../utils/avatar";
import { recordTime, startOfDay } from "../utils/erpCalculations";
import { returnMarks, returnWord } from "../utils/returns";

interface CashAccountsProps {
  lang: "en" | "bn";
  onBack?: () => void;
  setScreen?: (screen: string) => void;
}

const incomeCategories = [
  { id: "Sales", label: "Sale", labelBn: "Nnoɔma Tɔn" },
  { id: "Service", label: "Service fee", labelBn: "Adwuma ka" },
  { id: "Commission", label: "Commission", labelBn: "Kɔmihyɛn" },
  { id: "Delivery", label: "Delivery", labelBn: "Delivery" },
  { id: "Scrap", label: "Scrap sale", labelBn: "Nnoɔma dedaw" },
  { id: "Other", label: "Other", labelBn: "Foforɔ" },
];

/** Lines of a list before the rest fold behind "See all". */
const FIRST_LINES = 30;

/** Cash drawer, mobile money wallets and bank each get their own icon. */
const accountIcon = (id: string) => (id === "cash" ? Wallet : id === "bank" ? Landmark : Smartphone);

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";

export default function CashAccounts({ lang, setScreen }: CashAccountsProps) {
  const { accounts, transactions, sales, expenses, purchases, setCurrentInvoice, addCashDeposit, transferCash, can, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [sheet, setSheet] = useState<"income" | "add" | "transfer" | "count" | null>(null);
  const [saleId, setSaleId] = useKept<string | null>("money.sale", null);
  const selectedSale = sales.find(s => s.id === saleId) ?? null;
  const marks = useMemo(() => returnMarks(sales), [sales]);
  const [activeTab, setActiveTab] = useKept<"income" | "all" | "drawer">("money.tab", "income");
  const [showAll, setShowAll] = useKept("money.all", false);

  // Shared form state (each sheet resets what it uses when it opens)
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [accountId, setAccountId] = useState(accounts[0]?.id || "cash");
  // Add money: the owner's own money, or a loan (the two are booked differently)
  const [depositSource, setDepositSource] = useState<"capital" | "loan">("capital");
  const [fromId, setFromId] = useState(accounts[0]?.id || "cash");
  const [toId, setToId] = useState(accounts[1]?.id || "bank");

  const amountNum = Math.max(0, Number(amount) || 0);
  const nameOf = (a: { name: string; nameBn: string }) => (isBn ? shortName(a.nameBn) : a.name);
  const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);
  const totalIn = accounts.reduce((s, a) => s + a.in, 0);
  const totalOut = accounts.reduce((s, a) => s + a.out, 0);

  // Real money in / out for the last 7 days: sales in; expenses and supplier payments out
  const flowData = useMemo(() => {
    const DAY = 86400000;
    const today = startOfDay(new Date()).getTime();
    return Array.from({ length: 7 }, (_, i) => {
      const start = today - (6 - i) * DAY;
      const end = start + DAY;
      const within = (t: number) => t >= start && t < end;
      const daySales = sales.filter(s => within(recordTime(s)));
      const moneyIn = daySales.filter(s => !isReturn(s)).reduce((sum, s) => sum + (s.paid ?? s.grandTotal), 0);
      // Bills not paid yet have not left an account; later supplier payments are not part of the purchase day
      const moneyOut =
        daySales.filter(isReturn).reduce((sum, s) => sum - s.paid, 0) +
        expenses.filter(e => !e.unpaid && within(recordTime(e))).reduce((sum, e) => sum + e.amount, 0) +
        purchases.filter(p => within(new Date(p.date).getTime())).reduce((sum, p) => sum + (p.paidUpfront ?? p.paid), 0);
      const d = new Date(start);
      return {
        start,
        day: i === 6 ? (isBn ? "Ɛnnɛ" : "Today") : d.toLocaleDateString("en-US", { weekday: "short" }),
        in: Math.round(moneyIn),
        out: Math.round(moneyOut),
      };
    });
  }, [sales, expenses, purchases, isBn]);
  const weekIn = flowData.reduce((s, d) => s + d.in, 0);
  const weekOut = flowData.reduce((s, d) => s + d.out, 0);
  const net = weekIn - weekOut;
  const words = { in: isBn ? "Aba" : "In", out: isBn ? "Afiri" : "Out" };

  const openSheet = (kind: "income" | "add" | "transfer", preset?: { accountId?: string }) => {
    setAmount("");
    setNote("");
    setDepositSource("capital");
    setAccountId(preset?.accountId || accounts[0]?.id || "cash");
    if (kind === "transfer") {
      const from = preset?.accountId || accounts[0]?.id || "cash";
      setFromId(from);
      setToId(accounts.find(a => a.id !== from)?.id || from);
    }
    setSheet(kind);
  };

  const saveDeposit = () => {
    if (amountNum <= 0) return;
    addCashDeposit(accountId, amountNum, note.trim(), depositSource);
    setSheet(null);
  };
  const fromAcc = accounts.find(a => a.id === fromId);
  const transferError =
    fromId === toId
      ? isBn ? "Paw akawnt foforɔ" : "Pick two different accounts"
      : fromAcc && amountNum > fromAcc.balance
      ? `${isBn ? "Sika a ɛwɔ" : "Only"} ${formatTaka(fromAcc.balance)} ${isBn ? "wɔ" : "in"} ${fromAcc.name}`
      : null;
  const saveTransfer = () => {
    if (amountNum <= 0 || transferError) return;
    transferCash(fromId, toId, amountNum, note);
    setSheet(null);
  };

  /** Selectable account cards used by every money sheet. */
  const accountPicker = (value: string, onChange: (id: string) => void, exclude?: string) => (
    <div className="grid grid-cols-2 gap-2">
      {accounts
        .filter(a => a.id !== exclude)
        .map(a => {
          const Icon = accountIcon(a.id);
          const active = value === a.id;
          return (
            <button
              key={a.id}
              onClick={() => onChange(a.id)}
              className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left cursor-pointer min-w-0 ${
                active ? "border-em-500 bg-em-50/60 ring-2 ring-em-500/10" : "border-nv-200 bg-white hover:bg-nv-50"
              }`}
            >
              <span className="w-8 h-8 rounded-lg bg-white border border-nv-200 text-ink/70 flex items-center justify-center flex-shrink-0">
                <Icon size={16} />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-ink truncate">{isBn ? a.nameBn : a.name}</span>
                <span className="block num text-[11px] text-ink/55">{formatTaka(a.balance)}</span>
              </span>
            </button>
          );
        })}
    </div>
  );

  const amountInput = () => (
    <div className="relative">
      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-semibold text-ink/45">₵</span>
      <input
        type="number"
        inputMode="decimal"
        min="0"
        step="any"
        value={amount}
        onChange={e => setAmount(e.target.value)}
        placeholder="0"
        style={{ fontSize: 24 }}
        className="num w-full h-14 pl-10 pr-3 bg-nv-50 border border-nv-200 rounded-2xl font-extrabold text-ink focus:bg-white focus:border-em-600 focus:outline-hidden"
      />
    </div>
  );

  const footer = (text: string, onSave: () => void, disabled: boolean) => (
    <div className="flex gap-2">
      <button onClick={() => setSheet(null)} className="h-12 px-5 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer">
        {isBn ? "Gyae" : "Cancel"}
      </button>
      <button
        onClick={onSave}
        disabled={disabled}
        className="flex-1 h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
      >
        <Check size={18} /> {text}
      </button>
    </div>
  );

  /** What a sale brought in, and under it what became of the rest. */
  const received = (sale: Sale) => {
    if (isReturn(sale) || marks.has(sale.id)) return { value: isReturn(sale) ? formatTaka(sale.paid) : `+${formatTaka(sale.paid)}`, under: returnWord(marks.get(sale.id), isBn) };
    if (sale.due > 0 && sale.paid <= 0) return { value: formatTaka(sale.grandTotal), under: isBn ? "Bosea" : "On credit" };
    return { value: `+${formatTaka(sale.paid ?? sale.grandTotal)}`, under: sale.due > 0 ? `${isBn ? "Aka" : "Due"} ${formatTaka(sale.due)}` : "" };
  };
  const midnight = startOfDay(new Date()).getTime();
  const lines =
    activeTab === "drawer"
      ? []
      : activeTab === "income"
      ? sales.map(sale => {
          const { value, under } = received(sale);
          return (
            <ListRow
              key={sale.id}
              name={sale.customer}
              sub={[recordTime(sale) >= midnight ? "" : sale.date, sale.time, paymentLabel(sale.paymentMethod)].filter(Boolean).join(" · ")}
              value={value}
              valueSub={under}
              onClick={() => setSaleId(sale.id)}
            />
          );
        })
      : transactions.map(tx => (
          <ListRow
            key={tx.id}
            name={isBn ? tx.descBn || tx.desc : tx.desc}
            sub={[accounts.find(a => a.id.toUpperCase() === String(tx.account).toUpperCase())?.name || tx.account, tx.time, tx.by].filter(Boolean).join(" · ")}
            value={`${tx.type === "in" ? "+" : tx.type === "out" ? "−" : ""}${formatTaka(tx.amount)}`}
          />
        ));

  return (
    <PlainPage wide>
      <TitleBar>
        <BarAdd
          items={[
            { icon: ArrowDownLeft, label: isBn ? "Sika aba" : "Income", onClick: () => openSheet("income") },
            { icon: ArrowRightLeft, label: isBn ? "Mane" : "Transfer", onClick: () => openSheet("transfer") },
            { icon: Plus, label: isBn ? "Hyɛ mu" : "Deposit", onClick: () => openSheet("add") },
            ...(can("drawer") ? [{ icon: Calculator, label: isBn ? "Kan sika adaka" : "Count drawer", onClick: () => setSheet("count") }] : []),
          ]}
        />
      </TitleBar>
      <div className="hidden lg:flex justify-end gap-2">
        <button onClick={() => openSheet("income")} className={`${plain.btn} w-auto! px-5`}>
          {isBn ? "Sika aba" : "Income"}
        </button>
        <button onClick={() => openSheet("transfer")} className={plain.side}>
          {isBn ? "Mane" : "Transfer"}
        </button>
        <button onClick={() => openSheet("add")} className={plain.side}>
          {isBn ? "Hyɛ mu" : "Deposit"}
        </button>
        {can("drawer") && (
          <button onClick={() => setSheet("count")} className={plain.side}>
            {isBn ? "Kan sika adaka" : "Count drawer"}
          </button>
        )}
      </div>

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:gap-x-10 lg:items-start">
        {/* Where the money sits. Tap an account to put money in it */}
        <div className="min-w-0 flex flex-col gap-5">
          <RingList
            size={124}
            items={accounts.map(a => ({ name: nameOf(a), value: a.balance }))}
            order={accounts.map(nameOf)}
            format={formatTaka}
            otherLabel={isBn ? "Afoforɔ" : "Other"}
            showZero
            onSelect={name => {
              const acc = accounts.find(a => nameOf(a) === name);
              if (acc) openSheet("add", { accountId: acc.id });
            }}
          >
            <RingTotal label={isBn ? "Sika nyinaa" : "Balance"}>{formatTaka(totalBalance)}</RingTotal>
          </RingList>
          <div className="flex flex-col gap-3">
            <BarRow label={isBn ? "Aba mu" : "Money in"} value={formatTaka(totalIn)} share={(totalIn / Math.max(1, totalIn, totalOut)) * 100} />
            <BarRow label={isBn ? "Afiri mu" : "Money out"} value={formatTaka(totalOut)} share={(totalOut / Math.max(1, totalIn, totalOut)) * 100} light />
          </div>
        </div>

        {/* The last 7 days, real figures */}
        <div className="min-w-0 flex flex-col gap-2.5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className={`num ${plain.label}`}>{isBn ? "Nna 7 sika akɔneaba" : "Cash flow · 7 days"}</h2>
            <span className={`num text-[15px] font-medium ${net >= 0 ? "text-em-700" : "text-ink"}`}>
              {net > 0 ? "+" : net < 0 ? "−" : ""}
              {formatTaka(Math.abs(net))}
            </span>
          </div>
          <TapBars
            height={104}
            tones={["bg-em-700", "bg-em-300"]}
            bars={flowData.map((d, i) => ({
              key: d.start,
              tick: d.day,
              name: d.day,
              amount: `${words.in} ${formatTaka(d.in)} · ${words.out} ${formatTaka(d.out)}`,
              values: [d.in, d.out],
              now: i === flowData.length - 1,
            }))}
          />
          <Legend
            items={[
              { label: words.in, tone: "bg-em-700", value: formatTaka(weekIn) },
              { label: words.out, tone: "bg-em-300", value: formatTaka(weekOut) },
            ]}
          />
        </div>
      </div>

      <div>
        <UTabs
          fit
          items={[
            { id: "income", label: isBn ? "Sika aba" : "Income" },
            { id: "all", label: isBn ? "Nhoma" : "Ledger" },
            { id: "drawer", label: isBn ? "Sika adaka" : "Drawer" },
          ]}
          value={activeTab}
          onChange={setActiveTab}
        />
        {activeTab === "drawer" ? (
          <DrawerCounts isBn={isBn} onCount={() => setSheet("count")} />
        ) : lines.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink/55">
            {activeTab === "income" ? (isBn ? "Sika kyerɛw biara nni hɔ" : "No income yet") : isBn ? "Biribiara nni hɔ" : "No entries yet"}
          </p>
        ) : (
          <>
            {showAll ? lines : lines.slice(0, FIRST_LINES)}
            {!showAll && lines.length > FIRST_LINES && (
              <button onClick={() => setShowAll(true)} className={`${plain.link} block py-3`}>
                {isBn ? "Hwɛ nyinaa" : "See all"} <span className="num">{tNum(lines.length)}</span>
              </button>
            )}
          </>
        )}
      </div>

      {sheet === "income" && <MoneyInSheet isBn={isBn} onClose={() => setSheet(null)} />}
      {sheet === "count" && <DrawerSheet isBn={isBn} onClose={() => setSheet(null)} />}

      {/* ---------------- Deposit ---------------- */}
      <BottomSheet
        open={sheet === "add"}
        onClose={() => setSheet(null)}
        title={isBn ? "Hyɛ sika mu" : "Add money"}
        footer={footer(amountNum > 0 ? `${isBn ? "Fa" : "Add"} ${formatTaka(amountNum)}` : isBn ? "Ka sika dodoɔ" : "Enter an amount", saveDeposit, amountNum <= 0)}
      >
        <div className="space-y-5">
          {/* The owner's own money is capital; a loan must be paid back */}
          <div className="grid grid-cols-2 gap-2">
            {([
              { id: "capital", label: "My own money", labelBn: "Me ara me sika" },
              { id: "loan", label: "Loan", labelBn: "Bosea" },
            ] as const).map(t => (
              <button
                key={t.id}
                onClick={() => setDepositSource(t.id)}
                className={`py-1.5 rounded-xl border text-xs text-center cursor-pointer ${
                  depositSource === t.id ? "border-em-600 bg-em-50 text-ink font-medium" : "border-nv-200 bg-white text-ink/70"
                }`}
              >
                {isBn ? t.labelBn : t.label}
              </button>
            ))}
          </div>
          <div>
            <label className={label}>{isBn ? "Akawnt" : "Account"}</label>
            {accountPicker(accountId, setAccountId)}
          </div>
          <div>
            <label className={label}>{isBn ? "Sika dodoɔ" : "Amount"}</label>
            {amountInput()}
          </div>
          <div>
            <label className={label}>
              {depositSource === "loan" ? (isBn ? "Deɛ ɔbɔɔ wo bosea" : "Lender") : isBn ? "Ɛfiri he" : "Where it came from"}{" "}
              <span className="font-normal text-ink/40">({isBn ? "sɛ ɛwɔ hɔ" : "optional"})</span>
            </label>
            <input
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder={depositSource === "loan" ? "e.g. Ecobank" : "e.g. Owner added cash"}
              className={field}
            />
          </div>
        </div>
      </BottomSheet>

      {/* ---------------- Transfer ---------------- */}
      <BottomSheet
        open={sheet === "transfer"}
        onClose={() => setSheet(null)}
        title={isBn ? "Mane sika" : "Move money"}
        footer={footer(amountNum > 0 ? `${isBn ? "Mane" : "Move"} ${formatTaka(amountNum)}` : isBn ? "Ka sika dodoɔ" : "Enter an amount", saveTransfer, amountNum <= 0 || !!transferError)}
      >
        <div className="space-y-4">
          <div>
            <label className={label}>{isBn ? "Firi" : "From"}</label>
            {accountPicker(fromId, id => {
              setFromId(id);
              if (id === toId) setToId(accounts.find(a => a.id !== id)?.id || id);
            })}
          </div>
          <div className="flex justify-center">
            <span className="w-9 h-9 rounded-full bg-white border border-nv-200 flex items-center justify-center text-ink/60">
              <ArrowDown size={17} />
            </span>
          </div>
          <div>
            <label className={label}>{isBn ? "Kɔ" : "To"}</label>
            {accountPicker(toId, setToId, fromId)}
          </div>
          <div>
            <div className="flex items-baseline justify-between">
              <label className={label}>{isBn ? "Sika dodoɔ" : "Amount"}</label>
              {fromAcc && fromAcc.balance > 0 && (
                <button onClick={() => setAmount(String(fromAcc.balance))} className="text-xs font-semibold text-em-700 cursor-pointer">
                  {isBn ? "Ne nyinaa" : "All"} · <span className="num">{formatTaka(fromAcc.balance)}</span>
                </button>
              )}
            </div>
            {amountInput()}
            {amountNum > 0 && transferError && <p className="text-xs text-ink mt-2">{transferError}</p>}
          </div>
        </div>
      </BottomSheet>

      {/* ---------------- One sale ---------------- */}
      <BottomSheet
        open={!!selectedSale}
        onClose={() => setSaleId(null)}
        title={selectedSale?.customer || ""}
        footer={
          setScreen && selectedSale ? (
            <button
              onClick={() => {
                setCurrentInvoice(selectedSale);
                setScreen("invoice");
              }}
              className="w-full h-12 rounded-xl bg-ink hover:bg-ink/90 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <FileText size={17} /> {isBn ? "Hwɛ invois no" : "View receipt"}
            </button>
          ) : undefined
        }
      >
        {selectedSale && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-em-50/70 border border-em-100 p-4">
              <div className="text-xs text-ink/55">{isReturn(selectedSale) ? (isBn ? "Sika asan akɔ" : "Given back") : isBn ? "Sika a aba" : "Received"}</div>
              <div className="num text-2xl font-extrabold text-em-800">
                {isReturn(selectedSale) ? formatTaka(-selectedSale.paid) : `+${formatTaka(selectedSale.paid ?? selectedSale.grandTotal)}`}
              </div>
              {selectedSale.due > 0 && (
                <div className="num text-xs font-semibold text-ink mt-0.5">
                  {formatTaka(selectedSale.due)} {isBn ? "da so aka" : "still owed by the customer"}
                </div>
              )}
              <div className="text-xs text-ink/60 mt-1">
                {paymentLabel(selectedSale.paymentMethod)}
                {selectedSale.customerPhone ? ` · ${selectedSale.customerPhone}` : ""}
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-ink/70 mb-1">
                {isBn ? "Nneɛma" : "Items"} {tNum(selectedSale.items.length)}
              </div>
              <div className="divide-y divide-nv-100">
                {selectedSale.items.map((item, idx) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{isBn ? item.nameBn : item.name}</div>
                      <div className="num text-xs text-ink/55">
                        {tNum(Math.abs(item.qty))} × {formatTaka(item.price)}
                      </div>
                    </div>
                    <span className="num text-sm font-bold text-ink">{formatTaka(item.price * Math.abs(item.qty))}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-1.5 pt-3 border-t border-nv-100 text-sm">
              <Row label={isBn ? "Nketewa" : "Subtotal"} value={formatTaka(Math.abs(selectedSale.subtotal))} />
              {selectedSale.discount !== 0 && <Row label={isBn ? "Te so" : "Discount"} value={`−${formatTaka(Math.abs(selectedSale.discount))}`} />}
              {selectedSale.vat !== 0 && <Row label="VAT" value={formatTaka(Math.abs(selectedSale.vat))} />}
              <div className="flex justify-between pt-1.5 font-bold text-ink">
                <span>{isBn ? "Ne nyinaa" : "Total"}</span>
                <span className="num">{formatTaka(Math.abs(selectedSale.grandTotal))}</span>
              </div>
            </div>
          </div>
        )}
      </BottomSheet>
    </PlainPage>
  );
}

/** Money that came in: how much, and the account it went to, picked from the bars. */
function MoneyInSheet({ isBn, onClose }: { isBn: boolean; onClose: () => void }) {
  const { accounts, addCashDeposit, formatTaka, lastSaleIncome } = useApp();
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState(accounts[0]?.id || "cash");
  const [categoryId, setCategoryId] = useState(incomeCategories[0].id);
  const [from, setFrom] = useState("");
  const [note, setNote] = useState("");
  const [picking, setPicking] = useState(false);

  const received = Number(amount) || 0;
  const category = incomeCategories.find(c => c.id === categoryId) || incomeCategories[0];

  const save = () => {
    if (received <= 0) return;
    const payer = from.trim() || (isBn ? "Otɔfoɔ" : "Walk-in customer");
    addCashDeposit(accountId, received, `${category.label} - ${payer}${note.trim() ? ` (${note.trim()})` : ""}`, "income");
    onClose();
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Sika a aba" : "Money in"}
      footer={
        <button onClick={save} disabled={received <= 0} className={mainButton}>
          {isBn ? "Kora" : "Save"}
          {received > 0 ? ` · ${formatTaka(received)}` : ""}
        </button>
      }
      list={
        picking
          ? {
              title: isBn ? "Ɛfiri he" : "Type",
              value: category.id,
              items: incomeCategories.map(c => ({ id: c.id, label: isBn ? c.labelBn : c.label })),
              onPick: id => {
                setCategoryId(id);
                setPicking(false);
              },
            }
          : null
      }
      onPickClose={() => setPicking(false)}
    >
      <HeroField
        label={isBn ? "Sika dodoɔ" : "Amount"}
        value={amount}
        onChange={setAmount}
        autoFocus
        right={
          lastSaleIncome ? (
            <button
              type="button"
              onClick={() => {
                setAmount(rawAmount(lastSaleIncome));
                if (!from) setFrom(isBn ? "POS tɔn" : "POS sale");
              }}
              className={`${greenLink} num`}
            >
              {isBn ? "Fa tɔn a etwa to" : "Last sale"} {formatTaka(lastSaleIncome)}
            </button>
          ) : null
        }
      />
      <Bars
        format={formatTaka}
        onPick={setAccountId}
        rows={[...accounts]
          .sort((x, y) => y.balance - x.balance)
          .map(a => ({ id: a.id, label: isBn ? a.nameBn : a.name, value: a.balance, added: a.id === accountId ? received : 0, on: a.id === accountId }))}
      />
      <div className="h-2" />
      <Line label={isBn ? "Ɛfiri he" : "Type"} onClick={() => setPicking(true)}>
        {isBn ? category.labelBn : category.label}
      </Line>
      <Field label={isBn ? "Ɛfiri hwan hɔ" : "From"} value={from} onChange={setFrom} placeholder="Kwame Mensah" />
      <Field label={isBn ? "Nkyerɛkyerɛmu" : "Note"} value={note} onChange={setNote} placeholder={isBn ? "Fa ka ho" : "Add"} end />
    </PlainSheet>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-ink/65">
      <span>{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}

