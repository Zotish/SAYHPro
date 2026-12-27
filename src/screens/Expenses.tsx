import { useState, useMemo } from "react";
import {
  Plus, Receipt, Home, Zap, Users, Bus, Utensils, Wrench, Megaphone, Grid,
  HeartHandshake, GraduationCap, AlertCircle, Wallet, Ellipsis, type LucideIcon,
} from "lucide-react";
import { useApp, Expense } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { summarizeNonOperationalExpenses, monthRange, inRange, recordTime, startOfDay } from "../utils/erpCalculations";
import { dayStart, daysInRange, shortDay } from "../components/DateRangeCalendar";
import EditDelete from "../components/EditDelete";
import usePageSearch from "../components/PageSearch";
import PeriodSheet, { lastDays, periodLabel, periodRange, type Period } from "../components/PeriodSheet";
import PlainPage, { HBar, ListRow, Split, UTabs, counted, plain } from "../components/PlainPage";
import RingList, { RingTotal } from "../components/RingList";
import PlainSheet, { Ends, Field, Hero, HeroField, Icons, MainButton, NumberPad, PadAmount, Pair, Row, Stack, Words, mainButton, rawAmount } from "../components/SheetKit";
import TitleBar, { BarIcon, BarPeriod } from "../components/TitleBar";
import { expenseName } from "../utils/expenseNames";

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

const category = (id: string, icon: LucideIcon): Category => ({ id, icon, label: expenseName(id), labelBn: expenseName(id, true) });

const operatingCategories: Category[] = [
  category("Shop Rent", Home),
  category("Electricity", Zap),
  category("Salary", Users),
  category("Transport", Bus),
  category("Food", Utensils),
  category("Maintenance", Wrench),
  category("Marketing", Megaphone),
  category("Miscellaneous", Grid),
];

const nonOperatingCategories: Category[] = [
  category("School Fees", GraduationCap),
  category("Family Support", HeartHandshake),
  category("Personal Emergency", AlertCircle),
  category("Donations & Gifts", HeartHandshake),
  category("Personal Withdrawal", Wallet),
  category("Other Non-Business", Grid),
];

const ALL_CATEGORIES = [...operatingCategories, ...nonOperatingCategories];
const findCategory = (name: string) => {
  const n = (name || "").toLowerCase();
  return ALL_CATEGORIES.find(c => c.id.toLowerCase() === n || c.label.toLowerCase() === n);
};
const isPersonal = (e: Pick<Expense, "type" | "category">) =>
  e.type === "non-operational" || nonOperatingCategories.some(c => c.id.toLowerCase() === (e.category || "").toLowerCase());

/** "Paid from" choice for a bill that has not been paid yet. */
const NOT_PAID = "__not_paid__";

/** Costs listed before the older days fold behind "See all". */
const FIRST_LINES = 10;

