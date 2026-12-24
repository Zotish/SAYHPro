import { useState, useMemo } from "react";
import {
  Plus, Receipt, Home, Zap, Users, Bus, Utensils, Wrench, Megaphone, Grid,
  Trash2, Search, HeartHandshake, GraduationCap, AlertCircle, Check, Wallet, Ellipsis, type LucideIcon,
} from "lucide-react";
import { useApp, Expense } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { summarizeNonOperationalExpenses, monthRange, inRange, recordTime, startOfDay } from "../utils/erpCalculations";
import BottomSheet from "../components/BottomSheet";
import { dayStart, daysInRange, shortDay } from "../components/DateRangeCalendar";
import DonutBreakdown from "../components/DonutBreakdown";
import PeriodSheet, { lastDays, periodLabel, periodRange, type Period } from "../components/PeriodSheet";
import PlainSheet, { Field, Icons, NumberPad, PadAmount, Pair, Words, mainButton } from "../components/SheetKit";

interface ExpensesProps {
  lang: "en" | "bn";
  onBack?: () => void;
}

interface Category {
  id: string;
  label: string;
  labelBn: string;
  icon: LucideIcon;
}

const operatingCategories: Category[] = [
  { id: "Shop Rent", label: "Shop Rent", labelBn: "Dukan Ka (Rent)", icon: Home },
  { id: "Electricity", label: "Electricity", labelBn: "Anyinam Ahoɔden (ECG)", icon: Zap },
  { id: "Salary", label: "Salary", labelBn: "Akatua (Salary)", icon: Users },
  { id: "Transport", label: "Transport", labelBn: "Kwantuo Ka", icon: Bus },
  { id: "Food", label: "Food", labelBn: "Aduane", icon: Utensils },
  { id: "Maintenance", label: "Maintenance", labelBn: "Nnoɔma Siesie", icon: Wrench },
  { id: "Marketing", label: "Marketing", labelBn: "Dawubɔ", icon: Megaphone },
  { id: "Miscellaneous", label: "Other", labelBn: "Nketewa", icon: Grid },
];

const nonOperatingCategories: Category[] = [
  { id: "School Fees", label: "School Fees", labelBn: "Sukuu Ka", icon: GraduationCap },
  { id: "Family Support", label: "Family Support", labelBn: "Abusua Mmoa", icon: HeartHandshake },
  { id: "Personal Emergency", label: "Emergency", labelBn: "Emergency", icon: AlertCircle },
  { id: "Donations & Gifts", label: "Gifts & Donations", labelBn: "Akyɛdeɛ & Mmoa", icon: HeartHandshake },
  { id: "Personal Withdrawal", label: "Cash for self", labelBn: "Sika a Woyii", icon: Wallet },
  { id: "Other Non-Business", label: "Other", labelBn: "Foforɔ", icon: Grid },
];

const ALL_CATEGORIES = [...operatingCategories, ...nonOperatingCategories];
const findCategory = (name: string) => {
  const n = (name || "").toLowerCase();
  return ALL_CATEGORIES.find(c => c.id.toLowerCase() === n || c.label.toLowerCase() === n);
};
const isPersonal = (e: Pick<Expense, "type" | "category">) =>
  e.type === "non-operational" || nonOperatingCategories.some(c => c.id.toLowerCase() === (e.category || "").toLowerCase());

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";
/** "Paid from" choice for a bill that has not been paid yet. */
const NOT_PAID = "__not_paid__";

