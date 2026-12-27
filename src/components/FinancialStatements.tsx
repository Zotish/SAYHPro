import { useLayoutEffect, useMemo, useState, type MutableRefObject, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { useApp } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { useBooks } from "../context/useBooks";
import BottomSheet from "./BottomSheet";
import CustomPeriodSheet, { daysText } from "./CustomPeriodSheet";
import { lastDays, type Period } from "./PeriodSheet";
import PeriodWords, { underTabs } from "./PeriodWords";
import { BarRow, ListRow, Split, UTabs, plain } from "./PlainPage";
import PlainSheet, { Field, HeroField, MainButton, Part, Row, Words, mainButton, rawAmount, type PickList } from "./SheetKit";
import {
  buildProfitAndLoss,
  buildBalanceSheet,
  buildCashFlow,
  moneyInAndOut,
  statementRange,
  loanBalances,
  assetValue,
  type StatementPeriod,
} from "../utils/financialStatements";
import { recordTime, type DateRange } from "../utils/erpCalculations";
import { expenseName } from "../utils/expenseNames";

export type StatementKind = "pl" | "balance" | "cash";
export type StatementExport = () => { name: string; rows: Array<Array<string | number>> };

interface FinancialStatementsProps {
  lang: "en" | "bn";
  /** Reports puts its Download button's CSV builder here for whichever statement is open. */
  exportRef?: MutableRefObject<StatementExport | null>;
  /** Told which days the statement shows, for the figures above it. */
  onSpan?: (span: { range: DateRange | null; name: string }) => void;
}

type Sheet = null | "custom" | "pl" | "equipment" | "loans" | "capital" | "bills" | "vat";

/** Shares of one total as a thin ring, with the total in the middle. */
function Ring({ parts, total, label, value }: { parts: Array<{ label: string; value: number; stroke: string }>; total: number; label: string; value: string }) {
  const size = 132;
  const stroke = 12;
  const r = (size - stroke) / 2;
  const around = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="relative flex-shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label} ${value}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-nv-100" />
        {total > 0 &&
          parts
            .filter(part => part.value > 0)
            .map(part => {
              const length = (part.value / total) * around;
              const drawn = Math.max(1.5, length - 2); // 2px of white between parts
              const dash = (
                <circle
                  key={part.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  strokeWidth={stroke}
                  strokeDasharray={`${drawn} ${around - drawn}`}
                  strokeDashoffset={-offset}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                  className={part.stroke}
                />
              );
              offset += length;
              return dash;
            })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4">
        <span className="text-xs text-ink/55 leading-tight">{label}</span>
        <span className="num text-[15px] font-medium text-ink leading-tight mt-0.5 max-w-full truncate">{value}</span>
      </div>
    </div>
  );
}

/**
 * A running total as thin columns: totals stand on the line, movements float
 * from where the last one ended. Totals are green (black when below zero),
 * money in is light green, money out is grey.
 */
function Waterfall({ steps, format }: { steps: Array<{ label: string; value: number; total?: boolean }>; format: (v: number) => string }) {
  const HEIGHT = 140;
  let running = 0;
  let peak = 0;
  let floor = 0;
  const bars = steps.map(step => {
    const from = step.total ? 0 : running;
    running = step.total ? step.value : running + step.value;
    peak = Math.max(peak, from, running);
    floor = Math.min(floor, from, running);
    return { ...step, low: Math.min(from, running), high: Math.max(from, running), end: running };
  });
  const span = Math.max(1, peak - floor);
  const at = (v: number) => ((v - floor) / span) * HEIGHT;

  // Exact figures when they fit over a column, whole cedis when they do not, short form for very large sums
  const signed = (step: { value: number; total?: boolean }, text: string) => (step.value < -0.005 ? "−" : !step.total && step.value > 0.005 ? "+" : "") + text;
  const exact = bars.map(b => signed(b, format(Math.abs(b.value))));
  const whole = bars.map(b => signed(b, format(Math.round(Math.abs(b.value)))));
  const short = bars.map(b => {
    const a = Math.abs(b.value);
    return signed(b, a >= 1e6 ? `₵${(a / 1e6).toFixed(1)}M` : a >= 1e4 ? `₵${Math.round(a / 1e3)}k` : format(Math.round(a)));
  });
  const fits = (labels: string[]) => labels.every(text => text.length <= 9);
  const labels = fits(exact) ? exact : fits(whole) ? whole : short;

  return (
    <div className="mt-4" role="img" aria-label={bars.map((b, i) => `${b.label} ${exact[i]}`).join(", ")}>
      <div className="relative grid border-b border-nv-200 pt-6" style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))`, height: HEIGHT + 24 }}>
        {/* the zero line, when something dips below it */}
        {floor < 0 && <span className="absolute inset-x-0 h-px bg-nv-300" style={{ bottom: at(0) }} />}
        {bars.map((b, i) => (
          <div key={b.label} className="relative">
            {/* a hairline carries the running total to the next column */}
            {i < bars.length - 1 && <span className="absolute h-px bg-nv-300" style={{ bottom: at(b.end), left: "calc(50% + 15px)", width: "calc(100% - 30px)" }} />}
            <span
              className={`absolute left-1/2 -translate-x-1/2 w-[30px] rounded-[3px] ${b.total ? (b.value < 0 ? "bg-ink" : "bg-em-700") : b.value >= 0 ? "bg-em-300" : "bg-nv-400"}`}
              style={{ bottom: Math.min(at(b.low), HEIGHT - 3), height: Math.max(3, at(b.high) - at(b.low)) }}
            />
            <span
              className="num absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[11.5px] leading-none font-medium text-ink"
              style={{ bottom: Math.max(at(b.high), at(b.low) + 3) + 6 }}
              title={exact[i]}
            >
              {labels[i]}
            </span>
          </div>
        ))}
      </div>
      <div className="grid mt-1.5" style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}>
        {bars.map(b => (
          <span key={b.label} className="text-[10px] min-[360px]:text-[11px] text-ink/55 text-center truncate">
            {b.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * The three financial statements, all worked out from the same records:
 * Profit & Loss, the balance sheet (Assets = Liabilities + Capital) and the
 * cash flow statement (operating, investing, financing).
 */
export default function FinancialStatements({ lang, exportRef, onSpan }: FinancialStatementsProps) {
  const {
    accounts,
    expenses,
    ledger,
    fixedAssets,
    smeLoanOffers,
    addCashDeposit,
    payExpense,
    addFixedAsset,
    sellFixedAsset,
    repayLoan,
    payVat,
    askIfShort,
    formatTaka,
    tNum,
  } = useApp();
  const data = useBooks();
  const isBn = lang === "bn";

  const [statement, setStatement] = useKept<StatementKind>("statement.kind", "pl");
  const [period, setPeriod] = useKept<StatementPeriod>("statement.period", "all");
  /** The days picked under "Custom". */
  const [custom, setCustom] = useKept<Period>("statement.custom", () => lastDays(15));
  const [sheet, setSheet] = useState<Sheet>(null);
  /** Cash flow group whose lines are showing. */
  const [openGroup, setOpenGroup] = useState<"operating" | "investing" | "financing" | null>(null);
  /** Profit & loss: show every expense line, not only the largest three. */
  const [showAllCosts, setShowAllCosts] = useKept("statement.allCosts", false);

  const range = useMemo(
    () => statementRange(period, { from: new Date(custom.from), to: new Date(custom.to) }),
    [period, custom]
  );
  const pl = useMemo(() => buildProfitAndLoss(data, range), [data, range]);
  const bs = useMemo(() => buildBalanceSheet(data), [data]);
  const cf = useMemo(() => buildCashFlow(data, range), [data, range]);

  // ---------- formatting ----------
  const money = (n: number) => formatTaka(Math.abs(n) < 0.005 ? 0 : n).replace("-", "−");
  /** A cost: shown with a minus sign. */
  const less = (n: number) => (Math.abs(n) < 0.005 ? formatTaka(0) : n > 0 ? `−${formatTaka(n)}` : `+${formatTaka(-n)}`);
  const plus = (n: number) => (n > 0.005 ? `+${formatTaka(n)}` : money(n));
  const dayFmt = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  /** "Dec 1–16, 2026", "Nov 1 – Dec 16, 2026" or both dates in full when the years differ. */
  const spanFmt = (a: number, b: number) => {
    const d1 = new Date(a);
    const d2 = new Date(b);
    if (d1.getFullYear() !== d2.getFullYear()) return `${dayFmt(a)} – ${dayFmt(b)}`;
    if (d1.getMonth() === d2.getMonth() && d1.getDate() === d2.getDate()) return dayFmt(b);
    const first = d1.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return d1.getMonth() === d2.getMonth() ? `${first}–${d2.getDate()}, ${d2.getFullYear()}` : `${first} – ${dayFmt(b)}`;
  };
  const monthOf = (back: number) => new Date(new Date().getFullYear(), new Date().getMonth() - back, 1);
  const monthName = (back: number) => monthOf(back).toLocaleDateString("en-GB", { month: "long" });
  const periodLabel =
    period === "all"
      ? isBn ? "Bere nyinaa" : "All time"
      : period === "month" || period === "lastMonth"
        ? monthOf(period === "lastMonth" ? 1 : 0).toLocaleDateString("en-GB", { month: "long", year: "numeric" })
        : period === "year"
          ? String(new Date().getFullYear())
          : range
            ? spanFmt(range.start, range.end - 1)
            : "";

  const spanWord =
    period === "all"
      ? isBn ? "nyinaa" : "all time"
      : period === "year"
        ? String(new Date().getFullYear())
        : period === "custom"
          ? daysText(custom, isBn)
          : monthOf(period === "lastMonth" ? 1 : 0).toLocaleDateString("en-US", { month: "short" });
  useLayoutEffect(() => onSpan?.({ range, name: spanWord }), [range, spanWord]);

  // ---------- CSV for the Download button ----------
  if (exportRef) {
    exportRef.current = () => {
      if (statement === "balance") {
        return {
          name: "financial-position",
          rows: [
            ["Statement of financial position", `As at ${dayFmt(bs.asAt)}`],
            ["ASSETS", ""],
            ...bs.cashAccounts.map(a => [`Cash: ${a.name}`, a.balance] as Array<string | number>),
            ["Receivables (customers owe)", bs.receivables],
            ["Stock at cost", bs.stock],
            ["Equipment", bs.equipment],
            ...(bs.jobMaterial > 0 ? [["Job materials", bs.jobMaterial] as Array<string | number>] : []),
            ...(bs.vatAhead > 0 ? [["VAT paid ahead", bs.vatAhead] as Array<string | number>] : []),
            ["Total assets", bs.totalAssets],
            ["LIABILITIES", ""],
            ["Payables (suppliers)", bs.payables],
            ["Bills to pay", bs.billsToPay],
            ["VAT to pay", bs.vatToPay],
            ["Loans", bs.loans],
            ...(bs.deposits > 0 ? [["Job deposits", bs.deposits] as Array<string | number>] : []),
            ["Total liabilities", bs.totalLiabilities],
            ["CAPITAL", ""],
            ["Capital at start", bs.openingCapital],
            ["Money put in", bs.capitalIn],
            ["Profit so far", bs.profitToDate],
            ["Taken out by owner", -bs.drawings],
            ...(bs.difference !== 0 ? [["Not recorded", bs.difference] as Array<string | number>] : []),
            ["Total capital", bs.capital],
            ["Liabilities + capital", Math.round((bs.totalLiabilities + bs.capital) * 100) / 100],
          ],
        };
      }
      if (statement === "cash") {
        return {
          name: "cash-flow",
          rows: [
            ["Statement of cash flow", periodLabel],
            ["Cash at start", cf.openingCash],
            ["OPERATING", ""],
            ["From customers", cf.fromCustomers],
            ["Other income", cf.otherIncome],
            ["To suppliers", -cf.toSuppliers],
            ["Shop expenses paid", -cf.expensesPaid],
            ["VAT paid", -cf.vatPaid],
            ["Loan interest", -cf.interestPaid],
            ["Drawer short or over", cf.drawerDiff],
            ["Net cash from operating", cf.operating],
            ["INVESTING", ""],
            ["Equipment bought", -cf.equipmentBought],
            ["Equipment sold", cf.equipmentSold],
            ["Net cash from investing", cf.investing],
            ["FINANCING", ""],
            ["Owner put in", cf.ownerIn],
            ["Owner took out", -cf.ownerOut],
            ["Loans received", cf.loansIn],
            ["Loans repaid", -cf.loansRepaid],
            ["Net cash from financing", cf.financing],
            ["Change in cash", cf.netChange],
            ["Cash at end", cf.closingCash],
          ],
        };
      }
      return {
        name: "profit-and-loss",
        rows: [
          ["Profit and loss", periodLabel],
          ["Sales (before VAT)", pl.sales],
          ["Dues written by hand", pl.creditGiven],
          ["Other income", pl.otherIncome],
          ["Gain on equipment sold", pl.assetGain],
          ["Total income", pl.income],
          ["Cost of goods sold", -pl.costOfGoods],
          ["Stock lost or re-priced", -pl.stockLosses],
          ["Goods not on the stock list", -pl.purchasesExpensed],
          ["Gross profit", pl.grossProfit],
          ...pl.expenseLines.map(e => [e.unpaid > 0 ? `${e.label} (not paid: ${e.unpaid})` : e.label, -e.amount] as Array<string | number>),
          ["Wear on equipment", -pl.depreciation],
          ["Loan interest", -pl.loanInterest],
          ["Bad debts", -pl.badDebts],
          ["Loss on equipment sold", -pl.assetLoss],
          ["Drawer short or over", -pl.drawerShort],
          ["Total expenses", -pl.totalExpenses],
          ["Net profit", pl.netProfit],
          ["Owner drawings (family & personal)", -pl.drawings],
          ["Profit kept in the business", pl.retained],
          ["VAT collected for GRA (not income)", pl.vatCollected],
        ],
      };
    };
  }

  // ---------- small building blocks ----------
  const row = (label: ReactNode, value: string, opts: { total?: boolean; tone?: string; note?: ReactNode } = {}) => (
    <div className="flex items-baseline justify-between gap-4 py-3 border-b border-nv-100 text-base sm:text-[15px]">
      <span className={`min-w-0 ${opts.total ? "text-ink" : "text-ink/55"}`}>
        {label}
        {opts.note ? <span className="block text-[13px] leading-[18px] text-ink/55 mt-0.5">{opts.note}</span> : null}
      </span>
      <span className={`num flex-shrink-0 ${opts.total ? "text-lg leading-6 font-medium" : ""} ${opts.tone || "text-ink"}`}>{value}</span>
    </div>
  );
  // ---------- forms shared by the sheets ----------
  const [amount, setAmount] = useState("");
  const [amount2, setAmount2] = useState("");
  const [text, setText] = useState("");
  const [accountId, setAccountId] = useState(accounts[0]?.id || "cash");
  const [paidFrom, setPaidFrom] = useState("owner");
  const [life, setLife] = useState(5);
  const [mode, setMode] = useState<"list" | "add">("list");
  const [pickId, setPickId] = useState<string | null>(null);
  /** Set while an account is being chosen: for which line, and what that line is called. */
  const [picking, setPicking] = useState<null | { of: "account" | "paidFrom"; label: string }>(null);
  const num = (v: string) => Math.max(0, Number(v) || 0);

  const openSheet = (s: Sheet) => {
    setAmount("");
    setAmount2("");
    setText("");
    setAccountId(accounts[0]?.id || "cash");
    setPaidFrom("owner");
    setLife(5);
    setMode("list");
    setPickId(null);
    setPicking(null);
    if (s === "vat") setAmount(rawAmount(bs.vatToPay));
    setSheet(s);
  };
  const already = isBn ? "Mewɔ dedaw" : "Already owned";
  const accountName = (id: string) => {
    const account = accounts.find(a => a.id === id);
    return id === "owner" ? already : account ? (isBn ? account.nameBn : account.name) : "";
  };
  /** The line that says into or from which account; a tap opens the list of them. */
  const accountRow = (label: string, of: "account" | "paidFrom" = "account") => (
    <Row label={label} onClick={() => setPicking({ of, label })}>
      {accountName(of === "account" ? accountId : paidFrom)}
    </Row>
  );
  const accountList: PickList | null = picking && {
    title: picking.label,
    value: picking.of === "account" ? accountId : paidFrom,
    items: [
      ...(picking.of === "paidFrom" ? [{ id: "owner", label: already }] : []),
      ...accounts.map(a => ({ id: a.id, label: isBn ? a.nameBn : a.name, value: formatTaka(a.balance) })),
    ],
    onPick: id => {
      if (picking.of === "account") setAccountId(id);
      else setPaidFrom(id);
      setPicking(null);
    },
  };
  /** What every one of these sheets has: closing it, one step back from its form, and the list of accounts. */
  const frame = {
    isBn,
    onClose: () => setSheet(null),
    onBack: mode === "add" ? () => setMode("list") : undefined,
    list: accountList,
    onPickClose: () => setPicking(null),
  };
  const startAdding = () => {
    setPickId(null);
    setText("");
    setAmount("");
    setMode("add");
  };
  const nothing = (text: string) => <p className="py-8 text-center text-sm text-ink/55">{text}</p>;

  const now = Date.now();
  const equipment = fixedAssets.filter(a => !a.soldAt);
  const loans = loanBalances(ledger).filter(l => l.outstanding > 0);
  const bills = expenses.filter(e => e.unpaid).sort((a, b) => (recordTime(a) || 0) - (recordTime(b) || 0));
  const capitalMoves = ledger.filter(e => e.kind === "capital_in" || e.kind === "capital_kind" || e.kind === "opening_adjust");

  const STATEMENTS: Array<{ id: StatementKind; en: string; bn: string }> = [
    { id: "pl", en: "Profit & loss", bn: "Mfasoɔ & nkogu" },
    { id: "balance", en: "Balance sheet", bn: "Gyinabea" },
    { id: "cash", en: "Cash flow", bn: "Sika akɔneaba" },
  ];
  const PERIODS: Array<{ id: StatementPeriod; label: string; on?: string }> = [
    { id: "month", label: isBn ? "Bosome" : "Month", on: monthName(0) },
    // In Twi by its name from the start: "Bosome a atwam" is too long for this row on a phone
    { id: "lastMonth", label: isBn ? monthName(1) : "Last month", on: monthName(1) },
    { id: "year", label: isBn ? "Afe yi" : "Year", on: String(new Date().getFullYear()) },
    { id: "all", label: isBn ? "Nyinaa" : "All" },
    { id: "custom", label: isBn ? "Pɔtee" : "Custom", on: daysText(custom, isBn) },
  ];
  /** `since`: the first day, when the books start later than the period does. */
  const periodRow = (since: number | null = null) => {
    const from = since ?? range?.start ?? 0;
    const dates =
      period === "custom" && range && from < range.end
        ? spanFmt(from, range.end - 1)
        : since !== null
          ? `${isBn ? "Firi" : "Since"} ${dayFmt(since)}`
          : null;
    return (
      <PeriodWords
        isBn={isBn}
        items={PERIODS}
        value={period}
        onChange={id => (id === "custom" ? setSheet("custom") : setPeriod(id))}
        dates={dates}
        onPaper={dates ?? periodLabel}
      />
    );
  };
  // Profit & loss: every cost below gross profit, largest first
  const costLines = [
    ...pl.expenseLines.map(e => ({ ...e, label: expenseName(e.label, isBn) })),
    ...(pl.depreciation > 0.005 ? [{ label: isBn ? "Adwinnadeɛ so teɛ" : "Wear on equipment", amount: pl.depreciation, unpaid: 0 }] : []),
    ...(pl.loanInterest > 0 ? [{ label: isBn ? "Bosea so mfɛntom" : "Loan interest", amount: pl.loanInterest, unpaid: 0 }] : []),
    ...(pl.badDebts > 0 ? [{ label: isBn ? "Aka a ɛrentua" : "Bad debts", amount: pl.badDebts, unpaid: 0 }] : []),
    ...(pl.assetLoss > 0 ? [{ label: isBn ? "Adwinnadeɛ tɔn nkogu" : "Loss on equipment sold", amount: pl.assetLoss, unpaid: 0 }] : []),
    ...(pl.drawerShort > 0 ? [{ label: isBn ? "Sika adaka no asua" : "Drawer short", amount: pl.drawerShort, unpaid: 0 }] : []),
  ]
    .filter(e => e.amount > 0.005)
    .sort((x, y) => y.amount - x.amount);

  // Balance sheet picture. Each line keeps its own shade whatever its size.
  type KeyPart = { label: string; value: number; bg: string; stroke: string; onClick?: () => void };
  const ownParts: KeyPart[] = [
    { label: isBn ? "Sika" : "Cash", value: bs.cash, bg: "bg-em-700", stroke: "stroke-em-700" },
    { label: isBn ? "Akorae" : "Stock", value: bs.stock, bg: "bg-em-400", stroke: "stroke-em-400" },
    { label: isBn ? "Adwinnadeɛ" : "Equipment", value: bs.equipment, bg: "bg-em-300", stroke: "stroke-em-300", onClick: () => openSheet("equipment") },
    { label: isBn ? "Atɔfoɔ aka" : "Receivables", value: bs.receivables, bg: "bg-em-200", stroke: "stroke-em-200" },
    ...(bs.jobMaterial > 0 ? [{ label: isBn ? "Adwuma nneɛma" : "Job materials", value: bs.jobMaterial, bg: "bg-em-500", stroke: "stroke-em-500" }] : []),
    ...(bs.vatAhead > 0 ? [{ label: isBn ? "VAT a woatua dedaw" : "VAT paid ahead", value: bs.vatAhead, bg: "bg-em-100", stroke: "stroke-em-100" }] : []),
  ];
  const oweParts: KeyPart[] = [
    { label: isBn ? "Wura sika" : "Capital", value: bs.capital, bg: "bg-em-700", stroke: "", onClick: () => openSheet("capital") },
    { label: isBn ? "Bosea" : "Loans", value: bs.loans, bg: "bg-nv-500", stroke: "", onClick: () => openSheet("loans") },
    { label: isBn ? "Agorɔfoɔ ka & ka foforɔ" : "Payables & bills", value: bs.payables + bs.billsToPay, bg: "bg-nv-300", stroke: "", onClick: () => openSheet("bills") },
    ...(bs.vatToPay > 0 ? [{ label: isBn ? "VAT a wobɛtua" : "VAT to pay", value: bs.vatToPay, bg: "bg-nv-400", stroke: "", onClick: () => openSheet("vat") }] : []),
    ...(bs.deposits > 0 ? [{ label: isBn ? "Adwuma akatua a aba" : "Job deposits", value: bs.deposits, bg: "bg-nv-200", stroke: "" }] : []),
  ];
  /** One line of a picture's key: its shade, name and amount. Lines that open a sheet carry an arrow. */
  const keyRow = (part: KeyPart) => {
    const body = (
      <>
        <span className={`w-2 h-2 rounded-xs flex-shrink-0 ${part.bg}`} />
        <span className="flex-1 min-w-0 flex items-center gap-0.5 text-ink/60">
          <span className="truncate">{part.label}</span>
          {part.onClick ? <ChevronRight size={13} className="text-ink/30 flex-shrink-0" /> : null}
        </span>
        <span className="num font-medium text-ink flex-shrink-0">{money(part.value)}</span>
      </>
    );
    return part.onClick ? (
      <button key={part.label} onClick={part.onClick} className="w-full flex items-center gap-[7px] py-1 text-[12.5px] text-left cursor-pointer hover:bg-nv-50 rounded-md">
        {body}
      </button>
    ) : (
      <div key={part.label} className="flex items-center gap-[7px] py-1 text-[12.5px]">
        {body}
      </div>
    );
  };

  // Cash flow: everything that came in, and everything that went out
  const { in: moneyIn, out: moneyOut } = moneyInAndOut(cf);

  return (
    <div className="space-y-5">
      {/* Which statement */}
      <UTabs
        fit
        className={`${plain.edge} ${isBn ? "max-[345px]:text-[13px]" : ""}`}
        items={STATEMENTS.map(s => ({ id: s.id, label: isBn ? s.bn : s.en }))}
        value={statement}
        onChange={setStatement}
      />

      {/* ================= Profit & loss ================= */}
      {statement === "pl" && (
        <div>
          {periodRow()}

          <Split
            after
            side={
              <div>
                {/* Where the expenses went: the largest three, the rest behind one line */}
                <div className="flex items-center justify-between gap-3 text-[13px] font-medium text-ink/55">
                  <span>{isBn ? "Dukan ka" : "Expenses"}</span>
                  <span className="num">{money(pl.totalExpenses)}</span>
                </div>
                {costLines.length === 0 ? (
                  <p className="text-[13px] text-ink/55 py-3">{isBn ? "Ka biara nni hɔ" : "No expenses in this period"}</p>
                ) : (
                  <div className="mt-3 flex flex-col gap-3">
                    {(showAllCosts ? costLines : costLines.slice(0, 3)).map(e => (
                      <BarRow
                        key={e.label}
                        label={e.label}
                        value={money(e.amount)}
                        share={(e.amount / costLines[0].amount) * 100}
                        light
                        sub={
                          e.unpaid > 0 ? (
                            <>
                              {isBn ? "Wontuaeɛ" : "Not paid"} <span className="num">{money(e.unpaid)}</span>
                            </>
                          ) : undefined
                        }
                      />
                    ))}
                    {!showAllCosts && costLines.length > 3 && (
                      <BarRow
                        label={
                          <span className="text-ink/55">
                            <span className="num">{tNum(costLines.length - 3)}</span> {isBn ? "foforɔ" : "more"}
                          </span>
                        }
                        value={money(costLines.slice(3).reduce((sum, e) => sum + e.amount, 0))}
                        share={(costLines.slice(3).reduce((sum, e) => sum + e.amount, 0) / costLines[0].amount) * 100}
                        light
                        onClick={() => setShowAllCosts(true)}
                      />
                    )}
                  </div>
                )}

                <div className="mt-5 border-t border-nv-100">
                  <div className="flex items-center justify-between gap-3 py-3 border-b border-nv-100 text-[15px]">
                    <span className="min-w-0">
                      <span className="block text-ink">{isBn ? "Mfasoɔ a aka dukan mu" : "Profit kept"}</span>
                      <span className="block text-[13px] text-ink/55 mt-0.5">
                        {isBn ? "Wura yii" : "After"} <span className="num">{money(pl.drawings)}</span> {isBn ? "akyi" : "drawings"}
                      </span>
                    </span>
                    <span className="num font-medium text-ink flex-shrink-0">{money(pl.retained)}</span>
                  </div>
                  <button onClick={() => setSheet("pl")} className="w-full flex items-center justify-between gap-3 py-3 border-b border-nv-100 text-[15px] text-left cursor-pointer">
                    <span className="text-ink">{isBn ? "Nkontaa no nyinaa" : "Full statement"}</span>
                    <ChevronRight size={15} className="text-ink/30 flex-shrink-0" />
                  </button>
                </div>
              </div>
            }
          >
            {/* Income, what it cost, what was spent, and the profit left */}
            <Waterfall
              steps={[
                { label: isBn ? "Sika a ɛbaeɛ" : "Income", value: pl.income, total: true },
                { label: isBn ? "Nneɛma" : "Goods", value: -pl.costOfSales },
                { label: isBn ? "Dukan ka" : "Expenses", value: -pl.totalExpenses },
                { label: pl.netProfit < -0.005 ? (isBn ? "Nkogu" : "Loss") : isBn ? "Mfasoɔ" : "Profit", value: pl.netProfit, total: true },
              ]}
              format={formatTaka}
            />
          </Split>
        </div>
      )}

      {/* ================= Balance sheet ================= */}
      {statement === "balance" && (
        <div>
          <div className={`${underTabs} font-medium text-ink`}>{dayFmt(bs.asAt)}</div>

          <div className="h-4" />
          <Split
            after
            side={
              <div>
                {/* Whose money that is: the owner's capital and what is owed */}
                <div className="flex items-center justify-between gap-3 text-[13px] font-medium text-ink/55">
                  <span>{isBn ? "Ka + wura sika" : "Owes + capital"}</span>
                  <span className="num">{money(bs.totalLiabilities + bs.capital)}</span>
                </div>
                <div className="mt-3 flex gap-0.5 h-2" aria-hidden>
                  {oweParts
                    .filter(part => part.value > 0)
                    .map(part => (
                      <span key={part.label} className={`rounded-[3px] ${part.bg}`} style={{ flex: `${part.value} 0 0` }} />
                    ))}
                </div>
                <div className="mt-2">{oweParts.map(keyRow)}</div>

                {/* Assets = Liabilities + Capital */}
                <div className="mt-3 flex items-center justify-between gap-3 py-3 border-y border-nv-100 text-[15px]">
                  <span className="text-ink min-w-0">{isBn ? "Deɛ ɛwɔ = ka + wura sika" : "Assets = liabilities + capital"}</span>
                  {bs.balanced ? (
                    <span className="font-medium text-em-700 flex-shrink-0">{isBn ? "Ɛyɛ pɛ" : "Balanced"}</span>
                  ) : (
                    <span className="num font-medium text-ink flex-shrink-0">
                      {isBn ? "Deɛ wɔnkyerɛwee" : "Not recorded"} {money(bs.difference)}
                    </span>
                  )}
                </div>
              </div>
            }
          >
            {/* What the business owns: a thin ring with the total in the middle */}
            <div className="flex flex-wrap items-center justify-center gap-x-[18px] gap-y-3">
              <Ring parts={ownParts} total={bs.totalAssets} label={isBn ? "Deɛ ɛwɔ" : "Owns"} value={money(bs.totalAssets)} />
              <div className="flex-1 min-w-[150px]">{ownParts.map(keyRow)}</div>
            </div>
          </Split>
        </div>
      )}

      {/* ================= Cash flow ================= */}
      {statement === "cash" && (
        <div>
          {periodRow(cf.startsAtOpening)}

          <Split
            after
            side={
              <div>
                <div className="space-y-3">
                  {[
                    { l: isBn ? "Sika a ɛbaeɛ" : "Money in", v: moneyIn, bar: "bg-em-700" },
                    { l: isBn ? "Sika a ɛkɔeɛ" : "Money out", v: moneyOut, bar: "bg-em-300" },
                  ].map(m => (
                    <div key={m.l}>
                      <div className="flex items-center justify-between gap-3 text-[13px]">
                        <span className="text-ink">{m.l}</span>
                        <span className="num font-medium text-ink">{money(m.v)}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-nv-100 overflow-hidden">
                        <div className={`h-full rounded-full ${m.bar}`} style={{ width: `${(m.v / Math.max(1, moneyIn, moneyOut)) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>

                {/* The three groups; tap one for its lines */}
                <div className="mt-5 border-t border-nv-100">
                  {(
                    [
                      {
                        id: "operating",
                        l: isBn ? "Dukan adwuma" : "Operating",
                        v: cf.operating,
                        lines: [
                          { l: isBn ? "Firi atɔfoɔ hɔ" : "From customers", v: cf.fromCustomers },
                          { l: isBn ? "Sika foforɔ" : "Other income", v: cf.otherIncome },
                          { l: isBn ? "Kɔ agorɔfoɔ hɔ" : "To suppliers", v: -cf.toSuppliers },
                          { l: isBn ? "Dukan ka" : "Shop expenses", v: -cf.expensesPaid },
                          { l: isBn ? "VAT a wotuaeɛ" : "VAT paid", v: -cf.vatPaid },
                          { l: isBn ? "Bosea so mfɛntom" : "Loan interest", v: -cf.interestPaid },
                          ...(cf.drawerDiff
                            ? [{ l: cf.drawerDiff > 0 ? (isBn ? "Sika adaka no aboro so" : "Drawer over") : isBn ? "Sika adaka no asua" : "Drawer short", v: cf.drawerDiff }]
                            : []),
                        ],
                      },
                      {
                        id: "investing",
                        l: isBn ? "Adwinnadeɛ" : "Investing",
                        v: cf.investing,
                        lines: [
                          { l: isBn ? "Adwinnadeɛ a wotɔeɛ" : "Equipment bought", v: -cf.equipmentBought },
                          { l: isBn ? "Adwinnadeɛ a wotɔneɛ" : "Equipment sold", v: cf.equipmentSold },
                        ],
                      },
                      {
                        id: "financing",
                        l: isBn ? "Wura & bosea" : "Financing",
                        v: cf.financing,
                        lines: [
                          { l: isBn ? "Wura de baeɛ" : "Owner put in", v: cf.ownerIn },
                          { l: isBn ? "Wura yiiɛ" : "Owner took out", v: -cf.ownerOut },
                          { l: isBn ? "Bosea a wogyeeɛ" : "Loans received", v: cf.loansIn },
                          { l: isBn ? "Bosea a wotuaeɛ" : "Loans repaid", v: -cf.loansRepaid },
                        ],
                      },
                    ] as const
                  ).map(g => {
                    const lines = g.lines.filter(x => Math.abs(x.v) > 0.005);
                    const open = openGroup === g.id;
                    return (
                      <div key={g.id} className="border-b border-nv-100">
                        <button
                          onClick={() => setOpenGroup(open ? null : g.id)}
                          aria-expanded={open}
                          className="w-full flex items-center justify-between gap-3 py-3 text-left text-[15px] cursor-pointer"
                        >
                          <span className="text-ink">{g.l}</span>
                          <span className="flex items-center gap-1 flex-shrink-0">
                            <span className="num font-medium text-ink">{plus(g.v)}</span>
                            <ChevronRight size={15} className={`text-ink/30 transition-transform ${open ? "rotate-90" : ""}`} />
                          </span>
                        </button>
                        <div className={`${open ? "block" : "hidden"} print:block pb-2.5`}>
                          {lines.length === 0 ? (
                            <p className="text-[13px] text-ink/55 py-1.5 pl-3.5">{isBn ? "Biribiara nni hɔ" : "Nothing in this period"}</p>
                          ) : (
                            lines.map(x => (
                              <div key={x.l} className="flex items-center justify-between gap-3 py-1.5 pl-3.5 pr-5 text-[13px]">
                                <span className="text-ink/55">{x.l}</span>
                                <span className="num font-medium text-ink">{plus(x.v)}</span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            }
          >
            {/* Cash at the start, the three movements, cash at the end */}
            <Waterfall
              steps={[
                { label: isBn ? "Mfitiaseɛ" : "Start", value: cf.openingCash, total: true },
                { label: isBn ? "Adwuma" : "Operating", value: cf.operating },
                { label: isBn ? "Adwinnadeɛ" : "Investing", value: cf.investing },
                { label: isBn ? "Bosea" : "Financing", value: cf.financing },
                { label: isBn ? "Awieeɛ" : "End", value: cf.closingCash, total: true },
              ]}
              format={formatTaka}
            />
          </Split>
        </div>
      )}

      {/* ---------------- Profit & loss, every line ---------------- */}
      <BottomSheet open={sheet === "pl"} onClose={() => setSheet(null)} title={isBn ? "Mfasoɔ & Nkogu Nkontaa" : "Profit & loss account"} size="lg">
        <div className="text-[13px] text-ink/55">{periodLabel}</div>
        <Part>{isBn ? "Sika a ɛbaeɛ" : "Income"}</Part>
        {row(isBn ? "Tɔn" : "Sales", money(pl.sales), {
          note: pl.vatCollected > 0 ? <>VAT <span className="num">{money(pl.vatCollected)}</span> {isBn ? "yɛ GRA de" : "is held for GRA"}</> : undefined,
        })}
        {pl.creditGiven > 0 && row(isBn ? "Aka a wɔkyerɛwee" : "Dues written by hand", money(pl.creditGiven))}
        {pl.otherIncome > 0 && row(isBn ? "Sika foforɔ" : "Other income", money(pl.otherIncome))}
        {pl.assetGain > 0 && row(isBn ? "Adwinnadeɛ tɔn mfasoɔ" : "Gain on equipment sold", money(pl.assetGain))}
        {row(isBn ? "Nneɛma no boɔ" : "Cost of goods sold", less(pl.costOfGoods))}
        {Math.abs(pl.stockLosses) > 0.005 && row(isBn ? "Akorae nsakraeɛ" : "Stock lost or re-priced", less(pl.stockLosses))}
        {pl.purchasesExpensed > 0 && row(isBn ? "Nneɛma a ɛnni akorae mu" : "Goods not on the stock list", less(pl.purchasesExpensed))}
        {row(isBn ? "Mfasoɔ nyinaa" : "Gross profit", money(pl.grossProfit), { total: true })}

        <Part>{isBn ? "Dukan ka" : "Expenses"}</Part>
        {pl.expenseLines.map(e => (
          <div key={e.label}>
            {row(expenseName(e.label, isBn), less(e.amount), {
              note: e.unpaid > 0 ? <>{isBn ? "Wontuaeɛ" : "Not paid"} <span className="num">{money(e.unpaid)}</span></> : undefined,
            })}
          </div>
        ))}
        {pl.depreciation > 0.005 && row(isBn ? "Adwinnadeɛ so teɛ" : "Wear on equipment", less(pl.depreciation))}
        {pl.loanInterest > 0 && row(isBn ? "Bosea so mfɛntom" : "Loan interest", less(pl.loanInterest))}
        {pl.badDebts > 0 && row(isBn ? "Aka a ɛrentua" : "Bad debts", less(pl.badDebts))}
        {pl.assetLoss > 0 && row(isBn ? "Adwinnadeɛ tɔn nkogu" : "Loss on equipment sold", less(pl.assetLoss))}
        {pl.drawerShort !== 0 && row(pl.drawerShort > 0 ? (isBn ? "Sika adaka no asua" : "Drawer short") : isBn ? "Sika adaka no aboro so" : "Drawer over", less(pl.drawerShort))}
        {pl.totalExpenses === 0 && nothing(isBn ? "Ka biara nni hɔ" : "No expenses in this period")}
        {row(isBn ? "Ka nyinaa" : "Total expenses", less(pl.totalExpenses), { total: true })}

        <div className="h-3" />
        {row(
          <>
            {isBn ? "Mfasoɔ pɔtee" : "Net profit"}{" "}
            <span className="num text-[13px] text-ink/55">{pl.income > 0 ? `${((pl.netProfit / pl.income) * 100).toFixed(1)}%` : ""}</span>
          </>,
          money(pl.netProfit),
          { total: true, tone: pl.netProfit > 0.005 ? "text-em-700" : undefined }
        )}
        {row(isBn ? "Wura sika a oyii" : "Owner drawings", less(pl.drawings))}
        {row(isBn ? "Mfasoɔ a aka dukan mu" : "Profit kept in the business", money(pl.retained), { total: true })}
        {pl.linesWithoutCost > 0 && (
          <p className="text-[13px] text-ink/55 mt-3">
            {isBn ? "Nneɛma a yɛnnim ne boɔ" : "Sold items with no buying price"} <span className="num text-ink">{tNum(pl.linesWithoutCost)}</span>
          </p>
        )}
      </BottomSheet>

      {/* ---------------- Period: any days, from the calendar ---------------- */}
      {sheet === "custom" && (
        <CustomPeriodSheet
          isBn={isBn}
          value={custom}
          onShow={days => {
            setCustom(days);
            setPeriod("custom");
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}

      {/* ---------------- Equipment ---------------- */}
      {sheet === "equipment" ? (
        <PlainSheet
          {...frame}
          title={mode === "add" ? (isBn ? "Adwinnadeɛ foforɔ" : "Add equipment") : isBn ? "Adwinnadeɛ" : "Equipment"}
          footer={
            mode === "add" ? (
              <MainButton
                isBn={isBn}
                need={!text.trim() ? (isBn ? "Din" : "Name") : num(amount) <= 0 && (isBn ? "Ne boɔ" : "Value")}
                onClick={() =>
                  askIfShort(paidFrom, paidFrom === "owner" ? 0 : num(amount), () => {
                    addFixedAsset({ name: text, cost: num(amount), lifeYears: life, paidFrom });
                    setMode("list");
                    setText("");
                    setAmount("");
                  })
                }
              >
                {isBn ? "Kora" : "Save"}
              </MainButton>
            ) : (
              <button onClick={() => startAdding()} className={mainButton}>
                {isBn ? "Adwinnadeɛ foforɔ" : "Add equipment"}
              </button>
            )
          }
        >
          {mode === "add" ? (
            <>
              <Field label={isBn ? "Din" : "Name"} value={text} onChange={setText} placeholder="Fridge" autoFocus />
              <Field label={isBn ? "Ne boɔ" : "Value"} money value={amount} onChange={setAmount} />
              {accountRow(isBn ? "Tua fi" : "Paid from", "paidFrom")}
              <Part>{isBn ? "Mfeɛ a ɛbɛkyɛ" : "Years it will last"}</Part>
              <Words fit items={[2, 5, 10, 20].map(y => ({ id: String(y), label: tNum(y) }))} value={String(life)} onChange={y => setLife(Number(y))} />
            </>
          ) : equipment.length === 0 ? (
            nothing(isBn ? "Adwinnadeɛ biara nni hɔ" : "No equipment yet")
          ) : (
            equipment.map(a => (
              <div key={a.id}>
                <ListRow
                  tight
                  name={a.name}
                  sub={`${isBn ? "Ne boɔ mfitiaseɛ" : "Cost"} ${formatTaka(a.cost)} · ${isBn ? "Mfeɛ" : "Years"} ${tNum(a.lifeYears)}`}
                  value={money(Math.round(assetValue(a, now) * 100) / 100)}
                  action={
                    <button onClick={() => { setPickId(pickId === a.id ? null : a.id); setAmount(""); }} className={plain.act}>
                      {isBn ? "Tɔn" : "Sell"}
                    </button>
                  }
                />
                {pickId === a.id && (
                  <div className="pb-4">
                    <Field label={isBn ? "Sika a wonyaeɛ" : "Money received"} money value={amount} onChange={setAmount} />
                    {accountRow(isBn ? "Kɔ akawnt" : "Into account")}
                    <button
                      onClick={() => {
                        sellFixedAsset(a.id, num(amount), accountId);
                        setPickId(null);
                      }}
                      className={`${plain.side} w-full mt-3`}
                    >
                      {num(amount) > 0 ? (isBn ? "Tɔn" : "Sell for") + " " + formatTaka(num(amount)) : isBn ? "Yi fi hɔ (₵0)" : "Remove (sold for ₵0)"}
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </PlainSheet>
      ) : null}

      {/* ---------------- Loans ---------------- */}
      {sheet === "loans" ? (
        <PlainSheet
          {...frame}
          title={mode === "add" ? (isBn ? "Bosea foforɔ" : "Add a loan") : isBn ? "Bosea" : "Loans"}
          footer={
            mode === "add" ? (
              <MainButton
                isBn={isBn}
                need={!text.trim() ? (isBn ? "Deɛ ɔbɔɔ wo bosea" : "Lender") : num(amount) <= 0 && (isBn ? "Sika dodoɔ" : "Amount received")}
                onClick={() => {
                  addCashDeposit(accountId, num(amount), text.trim(), "loan");
                  setMode("list");
                  setText("");
                  setAmount("");
                }}
              >
                {isBn ? "Kora" : "Save"}
              </MainButton>
            ) : (
              <button onClick={() => startAdding()} className={mainButton}>
                {isBn ? "Bosea foforɔ" : "Add a loan"}
              </button>
            )
          }
        >
          {mode === "add" ? (
            <>
              <Field label={isBn ? "Deɛ ɔbɔɔ wo bosea" : "Lender"} value={text} onChange={setText} placeholder="Ecobank" autoFocus />
              <Field label={isBn ? "Sika dodoɔ" : "Amount received"} money value={amount} onChange={setAmount} />
              {accountRow(isBn ? "Kɔ akawnt" : "Into account")}
            </>
          ) : loans.length === 0 ? (
            nothing(isBn ? "Bosea biara nni hɔ" : "No loans")
          ) : (
            loans.map(l => {
              const offer = smeLoanOffers.find(o => o.id === l.ref && o.status === "disbursed");
              const due = Math.min(num(amount), l.outstanding) + num(amount2);
              return (
                <div key={l.ref}>
                  <ListRow
                    tight
                    name={l.lender}
                    sub={`${isBn ? "Wogyeeɛ" : "Received"} ${formatTaka(l.received)} · ${isBn ? "Mfɛntom" : "Interest paid"} ${formatTaka(l.interestPaid)}`}
                    value={money(l.outstanding)}
                    action={
                      <button
                        onClick={() => {
                          setPickId(pickId === l.ref ? null : l.ref);
                          // A loan from Banking & Loans has fixed instalments: fill one in
                          const total = offer ? offer.totalInstallments || offer.tenureMonths : 0;
                          const part = offer && total > 0 ? Math.min(l.outstanding, Math.round((l.received / total) * 100) / 100) : 0;
                          const scale = offer && offer.eligibleAmount > 0 ? l.received / offer.eligibleAmount : 1;
                          setAmount(rawAmount(part));
                          setAmount2(offer ? rawAmount(Math.round((offer.monthlyEMI * scale - part) * 100) / 100) : "");
                        }}
                        className={plain.act}
                      >
                        {isBn ? "Tua" : "Repay"}
                      </button>
                    }
                  />
                  {pickId === l.ref && (
                    <div className="pb-4">
                      <Field label={isBn ? "Bosea no fa" : "Loan part"} money value={amount} onChange={setAmount} />
                      <Field label={isBn ? "Mfɛntom" : "Interest"} money value={amount2} onChange={setAmount2} />
                      {accountRow(isBn ? "Tua fi" : "Pay from")}
                      <MainButton
                        isBn={isBn}
                        need={due <= 0 && { say: isBn ? "Kyerɛw sika dodoɔ" : "Enter amount", at: isBn ? "Bosea no fa" : "Loan part" }}
                        onClick={() =>
                          askIfShort(accountId, due, () => {
                            repayLoan(l.ref, num(amount), num(amount2), accountId);
                            setPickId(null);
                          })
                        }
                        look={plain.side}
                        className="w-full mt-3"
                      >
                        {isBn ? "Tua" : "Pay"} {formatTaka(due)}
                      </MainButton>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </PlainSheet>
      ) : null}

      {/* ---------------- Owner's money ---------------- */}
      {sheet === "capital" ? (
        <PlainSheet
          {...frame}
          title={mode === "add" ? (isBn ? "Fa sika hyɛ mu" : "Put money in") : isBn ? "Wura sika" : "Capital"}
          footer={
            mode === "add" ? (
              <MainButton
                isBn={isBn}
                need={num(amount) <= 0 && (isBn ? "Sika dodoɔ" : "Amount")}
                onClick={() => {
                  addCashDeposit(accountId, num(amount), text.trim() || "Owner added money", "capital");
                  setMode("list");
                  setText("");
                  setAmount("");
                }}
              >
                {isBn ? "Kora" : "Save"}
              </MainButton>
            ) : (
              <button onClick={() => startAdding()} className={mainButton}>
                {isBn ? "Fa sika hyɛ mu" : "Put money in"}
              </button>
            )
          }
        >
          {mode === "add" ? (
            <>
              <HeroField label={isBn ? "Sika dodoɔ" : "Amount"} value={amount} onChange={setAmount} autoFocus />
              {accountRow(isBn ? "Kɔ akawnt" : "Into account")}
              <Field label={isBn ? "Nkyerɛkyerɛmu" : "Note"} value={text} onChange={setText} placeholder={isBn ? "sɛ ɛwɔ hɔ" : "optional"} />
            </>
          ) : (
            <>
              {row(isBn ? "Mfitiaseɛ sika" : "Capital at start", money(bs.openingCapital))}
              {row(isBn ? "Sika a wode baeɛ" : "Money put in", money(bs.capitalIn))}
              {row(isBn ? "Mfasoɔ" : "Profit so far", money(bs.profitToDate))}
              {row(isBn ? "Deɛ wura no yiiɛ" : "Taken out by owner", less(bs.drawings))}
              {bs.difference !== 0 && row(isBn ? "Deɛ wɔnkyerɛwee" : "Not recorded", money(bs.difference))}
              {row(isBn ? "Nyinaa" : "Total capital", money(bs.capital), { total: true })}
              {capitalMoves.length > 0 && (
                <>
                  <Part>{isBn ? "Sika a wode baeɛ" : "Money put in"}</Part>
                  {capitalMoves.slice(0, 40).map(e => (
                    <ListRow key={e.id} tight name={e.note || (isBn ? "Wura sika" : "Owner's money")} sub={dayFmt(new Date(e.at).getTime())} value={money(e.amount)} />
                  ))}
                </>
              )}
            </>
          )}
        </PlainSheet>
      ) : null}

      {/* ---------------- Bills to pay ---------------- */}
      {sheet === "bills" ? (
        <PlainSheet {...frame} title={isBn ? "Agorɔfoɔ ka & ka foforɔ" : "Payables & bills"}>
          {row(isBn ? "Agorɔfoɔ ka" : "Payables", money(bs.payables))}
          {row(isBn ? "Ka a wontuaeɛ" : "Bills to pay", money(bs.billsToPay))}
          {bills.length === 0
            ? nothing(isBn ? "Ka biara nni hɔ" : "No unpaid bills")
            : bills.map(b => (
                <div key={b.id}>
                  <ListRow
                    tight
                    name={expenseName(b.category, isBn)}
                    sub={[b.date, b.note].filter(Boolean).join(" · ")}
                    value={formatTaka(b.amount)}
                    action={
                      <button onClick={() => setPickId(pickId === b.id ? null : b.id)} className={plain.act}>
                        {isBn ? "Tua" : "Pay"}
                      </button>
                    }
                  />
                  {pickId === b.id && (
                    <div className="pb-4">
                      {accountRow(isBn ? "Tua fi" : "Pay from")}
                      <button
                        onClick={() =>
                          askIfShort(accountId, b.amount, () => {
                            payExpense(b.id, accountId);
                            setPickId(null);
                          })
                        }
                        className={`${plain.side} w-full mt-3`}
                      >
                        {isBn ? "Tua" : "Pay"} {formatTaka(b.amount)}
                      </button>
                    </div>
                  )}
                </div>
              ))}
        </PlainSheet>
      ) : null}

      {/* ---------------- VAT ---------------- */}
      {sheet === "vat" ? (
        <PlainSheet
          {...frame}
          title={isBn ? "Tua VAT" : "Pay VAT"}
          footer={
            <MainButton
              isBn={isBn}
              need={num(amount) <= 0 && (isBn ? "Sika dodoɔ" : "Amount")}
              onClick={() =>
                askIfShort(accountId, num(amount), () => {
                  payVat(num(amount), accountId);
                  setSheet(null);
                })
              }
            >
              {isBn ? "Tua" : "Pay"} {formatTaka(num(amount))}
            </MainButton>
          }
        >
          <HeroField label={isBn ? "Sika dodoɔ" : "Amount"} value={amount} onChange={setAmount} />
          {accountRow(isBn ? "Tua fi" : "Paid from")}
        </PlainSheet>
      ) : null}
    </div>
  );
}