export default function Expenses({ lang }: ExpensesProps) {
  const { expenses, deleteExpense, sales, settings, updateSettings, checkPersonalLimit, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [filterType, setFilterType] = useKept<"all" | "operational" | "non-operational">("expenses.filter", "all");
  const [search, setSearch] = useKept("expenses.search", "");
  const { searchIcon, searchBelow, searchField } = usePageSearch({ isBn, value: search, onChange: setSearch, placeholder: isBn ? "Hwehwɛ ka" : "Search expenses" });
  const [showAll, setShowAll] = useKept("expenses.all", false);
  const [openId, setOpenId] = useState<string | null>(null);

  /** Writing down a new one, or putting one right. */
  const [form, setForm] = useState<"new" | Expense | null>(null);

  // Monthly limit for family & personal spending
  const limit = settings.nonOpExpenseMonthlyThreshold || 2000;
  const [showLimit, setShowLimit] = useState(false);
  const [tempLimit, setTempLimit] = useState(String(limit));
  const newLimit = Number(tempLimit) || 0;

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

  // The days the page shows. A search looks through every day
  const [period, setPeriod] = useKept<Period>("expenses.period", () => lastDays(30));
  const [showPeriod, setShowPeriod] = useState(false);
  const q = search.trim().toLowerCase();
  const found = useMemo(
    () =>
      q
        ? expenses.filter(e => e.category.toLowerCase().includes(q) || e.note.toLowerCase().includes(q))
        : expenses.filter(e => inRange(recordTime(e), periodRange(period))),
    [expenses, period, q]
  );
  const totalOf = (list: Expense[]) => list.reduce((sum, e) => sum + e.amount, 0);
  const total = totalOf(found);
  const personalTotal = totalOf(found.filter(isPersonal));

  // The limit always follows this calendar month, same as the limit popup
  const personalPct = Math.min(100, (summary.totalNonOpAmount / Math.max(1, summary.threshold)) * 100);

  // Under a tab: its own costs, newest first
  const filtered = found
    .filter(e => filterType === "all" || isPersonal(e) === (filterType === "non-operational"))
    .sort((a, b) => (recordTime(b) || 0) - (recordTime(a) || 0));

  // Where the money went. A name has the same colour on every tab, the one of its place among all costs
  const byCategory = (list: Expense[]) => {
    const totals = new Map<string, { name: string; value: number }>();
    list.forEach(e => {
      const cat = findCategory(e.category);
      const key = cat?.id || e.category;
      totals.set(key, { name: cat ? (isBn ? cat.labelBn : cat.label) : e.category, value: (totals.get(key)?.value || 0) + e.amount });
    });
    return [...totals.values()].sort((a, b) => b.value - a.value);
  };
  const shownTotal = formatTaka(filterType === "all" ? total : filterType === "non-operational" ? personalTotal : total - personalTotal);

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

  // The latest days first, whole ones, until there are enough lines. A search shows all it finds
  let lines = 0;
  const days = showAll || q ? groups : groups.filter(g => lines < FIRST_LINES && (lines += g.items.length));

  const open = expenses.find(e => e.id === openId) || null;

  const CatIcon = ({ e, size = 18 }: { e: Expense; size?: number }) => {
    const Icon = findCategory(e.category)?.icon || Receipt;
    return <Icon size={size} strokeWidth={1.75} />;
  };

  return (
    <PlainPage
      bar={
        <>
          {searchField}
          <button onClick={() => setShowPeriod(true)} aria-label={`${isBn ? "Bere" : "Period"}: ${periodLabel(period, isBn)}`} className={plain.headSide}>
            <span className="num">{periodLabel(period, isBn)}</span>
          </button>
          <button onClick={() => setForm("new")} className={plain.headMain}>
            {isBn ? "Ka Foforɔ" : "Add Expense"}
          </button>
        </>
      }
    >
      <TitleBar>
        {searchIcon}
        <BarPeriod period={period} isBn={isBn} onClick={() => setShowPeriod(true)} />
        <BarIcon icon={Plus} label={isBn ? "Ka Foforɔ" : "Add Expense"} onClick={() => setForm("new")} />
      </TitleBar>
      {searchBelow}

      <UTabs
        fit
        items={[
          { id: "all", label: counted(isBn ? "Nyinaa" : "All", formatTaka(total)) },
          { id: "operational", label: counted(isBn ? "Dukan" : "Shop", formatTaka(total - personalTotal)) },
          { id: "non-operational", label: counted(isBn ? "Wo ho" : "Personal", formatTaka(personalTotal)) },
        ]}
        value={filterType}
        onChange={setFilterType}
      />

      <Split
        folded={!!q}
        side={
          <>
            {filtered.length > 0 ? (
              <RingList
                size={128}
                items={byCategory(filtered)}
                order={byCategory(found).map(c => c.name)}
                format={formatTaka}
                otherLabel={isBn ? "Afoforɔ" : "Other"}
              >
                <RingTotal>{shownTotal}</RingTotal>
              </RingList>
            ) : null}

            {/* This month's family and personal spending against its limit */}
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-ink/60">{summary.isThresholdReached ? (isBn ? "Woaduru botae no" : "Limit reached") : isBn ? "Abusua botae" : "Family limit"}</span>
                <span className="whitespace-nowrap">
                  <span className="num font-medium text-ink">{formatTaka(summary.totalNonOpAmount)}</span>{" "}
                  <span className="text-ink/55">
                    {isBn ? "wɔ" : "of"} <span className="num">{formatTaka(limit)}</span>
                  </span>
                  <button
                    onClick={() => {
                      setTempLimit(String(limit));
                      setShowLimit(true);
                    }}
                    className={`${plain.link} -my-2 -mr-2 py-2 pl-3 pr-2`}
                  >
                    {isBn ? "Sesa" : "Edit"}
                  </button>
                </span>
              </div>
              <HBar share={personalPct} tone={summary.isThresholdReached ? "bg-ink" : undefined} />
            </div>
          </>
        }
      >
        {/* The costs, day by day */}
        <div className="min-w-0 flex flex-col gap-4">
          {days.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink/55">{isBn ? "Ka biara nni hɔ" : "No expenses here"}</p>
          ) : (
            days.map(g => (
              <section key={g.label}>
                <div className="flex justify-between gap-3 pb-2 border-b border-nv-100 text-[13px] leading-5 text-ink/55">
                  <h2>{g.label}</h2>
                  <span className="num">{formatTaka(g.total)}</span>
                </div>
                {g.items.map(e => {
                  const cat = findCategory(e.category);
                  return (
                    <ListRow
                      key={e.id}
                      tight
                      pic={
                        <span className={plain.avatar}>
                          <CatIcon e={e} size={17} />
                        </span>
                      }
                      name={cat ? (isBn ? cat.labelBn : cat.label) : e.category}
                      sub={[filterType === "all" && isPersonal(e) ? (isBn ? "Ankasa" : "Personal") : "", e.note].filter(Boolean).join(" · ")}
                      value={formatTaka(e.amount)}
                      valueSub={e.unpaid ? (isBn ? "Wontuaeɛ" : "Not paid") : e.paidFrom}
                      onClick={() => setOpenId(e.id)}
                    />
                  );
                })}
              </section>
            ))
          )}
          {days.length < groups.length && (
            <button onClick={() => setShowAll(true)} className={`${plain.link} self-start`}>
              {isBn ? "Hwɛ nyinaa" : "See all"} <span className="num">{tNum(filtered.length)}</span>
            </button>
          )}
        </div>
      </Split>

      {open && (
        <ExpenseSheet
          key={open.id}
          expense={open}
          isBn={isBn}
          onClose={() => setOpenId(null)}
          onEdit={() => {
            setForm(open);
            setOpenId(null);
          }}
          onDelete={() => {
            deleteExpense(open.id);
            setOpenId(null);
          }}
        />
      )}
      {form && (
        <ExpenseForm
          isBn={isBn}
          was={form === "new" ? undefined : form}
          limit={limit}
          personalSpent={summary.totalNonOpAmount}
          onClose={() => setForm(null)}
        />
      )}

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

      <PlainSheet
        isBn={isBn}
        open={showLimit}
        onClose={() => setShowLimit(false)}
        title={isBn ? "Bosome botae" : "Monthly personal limit"}
        footer={
          <MainButton
            isBn={isBn}
            onClick={() => {
              updateSettings({ nonOpExpenseMonthlyThreshold: newLimit });
              setShowLimit(false);
              checkPersonalLimit(newLimit);
            }}
            need={!newLimit && (isBn ? "Botae" : "Limit")}
          >
            {isBn ? "Kora" : "Save limit"}
          </MainButton>
        }
      >
        <HeroField label={isBn ? "Botae" : "Limit"} value={tempLimit} onChange={setTempLimit} className="" />
        <Words
          fit
          items={[1000, 2000, 3000, 5000].map(v => ({ id: String(v), label: formatTaka(v) }))}
          value={tempLimit}
          onChange={setTempLimit}
        />
        <div className="h-5" />
        <Stack parts={[{ value: summary.totalNonOpAmount }, { value: Math.max(0, newLimit - summary.totalNonOpAmount), tone: "grey" }]} height={8} />
        <Ends left={isBn ? "Bosome yi" : "Spent this month"} right={`${formatTaka(summary.totalNonOpAmount)} / ${formatTaka(newLimit)}`} />
      </PlainSheet>
    </PlainPage>
  );
}