export default function Expenses({ lang }: ExpensesProps) {
  const { expenses, deleteExpense, payExpense, accounts, sales, settings, updateSettings, checkPersonalLimit, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [filterType, setFilterType] = useKept<"all" | "operational" | "non-operational">("expenses.filter", "all");
  const [search, setSearch] = useKept("expenses.search", "");
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [showForm, setShowForm] = useState(false);
  // Account used when an unpaid bill is paid from its sheet
  const [payFromId, setPayFromId] = useState(accounts[0]?.id || "cash");

  // Monthly limit for family & personal spending
  const limit = settings.nonOpExpenseMonthlyThreshold || 2000;
  const [showLimit, setShowLimit] = useState(false);
  const [tempLimit, setTempLimit] = useState(String(limit));

  const thisMonth = useMemo(() => monthRange(), []);
  const monthRevenue = useMemo(
    () => sales.filter(s => inRange(recordTime(s), thisMonth)).reduce((sum, s) => sum + s.grandTotal, 0),
    [sales, thisMonth]
  );
  const monthExpenses = useMemo(() => expenses.filter(e => inRange(recordTime(e), thisMonth)), [expenses, thisMonth]);
  const summary = useMemo(
    () => summarizeNonOperationalExpenses({ expenses: monthExpenses, totalRevenue: monthRevenue, monthlyThreshold: limit }),
    [monthExpenses, monthRevenue, limit]
  );

  // Period shown in the summary card and the "Where it went" chart
  const [period, setPeriod] = useKept<Period>("expenses.period", () => lastDays(30));
  const [showPeriod, setShowPeriod] = useState(false);
  const periodExpenses = useMemo(() => expenses.filter(e => inRange(recordTime(e), periodRange(period))), [expenses, period]);
  const card = useMemo(
    () => summarizeNonOperationalExpenses({ expenses: periodExpenses, totalRevenue: 0, monthlyThreshold: limit }),
    [periodExpenses, limit]
  );
  // The limit row always follows this calendar month, same as the limit popup
  const personalPct = Math.min(100, (summary.totalNonOpAmount / Math.max(1, summary.threshold)) * 100);
  const personalBar = summary.isThresholdReached ? "bg-ink" : summary.isThresholdApproached ? "bg-em-300" : "bg-em-600";

  // Where the money went in the chosen period
  const byCategory = useMemo(() => {
    const totals = new Map<string, { name: string; value: number; personal: boolean }>();
    periodExpenses.forEach(e => {
      const cat = findCategory(e.category);
      const key = cat?.id || e.category;
      const name = cat ? (isBn ? cat.labelBn : cat.label) : e.category;
      const prev = totals.get(key);
      totals.set(key, { name, value: (prev?.value || 0) + e.amount, personal: isPersonal(e) });
    });
    return [...totals.values()].sort((a, b) => b.value - a.value);
  }, [periodExpenses, isBn]);
  const monthTotal = byCategory.reduce((s, c) => s + c.value, 0);

  // List, newest first, grouped by day
  const q = search.toLowerCase();
  const filtered = expenses
    .filter(e => {
      const personal = isPersonal(e);
      const typeOk = filterType === "all" || (filterType === "non-operational" ? personal : !personal);
      return typeOk && (e.category.toLowerCase().includes(q) || e.note.toLowerCase().includes(q));
    })
    .sort((a, b) => (recordTime(b) || 0) - (recordTime(a) || 0));

  const today = startOfDay(new Date()).getTime();
  const dayLabel = (e: Expense) => {
    const t = recordTime(e);
    if (isNaN(t)) return e.date;
    const d = startOfDay(new Date(t)).getTime();
    if (d === today) return isBn ? "Ɛnnɛ" : "Today";
    if (d === today - 86400000) return isBn ? "Ɛnnora" : "Yesterday";
    return new Date(t).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  };
  const groups: Array<{ label: string; items: Expense[]; total: number }> = [];
  filtered.forEach(e => {
    const l = dayLabel(e);
    const g = groups[groups.length - 1];
    if (g && g.label === l) {
      g.items.push(e);
      g.total += e.amount;
    } else groups.push({ label: l, items: [e], total: e.amount });
  });

  const open = expenses.find(e => e.id === openId) || null;
  const openCat = open ? findCategory(open.category) : undefined;

  const CatIcon = ({ e, size = 18 }: { e: Expense; size?: number }) => {
    const Icon = findCategory(e.category)?.icon || Receipt;
    return <Icon size={size} />;
  };

  return (
    <div className="p-3 sm:p-6 space-y-4 sm:space-y-5 pb-6 lg:pb-8">
      {/* Primary action */}
      <div className="grid grid-cols-2 gap-2 sm:w-96 sm:ml-auto">
        <button
          onClick={() => setShowForm(true)}
          className="h-11 sm:h-10 px-3 flex items-center justify-center gap-2 bg-em-50 hover:bg-em-100 active:bg-em-200 border border-em-200 text-em-800 rounded-xl text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap"
        >
          <Plus size={16} strokeWidth={2.5} /> {isBn ? "Ka Foforɔ" : "Add Expense"}
        </button>
        <button
          onClick={() => setShowPeriod(true)}
          aria-label={isBn ? "Bere" : "Period"}
          className="h-11 sm:h-10 px-3 flex items-center justify-center bg-em-50 hover:bg-em-100 active:bg-em-200 border border-em-200 text-em-800 rounded-xl text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap"
        >
          <span className="truncate num">{periodLabel(period, isBn, true)}</span>
        </button>
      </div>

      {/* Shop costs vs family & personal for the chosen period (with its limit) */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
        <div className="grid grid-cols-2 divide-x divide-nv-100">
          {([
            { id: "operational", l: isBn ? "Dukan ka" : "Shop costs", v: card.totalOperatingAmount },
            { id: "non-operational", l: isBn ? "Abusua & wo ho" : "Family & personal", v: card.totalNonOpAmount },
          ] as const).map(c => (
            <button
              key={c.id}
              onClick={() => setFilterType(filterType === c.id ? "all" : c.id)}
              className="p-4 sm:p-5 min-w-0 text-left hover:bg-nv-50 cursor-pointer"
            >
              <div className="text-[13px] font-medium text-ink/60">{c.l}</div>
              <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(c.v)}</div>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 px-4 sm:px-5 py-2.5 border-t border-nv-100 text-xs">
          <span className={`whitespace-nowrap ${summary.isThresholdReached || summary.isThresholdApproached ? "text-ink font-semibold" : "text-ink/55"}`}>
            {summary.isThresholdReached ? (
              isBn ? "Woaduru botae no" : "Limit reached"
            ) : (
              <>
                {isBn ? "Botae" : "Limit"} <span className="num font-bold text-ink">{formatTaka(limit)}</span>
              </>
            )}
          </span>
          <div className="flex-1 h-1.5 rounded-full bg-nv-100 overflow-hidden min-w-8">
            <div className={`h-full rounded-full ${personalBar}`} style={{ width: `${personalPct}%` }} />
          </div>
          <button
            onClick={() => {
              setTempLimit(String(limit));
              setShowLimit(true);
            }}
            className="-mr-2 h-7 px-2 rounded-lg hover:bg-nv-50 flex-shrink-0 font-semibold text-em-700 hover:text-em-800 cursor-pointer whitespace-nowrap"
          >
            {isBn ? "Sesa" : "Edit"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-start">
        {/* Where the money went */}
        <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between mb-3.5">
            <h3 className="font-display font-bold text-ink text-sm">{isBn ? "Sika no kɔɔ he" : "Where it went"}</h3>
            <span className="text-[11px] text-ink/50 num">{periodLabel(period, isBn)}</span>
          </div>
          <DonutBreakdown
            items={byCategory}
            order={byCategory.map(c => c.name)}
            centerLabel={isBn ? "Nyinaa" : "Total"}
            centerValue={formatTaka(monthTotal)}
            format={v => formatTaka(v)}
            otherLabel={isBn ? "Afoforɔ" : "Other"}
            emptyText={isBn ? "Ka biara nni saa bere yi mu." : "No expenses in this period."}
          />
        </div>

        {/* All expenses */}
        <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden min-w-0">
          <div className="p-3 sm:p-4 space-y-3 border-b border-nv-100">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Ka" : "Expenses"}</h3>
              <div className="inline-flex items-center gap-4 border-b border-nv-200">
                {([
                  { id: "all", label: "All", labelBn: "Nyinaa" },
                  { id: "operational", label: "Shop", labelBn: "Dukan" },
                  { id: "non-operational", label: "Personal", labelBn: "Wo ho" },
                ] as const).map(f => (
                  <button
                    key={f.id}
                    onClick={() => setFilterType(f.id)}
                    className={`pb-2 -mb-px text-xs border-b-2 transition-colors cursor-pointer ${
                      filterType === f.id ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"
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
                placeholder={isBn ? "Hwehwɛ ka..." : "Search expenses"}
                className="w-full h-10 pl-10 pr-3 text-sm bg-nv-50 border border-nv-200 rounded-xl focus:bg-white focus:border-em-600 focus:outline-hidden"
              />
            </div>
          </div>

          {groups.length === 0 ? (
            <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Ka biara nni hɔ." : "No expenses here."}</div>
          ) : (
            groups.map(g => (
              <div key={g.label}>
                <div className="flex items-center justify-between px-4 py-2 bg-nv-50/70 border-b border-nv-100 text-[11px] font-semibold text-ink/55">
                  <span>{g.label}</span>
                  <span className="num">{formatTaka(g.total)}</span>
                </div>
                <div className="divide-y divide-nv-100 border-b border-nv-100 last:border-b-0">
                  {g.items.map(e => {
                    const personal = isPersonal(e);
                    const cat = findCategory(e.category);
                    return (
                      <button
                        key={e.id}
                        onClick={() => {
                          setOpenId(e.id);
                          setConfirmDelete(false);
                        }}
                        className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-nv-50 active:bg-nv-50 cursor-pointer"
                      >
                        <div
                          className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                            "bg-white border border-nv-200 text-ink/60"
                          }`}
                        >
                          <CatIcon e={e} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-semibold text-ink truncate">{cat ? (isBn ? cat.labelBn : cat.label) : e.category}</div>
                          <div className="text-xs text-ink/50 truncate mt-0.5">
                            {personal && <span className="font-semibold text-ink">{isBn ? "Ankasa" : "Personal"} · </span>}
                            {e.unpaid && <span className="font-semibold text-ink">{isBn ? "Wontuaeɛ" : "Not paid"} · </span>}
                            {[e.note, e.paidFrom].filter(Boolean).join(" · ")}
                          </div>
                        </div>
                        <div className="num text-sm font-bold text-ink flex-shrink-0">{formatTaka(e.amount)}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {showForm && <NewExpenseSheet isBn={isBn} limit={limit} personalSpent={summary.totalNonOpAmount} onClose={() => setShowForm(false)} />}

      {/* ---------------- One expense ---------------- */}
      <BottomSheet
        open={!!open}
        onClose={() => setOpenId(null)}
        title={open ? (openCat ? (isBn ? openCat.labelBn : openCat.label) : open.category) : ""}
        footer={
          <div className="flex gap-2">
            <button
              onClick={() => {
                if (!open) return;
                if (!confirmDelete) {
                  setConfirmDelete(true);
                  return;
                }
                deleteExpense(open.id);
                setOpenId(null);
              }}
              className={`h-11 px-4 rounded-xl border text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                confirmDelete ? "flex-1 bg-ink border-ink text-white" : "border-nv-200 text-ink hover:bg-nv-100"
              }`}
            >
              <Trash2 size={15} /> {confirmDelete ? (isBn ? "Tap bio na pepa" : "Tap again to delete") : isBn ? "Pepa" : "Delete"}
            </button>
            {!confirmDelete && (
              <button onClick={() => setOpenId(null)} className="flex-1 h-11 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer">
                {isBn ? "To mu" : "Close"}
              </button>
            )}
          </div>
        }
      >
        {open && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div
                className={`w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 ${
                  "bg-white border border-nv-200 text-ink/60"
                }`}
              >
                <CatIcon e={open} size={20} />
              </div>
              <div>
                <div className="num text-2xl font-extrabold text-ink">{formatTaka(open.amount)}</div>
                <div className="text-xs text-ink/55">
                  {isPersonal(open) ? (isBn ? "Abusua & wo ho" : "Family & personal") : isBn ? "Dukan ka" : "Shop cost"}
                  {open.unpaid ? <span className="font-semibold text-ink"> · {isBn ? "Wontuaeɛ" : "Not paid"}</span> : null}
                </div>
              </div>
            </div>
            {open.note ? <p className="text-sm text-ink/80 rounded-xl bg-nv-50 border border-nv-200 px-3.5 py-3">{open.note}</p> : null}
            {open.unpaid ? (
              <div>
                <label className={label}>{isBn ? "Tua fi" : "Pay from"}</label>
                <div className="grid grid-cols-2 gap-2">
                  <select value={payFromId} onChange={e => setPayFromId(e.target.value)} className={`${field} cursor-pointer`}>
                    {accounts.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => {
                      payExpense(open.id, payFromId);
                      setOpenId(null);
                    }}
                    className="h-11 rounded-xl bg-em-50 hover:bg-em-100 border border-em-200 text-em-800 text-sm font-semibold cursor-pointer"
                  >
                    {isBn ? "Tua" : "Pay"} <span className="num">{formatTaka(open.amount)}</span>
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-ink/45">
                {isBn ? "Sɛ wopepa a, sika no bɛsan akɔ" : "Deleting puts the money back into"} {open.paidFrom || (isBn ? "akawnt no" : "the account")}.
              </p>
            )}
          </div>
        )}
      </BottomSheet>

      {showPeriod && (
        <PeriodSheet
          isBn={isBn}
          value={period}
          amountOf={p => expenses.filter(e => inRange(recordTime(e), periodRange(p))).reduce((sum, e) => sum + e.amount, 0)}
          onClose={() => setShowPeriod(false)}
          onShow={p => {
            setPeriod(p);
            setShowPeriod(false);
          }}
        />
      )}

      {/* ---------------- Monthly limit ---------------- */}
      <BottomSheet
        open={showLimit}
        onClose={() => setShowLimit(false)}
        title={isBn ? "Bosome botae" : "Monthly personal limit"}
        footer={
          <button
            onClick={() => {
              const v = Number(tempLimit);
              if (v > 0) {
                updateSettings({ nonOpExpenseMonthlyThreshold: v });
                setShowLimit(false);
                checkPersonalLimit(v);
              }
            }}
            disabled={!(Number(tempLimit) > 0)}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Check size={18} /> {isBn ? "Kora" : "Save limit"}
          </button>
        }
      >
        <div className="space-y-4">
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-semibold text-ink/45">₵</span>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              value={tempLimit}
              onChange={e => setTempLimit(e.target.value)}
              style={{ fontSize: 24 }}
              className="num w-full h-14 pl-10 pr-3 bg-nv-50 border border-nv-200 rounded-2xl font-extrabold text-ink focus:bg-white focus:border-em-600 focus:outline-hidden"
            />
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[1000, 2000, 3000, 5000].map(v => (
              <button
                key={v}
                onClick={() => setTempLimit(String(v))}
                className={`h-9 rounded-xl border text-xs font-semibold cursor-pointer ${
                  Number(tempLimit) === v ? "bg-em-50 border-em-500 text-em-800" : "bg-white border-nv-200 text-ink hover:bg-nv-50"
                }`}
              >
                <span className="num">{formatTaka(v)}</span>
              </button>
            ))}
          </div>
          <div className="rounded-2xl bg-nv-50 border border-nv-200 p-3.5 space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-ink/60">{isBn ? "Bosome yi" : "Spent this month"}</span>
              <span className="num font-semibold text-ink">
                {formatTaka(summary.totalNonOpAmount)} / {formatTaka(Number(tempLimit) || limit)}
              </span>
            </div>
            <div className="h-2 rounded-full bg-white border border-nv-200 overflow-hidden">
              <div
                className={`h-full rounded-full ${summary.totalNonOpAmount >= (Number(tempLimit) || limit) ? "bg-ink" : "bg-em-600"}`}
                style={{ width: `${Math.min(100, (summary.totalNonOpAmount / Math.max(1, Number(tempLimit) || limit)) * 100)}%` }}
              />
            </div>
            <p className="text-[11px] text-ink/50">
              {isBn ? "Yɛbɛbɔ wo kɔkɔ wɔ 80% ne 100%." : "You get a reminder at 80% and when you reach it."}
            </p>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}

/** Money spent: how much on the pad, what for in one tap, from which account. */
function NewExpenseSheet({ isBn, limit, personalSpent, onClose }: { isBn: boolean; limit: number; personalSpent: number; onClose: () => void }) {
  const { expenses, addExpense, accounts, formatTaka } = useApp();
  const [type, setType] = useState<"operational" | "non-operational">("operational");
  const categories = type === "operational" ? operatingCategories : nonOperatingCategories;

  /** The three categories used most lately; "Other" says nothing, so it stays under More. */
  const usual = useMemo(() => {
    const uses = new Map<string, number>();
    const since = lastDays(90).from;
    expenses.forEach(e => {
      const id = findCategory(e.category)?.id;
      if (id && recordTime(e) >= since) uses.set(id, (uses.get(id) || 0) + 1);
    });
    return categories.filter(c => c.id !== "Miscellaneous").sort((a, b) => (uses.get(b.id) || 0) - (uses.get(a.id) || 0)).slice(0, 3);
  }, [expenses, categories]);

  const [picked, setPicked] = useState<string | null>(null);
  const category = categories.find(c => c.id === picked) || usual[0];
  // One chosen from "More" takes the last place, so it is always in sight
  const shown = usual.includes(category) ? usual : [...usual.slice(0, 2), category];

  const [amount, setAmount] = useState("");
  const [paidFrom, setPaidFrom] = useState(accounts[0]?.name || "Cash");
  const [day, setDay] = useState(() => dayStart(Date.now()));
  const [note, setNote] = useState("");
  const [picking, setPicking] = useState<"category" | "account" | "day" | null>(null);

  const spent = Number(amount) || 0;
  const overLimit = type === "non-operational" && spent > 0 && personalSpent + spent > limit;
  // A shop bill can be written down before it is paid; family spending is always money already taken
  const unpaid = type === "operational" && paidFrom === NOT_PAID;
  const account = paidFrom === NOT_PAID ? accounts[0]?.name || "Cash" : paidFrom;
  const ago = daysInRange(day, Date.now()) - 1;
  const notPaid = isBn ? "Wontuaeɛ" : "Not paid yet";

  const save = () => {
    if (spent <= 0) return;
    addExpense({
      category: category.id,
      categoryBn: category.labelBn,
      amount: spent,
      date: new Date(day).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      paidFrom: unpaid ? "" : account,
      note: note.trim(),
      type,
      unpaid,
    });
    onClose();
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Ka foforɔ" : "New expense"}
      footer={
        <button onClick={save} disabled={spent <= 0} className={mainButton}>
          {isBn ? "Kora" : "Save"}
          {spent > 0 ? ` · ${formatTaka(spent)}` : ""}
        </button>
      }
      list={
        picking === "category"
          ? {
              title: isBn ? "Deɛ ɛfa ho" : "What for",
              value: category.id,
              items: categories.map(c => ({ id: c.id, label: isBn ? c.labelBn : c.label, icon: c.icon })),
              onPick: id => {
                setPicked(id);
                setPicking(null);
              },
            }
          : picking === "account"
          ? {
              title: isBn ? "Tua fi" : "From",
              value: unpaid ? NOT_PAID : account,
              items: [
                ...accounts.map(a => ({ id: a.name, label: a.name, value: formatTaka(a.balance) })),
                ...(type === "operational" ? [{ id: NOT_PAID, label: notPaid }] : []),
              ],
              onPick: id => {
                setPaidFrom(id);
                setPicking(null);
              },
            }
          : null
      }
      calendar={
        picking === "day"
          ? {
              title: isBn ? "Da" : "Date",
              day,
              max: Date.now(),
              onPick: d => {
                setDay(d);
                setPicking(null);
              },
            }
          : null
      }
      onPickClose={() => setPicking(null)}
    >
      <Words
        value={type}
        onChange={t => {
          setType(t);
          setPicked(null);
        }}
        items={[
          { id: "operational", label: isBn ? "Dukan" : "Shop" },
          { id: "non-operational", label: isBn ? "Abusua" : "Family" },
        ]}
      />
      <PadAmount value={amount} />
      {overLimit ? (
        <p className="num -mt-1.5 pb-2.5 text-center text-sm text-ink">
          {isBn ? "Eyi bɛma woatra wo botae" : "Over your monthly limit of"} {formatTaka(limit)}
        </p>
      ) : null}
      <Icons
        value={category.id}
        items={[
          ...shown.map(c => ({ id: c.id, label: isBn ? c.labelBn : c.label, icon: c.icon })),
          { id: "more", label: isBn ? "Pii" : "More", icon: Ellipsis },
        ]}
        onPick={id => (id === "more" ? setPicking("category") : setPicked(id))}
      />
      <Pair
        left={unpaid ? notPaid : account}
        onLeft={() => setPicking("account")}
        right={ago === 0 ? (isBn ? "Ɛnnɛ" : "Today") : ago === 1 ? (isBn ? "Ɛnnora" : "Yesterday") : shortDay(day)}
        onRight={() => setPicking("day")}
      />
      <Field label={isBn ? "Nkyerɛkyerɛmu" : "Note"} value={note} onChange={setNote} placeholder={isBn ? "Fa ka ho" : "Add"} end />
      <NumberPad value={amount} onChange={setAmount} />
    </PlainSheet>
  );
}
