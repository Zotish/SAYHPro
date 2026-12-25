import { useMemo, useState } from "react";
import {
  ArrowRightLeft, Calculator, Plus, Wallet, Smartphone, Landmark, ArrowDownLeft, ArrowUpRight, Receipt, ChevronRight, FileText, Check,
  ArrowDown,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { useApp, isReturn, paymentLabel } from "../context/AppContext";
import { useKept } from "../context/Trail";
import BottomSheet from "../components/BottomSheet";
import DonutBreakdown from "../components/DonutBreakdown";
import DrawerCounts from "../components/DrawerCounts";
import DrawerSheet from "../components/DrawerSheet";
import { UTabs } from "../components/PlainPage";
import PlainSheet, { Bars, Field, HeroField, Row as Line, greenLink, mainButton, rawAmount } from "../components/SheetKit";
import TitleBar, { BarAdd } from "../components/TitleBar";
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

  // Shared form state (each sheet resets what it uses when it opens)
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [accountId, setAccountId] = useState(accounts[0]?.id || "cash");
  // Add money: the owner's own money, or a loan (the two are booked differently)
  const [depositSource, setDepositSource] = useState<"capital" | "loan">("capital");
  const [fromId, setFromId] = useState(accounts[0]?.id || "cash");
  const [toId, setToId] = useState(accounts[1]?.id || "bank");

  const amountNum = Math.max(0, Number(amount) || 0);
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
        day: i === 6 ? (isBn ? "Ɛnnɛ" : "Today") : d.toLocaleDateString("en-US", { weekday: "short" }),
        in: Math.round(moneyIn),
        out: Math.round(moneyOut),
      };
    });
  }, [sales, expenses, purchases, isBn]);
  const weekIn = flowData.reduce((s, d) => s + d.in, 0);
  const weekOut = flowData.reduce((s, d) => s + d.out, 0);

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

  return (
    <div className="p-3 sm:p-6 space-y-4 sm:space-y-5 pb-6 lg:pb-8">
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
        <button
          onClick={() => openSheet("income")}
          className="h-10 px-4 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <ArrowDownLeft size={16} /> {isBn ? "Sika aba" : "Income"}
        </button>
        <button
          onClick={() => openSheet("transfer")}
          className="h-10 px-4 rounded-xl bg-white border border-nv-200 hover:bg-nv-50 active:bg-nv-100 text-ink text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <ArrowRightLeft size={15} /> {isBn ? "Mane" : "Transfer"}
        </button>
        <button
          onClick={() => openSheet("add")}
          className="h-10 px-4 rounded-xl bg-white border border-nv-200 hover:bg-nv-50 active:bg-nv-100 text-ink text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Plus size={16} /> {isBn ? "Hyɛ mu" : "Deposit"}
        </button>
        {can("drawer") && (
          <button
            onClick={() => setSheet("count")}
            className="h-10 px-4 rounded-xl bg-white border border-nv-200 hover:bg-nv-50 active:bg-nv-100 text-ink text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Calculator size={15} /> {isBn ? "Kan sika adaka" : "Count drawer"}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-start">
      {/* Total balance — one soft colour, no icons */}
      <div className="rounded-2xl bg-em-50 border border-em-100 text-ink px-4 py-4 sm:px-5 sm:py-5">
        <div className="text-[13px] font-medium text-ink/60">{isBn ? "Sika nyinaa" : "Balance"}</div>
        <div className="num text-xl sm:text-2xl font-medium tracking-tight mt-0.5">{formatTaka(totalBalance)}</div>
        <div className="grid grid-cols-2 mt-3.5 pt-3 border-t border-em-200/70">
          <div>
            <div className="text-[11px] text-ink/50">{isBn ? "Aba mu" : "Money in"}</div>
            <div className="num text-sm font-semibold mt-0.5">{formatTaka(totalIn)}</div>
          </div>
          <div className="pl-4 border-l border-em-200/70">
            <div className="text-[11px] text-ink/50">{isBn ? "Afiri mu" : "Money out"}</div>
            <div className="num text-sm font-semibold mt-0.5">{formatTaka(totalOut)}</div>
          </div>
        </div>
      </div>

      {/* Where the money sits */}
      <div className="bg-white rounded-2xl border border-nv-200">
        <div className="flex items-baseline justify-between px-4 sm:px-5 pt-4 pb-1">
          <h3 className="font-display font-bold text-ink text-sm">{isBn ? "Akawnt" : "Accounts"}</h3>
          <span className="text-xs text-ink/45">{tNum(accounts.length)}</span>
        </div>
        <div className="px-4 sm:px-5 pt-2 pb-3">
          <DonutBreakdown
            items={accounts.map(a => ({ name: isBn ? a.nameBn : a.name, value: a.balance }))}
            order={accounts.map(a => (isBn ? a.nameBn : a.name))}
            centerLabel={isBn ? "Nyinaa" : "Total"}
            centerValue={formatTaka(totalBalance)}
            format={v => formatTaka(v)}
            showZero
            onSelect={name => {
              const acc = accounts.find(a => (isBn ? a.nameBn : a.name) === name);
              if (acc) openSheet("add", { accountId: acc.id });
            }}
            emptyText={isBn ? "Sika biara nni akawnt mu" : "No money in your accounts yet"}
          />
        </div>
      </div>

      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* Cash flow chart — last 7 days, real figures */}
        <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs p-4 sm:p-5 min-w-0">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <h3 className="font-display font-bold text-ink text-sm">{isBn ? "Nna 7 sika akɔneaba" : "Cash flow · 7 days"}</h3>
              <div className="text-xs text-ink/55 mt-0.5">
                {isBn ? "Ɛkaa" : "Net"}{" "}
                <span className={`num font-semibold ${weekIn - weekOut >= 0 ? "text-em-700" : "text-ink"}`}>
                  {weekIn - weekOut >= 0 ? "+" : "−"}
                  {formatTaka(Math.abs(weekIn - weekOut))}
                </span>
              </div>
            </div>
            <div className="flex flex-col items-end gap-1 text-[11px] text-ink/60">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-em-600" /> {isBn ? "Aba" : "In"} <span className="num font-semibold text-ink">{formatTaka(weekIn)}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-red-300" /> {isBn ? "Afiri" : "Out"} <span className="num font-semibold text-ink">{formatTaka(weekOut)}</span>
              </span>
            </div>
          </div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={flowData} barGap={2} margin={{ top: 4, right: 0, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#EEF2F6" />
                <XAxis dataKey="day" tick={{ fontSize: 10, fill: "#94A3B8" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: "#94A3B8" }} tickFormatter={v => (v >= 1000 ? `${Number((v / 1000).toFixed(1))}k` : String(v))} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: "#F1F5F9" }} formatter={(v: any, n: any) => [formatTaka(Number(v)), n === "in" ? "In" : "Out"]} />
                <Bar dataKey="in" fill="#16A34A" radius={[4, 4, 0, 0]} maxBarSize={16} />
                <Bar dataKey="out" fill="#FCA5A5" radius={[4, 4, 0, 0]} maxBarSize={16} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Income & ledger */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden min-w-0">
          <h3 className="hidden lg:block px-4 pt-3.5 font-display font-bold text-sm text-ink">{isBn ? "Sika kyerɛw" : "Money register"}</h3>
          <UTabs
            fit
            className="px-4 pt-3"
            items={[
              { id: "income", label: isBn ? "Sika aba" : "Income" },
              { id: "all", label: isBn ? "Nhoma" : "Ledger" },
              { id: "drawer", label: isBn ? "Sika adaka" : "Drawer" },
            ]}
            value={activeTab}
            onChange={setActiveTab}
          />

          <div className="divide-y divide-nv-100 overflow-y-auto max-h-[440px]">
            {activeTab === "drawer" ? (
              <DrawerCounts isBn={isBn} onCount={() => setSheet("count")} />
            ) : activeTab === "income" ? (
              sales.length === 0 ? (
                <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Sika kyerɛw biara nni hɔ" : "No income yet"}</div>
              ) : (
                sales.map(sale => (
                  <button
                    key={sale.id}
                    onClick={() => setSaleId(sale.id)}
                    className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-nv-50 active:bg-nv-50 cursor-pointer"
                  >
                    <div className="w-10 h-10 rounded-full bg-white border border-nv-200 text-ink/60 flex items-center justify-center flex-shrink-0">
                      <Receipt size={17} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{sale.customer}</div>
                      <div className="text-xs text-ink/50 truncate mt-0.5">
                        {sale.date} · {sale.time} · {paymentLabel(sale.paymentMethod)}
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      {isReturn(sale) || marks.has(sale.id) ? (
                        <>
                          <div className={`num text-sm font-bold ${isReturn(sale) ? "text-ink" : marks.get(sale.id) === "all" ? "text-ink/45" : "text-em-700"}`}>{isReturn(sale) ? formatTaka(sale.paid) : `+${formatTaka(sale.paid)}`}</div>
                          <div className="text-[11px] font-semibold text-ink">{returnWord(marks.get(sale.id), isBn)}</div>
                        </>
                      ) : sale.due > 0 && sale.paid <= 0 ? (
                        <>
                          <div className="num text-sm font-bold text-ink/45">{formatTaka(sale.grandTotal)}</div>
                          <div className="text-[11px] font-semibold text-ink">{isBn ? "Bosea" : "On credit"}</div>
                        </>
                      ) : (
                        <>
                          <div className="num text-sm font-bold text-em-700">+{formatTaka(sale.paid ?? sale.grandTotal)}</div>
                          {sale.due > 0 && <div className="num text-[11px] font-semibold text-ink">{isBn ? "Aka" : "Due"} {formatTaka(sale.due)}</div>}
                        </>
                      )}
                    </div>
                    <ChevronRight size={15} className="hidden sm:block text-ink/40 flex-shrink-0" />
                  </button>
                ))
              )
            ) : transactions.length === 0 ? (
              <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Biribiara nni hɔ" : "No entries yet"}</div>
            ) : (
              transactions.map(tx => {
                const Icon = tx.type === "in" ? ArrowDownLeft : tx.type === "out" ? ArrowUpRight : ArrowRightLeft;
                const tone = "bg-white border border-nv-200 text-ink/60";
                return (
                  <div key={tx.id} className="px-4 py-3 flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${tone}`}>
                      <Icon size={17} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{isBn ? tx.descBn || tx.desc : tx.desc}</div>
                      <div className="text-xs text-ink/50 truncate mt-0.5">
                        {accounts.find(a => a.id.toUpperCase() === String(tx.account).toUpperCase())?.name || tx.account} · {tx.time}
                        {tx.by ? ` · ${tx.by}` : ""}
                      </div>
                    </div>
                    <div className={`num text-sm font-bold flex-shrink-0 ${tx.type === "in" ? "text-em-700" : tx.type === "out" ? "text-ink" : "text-ink/70"}`}>
                      {tx.type === "in" ? "+" : tx.type === "out" ? "−" : ""}
                      {formatTaka(tx.amount)}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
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
    </div>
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