/** One expense: what it was, when, and from which account. An unpaid bill is paid from here. */
function ExpenseSheet({ expense, isBn, onClose, onEdit, onDelete }: { expense: Expense; isBn: boolean; onClose: () => void; onEdit: () => void; onDelete: () => void }) {
  const { accounts, payExpense, askIfShort, formatTaka } = useApp();
  // The account an unpaid bill is paid from
  const [payFromId, setPayFromId] = useState(accounts[0]?.id || "cash");
  const [picking, setPicking] = useState(false);
  const payFrom = accounts.find(a => a.id === payFromId) ?? accounts[0];
  const time = recordTime(expense);
  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={expenseName(expense.category, isBn)}
      footer={
        expense.unpaid ? (
          <button
            onClick={() =>
              askIfShort(payFrom.id, expense.amount, () => {
                payExpense(expense.id, payFrom.id);
                onClose();
              })
            }
            className={mainButton}
          >
            {isBn ? "Tua" : "Pay"} · {formatTaka(expense.amount)}
          </button>
        ) : undefined
      }
      list={
        picking
          ? {
              title: isBn ? "Tua fi" : "Pay from",
              value: payFrom.id,
              items: accounts.map(a => ({ id: a.id, label: a.name, value: formatTaka(a.balance) })),
              onPick: id => {
                setPayFromId(id);
                setPicking(false);
              },
            }
          : null
      }
      onPickClose={() => setPicking(false)}
    >
      <Hero label={isPersonal(expense) ? (isBn ? "Abusua & wo ho" : "Family & personal") : isBn ? "Dukan ka" : "Shop cost"}>{formatTaka(expense.amount)}</Hero>
      <Row label={isBn ? "Da" : "Date"}>{isNaN(time) ? expense.date : shortDay(time)}</Row>
      {expense.unpaid ? (
        <Row label={isBn ? "Tua fi" : "Pay from"} onClick={() => setPicking(true)}>
          {payFrom.name}
        </Row>
      ) : (
        <Row label={isBn ? "Wotua firii" : "Paid from"}>{expense.paidFrom}</Row>
      )}
      {expense.note ? <Row label={isBn ? "Nkyerɛkyerɛmu" : "Note"}>{expense.note}</Row> : null}
      <div className="pt-3">
        <EditDelete isBn={isBn} what="expense" whatBn="ka" onEdit={onEdit} onDelete={onDelete} />
      </div>
    </PlainSheet>
  );
}

/** Money spent: how much on the pad, what for in one tap, from which account. `was` is the one being put right. */
function ExpenseForm({ isBn, was, limit, personalSpent, onClose }: { isBn: boolean; was?: Expense; limit: number; personalSpent: number; onClose: () => void }) {
  const { expenses, addExpense, updateExpense, askIfShort, accounts, formatTaka } = useApp();
  const [type, setType] = useState<"operational" | "non-operational">(was && isPersonal(was) ? "non-operational" : "operational");
  const categories = useMemo(() => {
    const known = type === "operational" ? operatingCategories : nonOperatingCategories;
    // One written down elsewhere in the app can be of a kind of its own
    return was && !findCategory(was.category) ? [...known, category(was.category, Receipt)] : known;
  }, [type, was]);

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

  const [picked, setPicked] = useState<string | null>(was ? findCategory(was.category)?.id ?? was.category : null);
  const kind = categories.find(c => c.id === picked) || usual[0];
  // One chosen from "More" takes the last place, so it is always in sight
  const shown = usual.includes(kind) ? usual : [...usual.slice(0, 2), kind];

  const [amount, setAmount] = useState(rawAmount(was?.amount || 0));
  const [paidFrom, setPaidFrom] = useState(was?.unpaid ? NOT_PAID : was?.paidFrom || accounts[0]?.name || "Cash");
  const [day, setDay] = useState(() => dayStart((was && recordTime(was)) || Date.now()));
  const [note, setNote] = useState(was?.note || "");
  const [picking, setPicking] = useState<"category" | "account" | "day" | null>(null);

  const spent = Number(amount) || 0;
  // What it already counts for in this month's family spending
  const already = was && isPersonal(was) && inRange(recordTime(was), monthRange()) ? was.amount : 0;
  const overLimit = type === "non-operational" && spent > already && personalSpent - already + spent > limit;
  // A shop bill can be written down before it is paid; family spending is always money already taken
  const unpaid = type === "operational" && paidFrom === NOT_PAID;
  const account = paidFrom === NOT_PAID ? accounts[0]?.name || "Cash" : paidFrom;
  const ago = daysInRange(day, Date.now()) - 1;
  const notPaid = isBn ? "Wontuaeɛ" : "Not paid yet";

  const save = () => {
    if (spent <= 0) return;
    // What it had taken from the same account is still there for it
    const taken = was && !was.unpaid && was.paidFrom === account ? was.amount : 0;
    askIfShort(account, unpaid ? 0 : Math.max(0, spent - taken), () => {
      const expense = {
        category: kind.id,
        categoryBn: kind.labelBn,
        amount: spent,
        date: new Date(day).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
        paidFrom: unpaid ? "" : account,
        note: note.trim(),
        type,
        unpaid,
      };
      if (was) updateExpense(was.id, expense);
      else addExpense(expense);
      onClose();
    });
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={was ? (isBn ? "Sesa ka" : "Edit expense") : isBn ? "Ka foforɔ" : "New expense"}
      footer={
        <MainButton isBn={isBn} onClick={save} need={spent <= 0 && { say: isBn ? "Kyerɛw sika dodoɔ" : "Enter amount" }}>
          {isBn ? "Kora" : "Save"}
          {spent > 0 ? ` · ${formatTaka(spent)}` : ""}
        </MainButton>
      }
      list={
        picking === "category"
          ? {
              title: isBn ? "Deɛ ɛfa ho" : "What for",
              value: kind.id,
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
        value={kind.id}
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
      <NumberPad value={amount} onChange={setAmount} filled={!!was} />
    </PlainSheet>
  );
}
