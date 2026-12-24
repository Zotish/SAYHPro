import { useState, useMemo, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Printer, Download, Check, ChevronRight, MoreVertical, Landmark, Smartphone } from "lucide-react";
import { useApp, paymentLabel } from "../context/AppContext";
import { useBack, useKept, useStop } from "../context/Trail";
import { toast } from "../components/Toast";
import PerformancePanel from "../components/PerformancePanel";
import FinancialStatements, { type StatementExport } from "../components/FinancialStatements";
import { useBooks } from "../context/useBooks";
import { buildProfitAndLoss } from "../utils/financialStatements";
import { REPORTS_TAB_KEY } from "../components/LimitAlertPopup";
import BottomSheet from "../components/BottomSheet";
import PlainPage, { BarRow, plain } from "../components/PlainPage";
import PlainSheet, { Field, Hero, Part, Row, Tap, greenLink, mainButton } from "../components/SheetKit";
import { shortName } from "../utils/avatar";
import {
  summarizeCashDiscounts,
  summarizeNonCashDiscounts,
  collectCashDiscounts,
  collectNonCashDiscounts,
  dailyDiscountSeries,
  isNonOperationalExpense,
  lastDaysRange,
  monthRange,
  saleCost,
  DateRange,
} from "../utils/erpCalculations";

interface ReportsProps {
  lang: "en" | "bn";
  showPL?: boolean;
  showTax?: boolean;
  setScreen: (s: string) => void;
  onBack?: () => void;
}

interface TaxMonthRecord {
  id: string;
  month: string;
  monthBn: string;
  year: number;
  turnover: number;
  outputVat: number;
  inputRebate: number;
  netPayable: number;
  status: "paid" | "due";
  challanNo?: string;
  paidDate?: string;
  paymentMethod?: string;
}

const initialTaxRecords: TaxMonthRecord[] = [
  {
    id: "TAX-2026-09",
    month: "September",
    monthBn: "Ɛbɔ (September)",
    year: 2026,
    turnover: 320000,
    outputVat: 16000,
    inputRebate: 6800,
    netPayable: 9200,
    status: "due",
  },
  {
    id: "TAX-2026-08",
    month: "August",
    monthBn: "Ɔsannaa (August)",
    year: 2026,
    turnover: 410000,
    outputVat: 20500,
    inputRebate: 8200,
    netPayable: 12300,
    status: "paid",
    challanNo: "GRA-CHL-8829104",
    paidDate: "Aug 14, 2026",
    paymentMethod: "GRA Taxpayers Portal (GCB Bank)",
  },
  {
    id: "TAX-2026-07",
    month: "July",
    monthBn: "Kitawonsa (July)",
    year: 2026,
    turnover: 385000,
    outputVat: 19250,
    inputRebate: 7700,
    netPayable: 11550,
    status: "paid",
    challanNo: "GRA-CHL-7719201",
    paidDate: "Jul 12, 2026",
    paymentMethod: "MTN MoMo GRA e-Payment",
  },
  {
    id: "TAX-2026-06",
    month: "June",
    monthBn: "June",
    year: 2026,
    turnover: 350000,
    outputVat: 17500,
    inputRebate: 7000,
    netPayable: 10500,
    status: "paid",
    challanNo: "GRA-CHL-6610382",
    paidDate: "Jun 11, 2026",
    paymentMethod: "Bank of Ghana / Ecobank GRA Gateway",
  },
];

/** Three-dot button in the bar: a short menu that picks which report the page shows. */
function ReportMenu<T extends string>({
  items,
  value,
  onChange,
  label,
  shape,
  size,
}: {
  items: Array<{ id: T; label: string }>;
  value: T;
  onChange: (id: T) => void;
  label: string;
  shape: string;
  size: number;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const close = () => setPos(null);
  useBack(pos ? 1 : 0, close);
  useEffect(() => {
    if (!pos) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPos(null);
    };
    const onResize = () => setPos(null);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [pos]);
  const toggle = () => {
    if (pos) return close();
    const r = btn.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
  };
  return (
    <>
      <button
        ref={btn}
        onClick={toggle}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={!!pos}
        className={`${shape} flex items-center justify-center text-ink hover:bg-nv-100 active:bg-nv-100 cursor-pointer ${pos ? "bg-nv-100" : ""}`}
      >
        <MoreVertical size={size} />
      </button>
      {pos &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[70]" onClick={close} aria-hidden />
            <div role="menu" aria-label={label} className="fixed z-[71] w-52 py-1.5 bg-white rounded-xl border border-nv-200 shadow-lg" style={{ top: pos.top, right: pos.right }}>
              {items.map(it => {
                const on = it.id === value;
                return (
                  <button
                    key={it.id}
                    role="menuitemradio"
                    aria-checked={on}
                    onClick={() => {
                      close();
                      onChange(it.id);
                    }}
                    className="w-full h-11 px-4 flex items-center justify-between gap-3 text-[15px] text-ink text-left hover:bg-nv-50 active:bg-nv-100 cursor-pointer"
                  >
                    <span className={on ? "font-medium" : ""}>{it.label}</span>
                    {on ? <Check size={16} className="text-em-700 flex-shrink-0" /> : null}
                  </button>
                );
              })}
            </div>
          </>,
          document.body
        )}
    </>
  );
}

export default function Reports({ lang, showPL, showTax }: ReportsProps) {
  const { sales, expenses, customers, suppliers, settings, updateSettings, vatPayments, markVatPaid, undoThis, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  // Phone app bar slot (rendered by Layout) for the print / download buttons
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  useEffect(() => setBarEl(document.getElementById("mobile-bar-actions")), []);

  const [activeTab] = useKept<"pl" | "sales" | "expenses" | "dues" | "tax" | "discounts" | "comparison">("reports.view", () => {
    // The limit popup can ask for a tab (e.g. Discounts)
    try {
      const asked = sessionStorage.getItem(REPORTS_TAB_KEY);
      if (asked) {
        sessionStorage.removeItem(REPORTS_TAB_KEY);
        if (asked === "discounts" || asked === "comparison" || asked === "sales") return asked;
      }
    } catch {
      /* ignore */
    }
    return showPL ? "pl" : showTax ? "tax" : "pl";
  }
  );

  // Feature 3 & 4: Discounts Tracking State
  const [discountPeriod, setDiscountPeriod] = useKept<"today" | "week" | "month" | "all">("reports.discounts", "month");
  const [showDiscountThresholdModal, setShowDiscountThresholdModal] = useState(false);
  const [cashThresholdInput, setCashThresholdInput] = useState((settings.cashDiscountMonthlyThreshold || 1000).toString());
  const [nonCashThresholdInput, setNonCashThresholdInput] = useState((settings.nonCashDiscountMonthlyThreshold || 500).toString());

  // VAT returns, with the ones marked as paid on this phone
  const taxRecords = useMemo<TaxMonthRecord[]>(
    () => initialTaxRecords.map(t => (vatPayments[t.id] ? { ...t, ...vatPayments[t.id], status: "paid" } : t)),
    [vatPayments]
  );
  const [selectedTaxMonth, setSelectedTaxMonth] = useState<TaxMonthRecord | null>(null);

  // Headline figures (all time). Profit comes from the same books as the statements below.
  const books = useBooks();
  const allTime = useMemo(() => buildProfitAndLoss(books), [books]);
  // The statements tab hands over its CSV builder for the Download button
  const statementExport = useRef<StatementExport | null>(null);
  const totalRevenue = sales.reduce((sum, s) => sum + s.grandTotal, 0);
  // Cost of goods includes free extras — they left the shelf too
  const totalCOGS = sales.reduce((sum, s) => sum + saleCost(s), 0);
  const netProfit = allTime.netProfit;
  const netMargin = totalRevenue > 0 ? ((netProfit / totalRevenue) * 100).toFixed(1) : "0.0";

  // Tax calculations
  const defaultTaxRate = settings.vatRegistered ? 20 : settings.taxRate || 5;
  const totalSalesVatCollected = Math.round(totalRevenue * (defaultTaxRate / 100));
  const totalInputVatRebate = Math.round(totalCOGS * 0.03); // 3% input credit
  const currentNetVatPayable = Math.max(0, totalSalesVatCollected - totalInputVatRebate);
  const totalTaxPaidThisYear = taxRecords.filter(t => t.status === "paid").reduce((sum, t) => sum + t.netPayable, 0);

  // Features 3 & 4: discount ledgers for the selected view
  const discountRange: DateRange | null = useMemo(() => {
    if (discountPeriod === "today") return lastDaysRange(1);
    if (discountPeriod === "week") return lastDaysRange(7);
    if (discountPeriod === "month") return monthRange();
    return null;
  }, [discountPeriod]);

  const cashDiscountsList = useMemo(() => collectCashDiscounts(sales, discountRange), [sales, discountRange]);
  const nonCashDiscountsList = useMemo(() => collectNonCashDiscounts(sales, discountRange), [sales, discountRange]);

  const cashDiscountSummary = useMemo(
    () => summarizeCashDiscounts(cashDiscountsList, settings.cashDiscountMonthlyThreshold || 1000),
    [cashDiscountsList, settings.cashDiscountMonthlyThreshold]
  );
  const nonCashDiscountSummary = useMemo(
    () => summarizeNonCashDiscounts(nonCashDiscountsList, settings.nonCashDiscountMonthlyThreshold || 500),
    [nonCashDiscountsList, settings.nonCashDiscountMonthlyThreshold]
  );
  const freeCostValue = nonCashDiscountsList.reduce((s, d) => s + d.totalCostValue, 0);
  const haggleTotal = cashDiscountsList.reduce((s, d) => s + d.priceReduction, 0);
  const checkoutTotal = cashDiscountsList.reduce((s, d) => s + d.checkoutDiscount, 0);

  // Limits are monthly — always judged on this calendar month, whatever view is selected
  const monthCashTotal = useMemo(
    () => collectCashDiscounts(sales, monthRange()).reduce((s, d) => s + d.discountValue, 0),
    [sales]
  );
  const monthFreeTotal = useMemo(
    () => collectNonCashDiscounts(sales, monthRange()).reduce((s, d) => s + d.totalDiscountValue, 0),
    [sales]
  );
  const monthCash = summarizeCashDiscounts([{ discountValue: monthCashTotal, originalAmount: 0 }], settings.cashDiscountMonthlyThreshold || 1000);
  const monthFree = summarizeNonCashDiscounts([{ totalDiscountValue: monthFreeTotal, freeQuantity: 0 }], settings.nonCashDiscountMonthlyThreshold || 500);
  const discountDays = useMemo(() => dailyDiscountSeries(sales, 7), [sales]);
  const maxDay = Math.max(1, ...discountDays.map(d => d.cash + d.nonCash));

  // ---- Real CSV export of whatever tab is open ----
  const csvCell = (v: string | number) => {
    const t = String(v ?? "");
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const downloadCsv = (name: string, rows: Array<Array<string | number>>) => {
    const blob = new Blob(["\uFEFF" + rows.map(r => r.map(csvCell).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const handleExportReport = () => {
    if (activeTab === "sales") {
      downloadCsv("sales", [
        ["Invoice", "Date", "Time", "Customer", "Payment", "Subtotal", "Discount", "Total", "Paid", "Due"],
        ...sales.map(x => [x.invoiceNo, x.date, x.time, x.customer, paymentLabel(x.paymentMethod), x.subtotal, x.discount, x.grandTotal, x.paid, x.due]),
      ]);
    } else if (activeTab === "expenses") {
      downloadCsv("expenses", [
        ["Date", "Category", "Type", "Amount", "Paid from", "Note"],
        ...expenses.map(x => [x.date, x.category, isNonOperationalExpense(x) ? "Personal" : "Shop", x.amount, x.paidFrom, x.note]),
      ]);
    } else if (activeTab === "dues") {
      downloadCsv("dues", [
        ["Type", "Name", "Phone", "Amount"],
        ...customers.filter(c => c.due > 0).map(c => ["Customer owes you", c.name, c.phone, c.due]),
        ...suppliers.filter(x => x.due > 0).map(x => ["You owe supplier", x.name, x.contact, x.due]),
      ]);
    } else if (activeTab === "discounts") {
      downloadCsv("discounts", [
        ["Invoice", "Date", "Customer", "Type", "Detail", "Value"],
        ...cashDiscountsList.map(d => [d.invoiceNo, d.date, d.customer, "Cash discount", `${d.checkoutDiscount} off bill + ${d.priceReduction} haggled`, d.discountValue]),
        ...nonCashDiscountsList.map(d => [d.invoiceNo, d.date, d.customer, "Free extra", `${d.productName}: ${d.freeQuantity} free with ${d.paidQuantity}`, d.totalDiscountValue]),
      ]);
    } else if (activeTab === "tax") {
      downloadCsv("vat-returns", [
        ["Period", "Sales", "Output VAT", "Input rebate", "Net payable", "Status", "Reference"],
        ...taxRecords.map(t => [`${t.month} ${t.year}`, t.turnover, t.outputVat, t.inputRebate, t.netPayable, t.status, t.challanNo || ""]),
      ]);
    } else if (statementExport.current) {
      // Whichever statement is open: Profit & Loss, balance sheet or cash flow
      const statement = statementExport.current();
      downloadCsv(statement.name, [["Line", "Amount"], ...statement.rows]);
    }
    toast({ type: "success", title: isBn ? "Wɔde CSV akɔ" : "CSV downloaded" });
  };

  const handlePrint = () => {
    window.print();
  };

  const markTaxPaid = (rec: TaxMonthRecord, paymentMethod?: string, reference?: string) => {
    markVatPaid(rec.id, {
      paidDate: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      paymentMethod,
      challanNo: reference,
    });
    setSelectedTaxMonth(null);
    toast({
      type: "success",
      title: isBn ? `Wɔatua VAT · ${rec.monthBn.replace(/ \(.*/, "")}` : `${rec.month} VAT paid`,
      undo: undoThis(),
      undone: "Payment undone",
    });
  };

  const [showAllSales, setShowAllSales] = useKept("reports.allSales", false);
  const owedToYou = customers.filter(c => c.due > 0).sort((a, b) => b.due - a.due);
  const youOwe = suppliers.filter(x => x.due > 0).sort((a, b) => b.due - a.due);
  const sortedExpenses = [...expenses].sort((a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0));
  const ledger = [
    ...nonCashDiscountsList.map((nc, idx) => ({
      key: `nc-${idx}`,
      time: nc.time,
      invoiceNo: nc.invoiceNo,
      date: nc.date,
      customer: nc.customer,
      free: true,
      detail: `${nc.productName} · ${isBn ? "Kwa" : "Free"} ${tNum(nc.freeQuantity)}`,
      value: nc.totalDiscountValue,
    })),
    ...cashDiscountsList.map((cd, idx) => ({
      key: `cd-${idx}`,
      time: cd.time,
      invoiceNo: cd.invoiceNo,
      date: cd.date,
      customer: cd.customer,
      free: false,
      detail: [cd.checkoutDiscount > 0 ? `${formatTaka(cd.checkoutDiscount)} ${isBn ? "bill so" : "off bill"}` : "", cd.priceReduction > 0 ? `${formatTaka(cd.priceReduction)} ${isBn ? "boɔ so" : "haggled"}` : ""]
        .filter(Boolean)
        .join(" + "),
      value: cd.discountValue,
    })),
  ].sort((a, b) => b.time - a.time);

  const TABS = [
    { id: "pl" as const, label: "Statements", labelBn: "Nkontaa" },
    { id: "comparison" as const, label: "Compare", labelBn: "Toto ho" },
    { id: "sales" as const, label: "Sales", labelBn: "Tɔn" },
    { id: "expenses" as const, label: "Expenses", labelBn: "Ka" },
    { id: "dues" as const, label: "Dues", labelBn: "Aka" },
    { id: "discounts" as const, label: "Discounts", labelBn: "Teɛ" },
  ];
  // Tax & VAT is its own screen (More / sidebar), opened with showTax
  const taxOnly = !!showTax;

  const card = "bg-white rounded-2xl border border-nv-200";
  const line = (labelText: string, value: string, opts?: { strong?: boolean; muted?: boolean; tone?: string; indent?: boolean }) => (
    <div className={`flex items-baseline justify-between gap-3 py-2 ${opts?.indent ? "pl-3" : ""}`}>
      <span className={`text-sm ${opts?.strong ? "font-semibold text-ink" : opts?.muted ? "text-ink/55" : "text-ink/75"}`}>{labelText}</span>
      <span className={`num text-sm flex-shrink-0 ${opts?.strong ? "font-bold" : "font-medium"} ${opts?.tone || "text-ink"}`}>{value}</span>
    </div>
  );
  const listHeader = (title: string, right?: string) => (
    <div className="flex items-baseline justify-between px-4 sm:px-5 pt-4 pb-2">
      <h3 className="font-display font-bold text-sm text-ink">{title}</h3>
      {right ? <span className="text-xs text-ink/50">{right}</span> : null}
    </div>
  );

  // A report picked from the menu is a view of its own, at the top of the page: "back" returns to the one before it
  const { openView } = useStop();
  const openReport = (id: (typeof TABS)[number]["id"]) => {
    if (id === activeTab) document.querySelector("main")?.scrollTo({ top: 0 });
    else openView({ "reports.view": id });
  };

  const actions = (shape: string, size: number, withMenu = false) => (
    <div className="flex items-center gap-1">
      <button
        onClick={handlePrint}
        aria-label={isBn ? "Tintim" : "Print"}
        title={isBn ? "Tintim" : "Print"}
        className={`${shape} flex items-center justify-center text-ink hover:bg-nv-100 active:bg-nv-100 cursor-pointer`}
      >
        <Printer size={size} />
      </button>
      <button
        onClick={handleExportReport}
        aria-label={isBn ? "Twe CSV" : "Download CSV"}
        title={isBn ? "Twe CSV" : "Download CSV"}
        className={`${shape} flex items-center justify-center text-ink hover:bg-nv-100 active:bg-nv-100 cursor-pointer`}
      >
        <Download size={size} />
      </button>
      {withMenu && (
        <ReportMenu
          items={TABS.map(t => ({ id: t.id, label: isBn ? t.labelBn : t.label }))}
          value={activeTab === "tax" ? "pl" : activeTab}
          onChange={openReport}
          label={isBn ? "Yi amanneɛbɔ" : "Choose report"}
          shape={shape}
          size={size}
        />
      )}
    </div>
  );

  // ---------------- One VAT return (sheet) ----------------
  const openReturn = (rec: TaxMonthRecord) => setSelectedTaxMonth(rec);
  const taxSheet = selectedTaxMonth?.status === "due" ? (
      <PayVatSheet
        isBn={isBn}
        month={selectedTaxMonth}
        onClose={() => setSelectedTaxMonth(null)}
        onPaid={(way, reference) => markTaxPaid(selectedTaxMonth, way, reference)}
      />
  ) : (
      <BottomSheet
        open={!!selectedTaxMonth}
        onClose={() => setSelectedTaxMonth(null)}
        title={selectedTaxMonth ? (isBn ? `${selectedTaxMonth.monthBn} ${selectedTaxMonth.year}` : `${selectedTaxMonth.month} ${selectedTaxMonth.year}`) : ""}
        footer={
          <button onClick={() => setSelectedTaxMonth(null)} className="w-full h-11 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer">
            {isBn ? "To mu" : "Close"}
          </button>
        }
      >
        {selectedTaxMonth && (
          <div className="space-y-4">
            <div>
              <div className="text-xs text-ink/55">{isBn ? "VAT a wobɛtua" : "VAT to pay"}</div>
              <div className="num text-2xl font-bold text-ink mt-0.5">{formatTaka(selectedTaxMonth.netPayable)}</div>
            </div>
            <div className="divide-y divide-nv-100 border-y border-nv-100">
              {line(isBn ? "Tɔn" : "Sales", formatTaka(selectedTaxMonth.turnover), { muted: true })}
              {line(isBn ? "Output VAT" : "Output VAT", formatTaka(selectedTaxMonth.outputVat), { muted: true })}
              {line(isBn ? "Input VAT a ɛsan ba" : "Input VAT credit", `−${formatTaka(selectedTaxMonth.inputRebate)}`, { muted: true })}
            </div>

            <div className="rounded-xl bg-nv-50 border border-nv-200 px-3.5 py-3 space-y-1 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-ink/55">{isBn ? "Wɔatua" : "Paid on"}</span>
                <span className="text-ink font-medium">{selectedTaxMonth.paidDate}</span>
              </div>
              {selectedTaxMonth.paymentMethod ? (
                <div className="flex justify-between gap-3">
                  <span className="text-ink/55">{isBn ? "Kwan" : "Via"}</span>
                  <span className="text-ink font-medium text-right">{selectedTaxMonth.paymentMethod}</span>
                </div>
              ) : null}
              {selectedTaxMonth.challanNo ? (
                <div className="flex justify-between gap-3">
                  <span className="text-ink/55">{isBn ? "Nɔma" : "Reference"}</span>
                  <span className="num text-ink font-medium">{selectedTaxMonth.challanNo}</span>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </BottomSheet>
  );

  // Tax & VAT: the returns as a chart, what is owed, and the return that is due
  if (taxOnly) {
    const months = taxRecords.slice(0, 6).reverse(); // oldest on the left
    const tallest = Math.max(1, ...months.map(m => m.netPayable));
    const dueReturns = taxRecords.filter(r => r.status === "due");
    const monthName = (rec: TaxMonthRecord) => (isBn ? `${rec.monthBn} ${rec.year}` : `${rec.month} ${rec.year}`);
    return (
      <PlainPage>
        {barEl && createPortal(actions("w-10 h-10 rounded-full", 19), barEl)}
        <div className="hidden lg:flex items-center justify-between gap-3">
          <h2 className="font-display font-semibold text-lg text-ink">{isBn ? "GRA Tax & VAT" : "Tax & VAT"}</h2>
          {actions("w-9 h-9 rounded-lg border border-nv-200 bg-white", 17)}
        </div>

        {/* VAT returns, month by month. Tap a month for its details. */}
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <span className={plain.label}>{isBn ? "Woatua afe yi" : "Paid this year"}</span>
            <span className={plain.mid}>{formatTaka(totalTaxPaidThisYear)}</span>
          </div>
          <div className="flex gap-4 text-[11px] text-ink/55">
            {months.map(m => (
              <span key={m.id} className="num flex-1 text-center truncate">
                {formatTaka(m.netPayable)}
              </span>
            ))}
          </div>
          <div className="flex items-end gap-4 h-[110px] border-b border-nv-200">
            {months.map(m => (
              <button
                key={m.id}
                onClick={() => openReturn(m)}
                aria-label={`${monthName(m)}: ${formatTaka(m.netPayable)}, ${m.status === "paid" ? "paid" : "due"}`}
                className="flex-1 h-full flex items-end cursor-pointer"
              >
                <span className={`block w-full rounded-t-[4px] ${m.status === "paid" ? "bg-em-700" : "bg-em-200"}`} style={{ height: `${Math.max(3, (m.netPayable / tallest) * 100)}%` }} />
              </button>
            ))}
          </div>
          <div className="flex gap-4 text-[11px] text-ink/55">
            {months.map(m => (
              <span key={m.id} className="flex-1 text-center">
                {(isBn ? m.monthBn : m.month).slice(0, 3)}
              </span>
            ))}
          </div>
          <div className="flex gap-4 text-[13px] text-ink/55">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-xs bg-em-700" />
              {isBn ? "Wɔatua" : "Paid"}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-xs bg-em-200" />
              {isBn ? "Ɛsɛ sɛ wotua" : "Due"}
            </span>
          </div>
        </div>

        {/* What is owed now, and what it is made of */}
        <div className={plain.section}>
          <span>{isBn ? "VAT a wobɛtua" : "VAT to pay"}</span>
          <span className="num text-ink">{formatTaka(currentNetVatPayable)}</span>
        </div>
        <div className="flex flex-col gap-3 -mt-2">
          <BarRow label={<span className="text-ink/55">{isBn ? "VAT a wɔagye" : "Output VAT"}</span>} value={formatTaka(totalSalesVatCollected)} share={100} />
          <BarRow
            label={<span className="text-ink/55">{isBn ? "Input VAT a ɛsan ba" : "Input VAT credit"}</span>}
            value={`−${formatTaka(totalInputVatRebate)}`}
            share={totalSalesVatCollected > 0 ? (totalInputVatRebate / totalSalesVatCollected) * 100 : 0}
            light
          />
        </div>

        {dueReturns.length > 0 && (
          <div className={plain.list}>
            {dueReturns.map(rec => (
              <div key={rec.id} className={plain.row}>
                <span className="min-w-0">
                  <span className="block truncate">{monthName(rec)}</span>
                  <span className={`block ${plain.sub}`}>
                    {isBn ? "Ɛsɛ sɛ wotua" : "Due"} <span className="num">{formatTaka(rec.netPayable)}</span>
                  </span>
                </span>
                <button
                  onClick={() => openReturn(rec)}
                  className="h-9 px-3.5 rounded-xl bg-em-700 hover:bg-em-800 text-white text-[13px] font-medium cursor-pointer flex-shrink-0"
                >
                  {isBn ? "Tua" : "Pay now"}
                </button>
              </div>
            ))}
          </div>
        )}

        {taxSheet}
      </PlainPage>
    );
  }

  return (
    <PlainPage wide>
      {/* Print, download and the report menu: in the phone app bar, or a title row on desktop */}
      {barEl && createPortal(actions("w-10 h-10 rounded-full", 19, true), barEl)}
      <div className="hidden lg:flex items-center justify-between gap-3">
        <h2 className="font-display font-bold text-lg text-ink">{isBn ? "Amanneɛbɔ" : "Reports"}</h2>
        {actions("w-9 h-9 rounded-lg border border-nv-200 bg-white", 17, true)}
      </div>

      {/* Summary */}
      <div className={card}>
        <div className="grid grid-cols-2 divide-x divide-nv-100">
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Tɔn nyinaa" : "Sales"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(totalRevenue)}</div>
            <div className="text-xs text-ink/55 mt-1.5 truncate">
              VAT <span className="num">{formatTaka(currentNetVatPayable)}</span>
            </div>
          </div>
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Mfasoɔ pɔtee" : "Net profit"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(Math.round(netProfit))}</div>
            <div className="text-xs text-ink/55 mt-1.5 truncate">
              {isBn ? "Mfasoɔ" : "Margin"} <span className="num">{tNum(netMargin)}%</span>
            </div>
          </div>
        </div>
      </div>

      {/* ---------------- Financial statements: Profit & loss, balance sheet, cash flow ---------------- */}
      {activeTab === "pl" && <FinancialStatements lang={lang} exportRef={statementExport} />}

      {/* ---------------- Compare (Feature 7) ---------------- */}
      {activeTab === "comparison" && (
        <div className={`${card} px-4 sm:px-6 py-4 sm:py-5 flex flex-col gap-5 max-w-2xl`}>
          <PerformancePanel lang={lang} />
        </div>
      )}

      {/* ---------------- Sales ---------------- */}
      {activeTab === "sales" && (
        <div className={`${card} overflow-hidden`}>
          {listHeader(isBn ? "Tɔn" : "Sales", `${isBn ? "Tɔn" : "Sales"} ${tNum(sales.length)}`)}
          <div className="divide-y divide-nv-100">
            {(showAllSales ? sales : sales.slice(0, 40)).map(s => (
              <div key={s.id} className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">{s.customer}</div>
                  <div className="text-xs text-ink/50 truncate mt-0.5">
                    {s.invoiceNo} · {s.date} {s.time} · {paymentLabel(s.paymentMethod)}
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="num text-sm font-bold text-ink">{formatTaka(s.grandTotal)}</div>
                  {s.discount > 0 && <div className="num text-xs text-ink/45">−{formatTaka(s.discount)}</div>}
                </div>
              </div>
            ))}
          </div>
          {!showAllSales && sales.length > 40 && (
            <button onClick={() => setShowAllSales(true)} className="w-full py-3 border-t border-nv-100 text-sm font-semibold text-em-700 hover:bg-nv-50 cursor-pointer">
              {isBn ? "Hwɛ nyinaa" : `Show all ${sales.length}`}
            </button>
          )}
        </div>
      )}

      {/* ---------------- Expenses ---------------- */}
      {activeTab === "expenses" && (
        <div className={`${card} overflow-hidden`}>
          {listHeader(isBn ? "Ka" : "Expenses", formatTaka(expenses.reduce((s, e) => s + e.amount, 0)))}
          <div className="divide-y divide-nv-100">
            {sortedExpenses.map(e => (
              <div key={e.id} className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">
                    {e.category}
                    {isNonOperationalExpense(e) && <span className="ml-1.5 text-[11px] font-medium text-ink/45">· {isBn ? "wo ho" : "personal"}</span>}
                  </div>
                  <div className="text-xs text-ink/50 truncate mt-0.5">{[e.date, e.paidFrom, e.note].filter(Boolean).join(" · ")}</div>
                </div>
                <div className="num text-sm font-bold text-ink flex-shrink-0">{formatTaka(e.amount)}</div>
              </div>
            ))}
            {expenses.length === 0 && <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Ka biara nni hɔ" : "No expenses yet"}</div>}
          </div>
        </div>
      )}

      {/* ---------------- Dues ---------------- */}
      {activeTab === "dues" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-start">
          {[
            {
              title: isBn ? "Atɔfoɔ de wo ka" : "Customers owe you",
              total: owedToYou.reduce((s, c) => s + c.due, 0),
              rows: owedToYou.map(c => ({ id: `c-${c.id}`, name: c.name, sub: c.phone, amount: c.due })),
              tone: "text-ink",
            },
            {
              title: isBn ? "Wode agorɔfoɔ ka" : "You owe suppliers",
              total: youOwe.reduce((s, x) => s + x.due, 0),
              rows: youOwe.map(x => ({ id: `s-${x.id}`, name: shortName(x.name), sub: x.contact, amount: x.due })),
              tone: "text-ink",
            },
          ].map(group => (
            <div key={group.title} className={`${card} overflow-hidden`}>
              <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-nv-100">
                <div className="text-xs text-ink/55">{group.title}</div>
                <div className={`num text-xl font-bold mt-0.5 ${group.tone}`}>{formatTaka(group.total)}</div>
              </div>
              <div className="divide-y divide-nv-100">
                {group.rows.map(r => (
                  <div key={r.id} className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{r.name}</div>
                      <div className="text-xs text-ink/50 truncate mt-0.5">{r.sub}</div>
                    </div>
                    <div className="num text-sm font-bold text-ink flex-shrink-0">{formatTaka(r.amount)}</div>
                  </div>
                ))}
                {group.rows.length === 0 && <div className="p-8 text-center text-sm text-ink/50">{isBn ? "Biribiara nni hɔ" : "Nothing owed"}</div>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ---------------- Discounts (Features 3 & 4) ---------------- */}
      {activeTab === "discounts" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-4 border-b border-nv-200">
              {(["today", "week", "month", "all"] as const).map(p => (
                <button
                  key={p}
                  onClick={() => setDiscountPeriod(p)}
                  className={`pb-2 -mb-px text-xs whitespace-nowrap border-b-2 cursor-pointer ${
                    discountPeriod === p ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"
                  }`}
                >
                  {p === "today" ? (isBn ? "Ɛnnɛ" : "Today") : p === "week" ? (isBn ? "Nna 7" : "7 days") : p === "month" ? (isBn ? "Bosome" : "Month") : isBn ? "Nyinaa" : "All"}
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                setCashThresholdInput(String(settings.cashDiscountMonthlyThreshold || 1000));
                setNonCashThresholdInput(String(settings.nonCashDiscountMonthlyThreshold || 500));
                setShowDiscountThresholdModal(true);
              }}
              className="text-xs font-semibold text-em-700 hover:text-em-800 cursor-pointer whitespace-nowrap"
            >
              {isBn ? "Sesa botae" : "Edit limits"}
            </button>
          </div>

          {/* Totals + monthly limits in one card */}
          <div className={card}>
            <div className="grid grid-cols-2 divide-x divide-nv-100">
              {[
                {
                  label: isBn ? "Sika teɛ" : "Cash discounts",
                  value: cashDiscountSummary.totalDiscountValue,
                  sub: `${formatTaka(checkoutTotal)} ${isBn ? "bill so" : "off bills"} · ${formatTaka(haggleTotal)} ${isBn ? "boɔ so" : "haggled"}`,
                  month: monthCash.totalDiscountValue,
                  limit: monthCash.threshold,
                  pct: monthCash.thresholdProgressPct,
                  reached: monthCash.isThresholdReached,
                },
                {
                  label: isBn ? "Nneɛma kwa" : "Free extras",
                  value: nonCashDiscountSummary.totalValue,
                  sub: `${isBn ? "Nneɛma" : "Units"} ${tNum(nonCashDiscountSummary.totalFreeUnits)} · ${isBn ? "Ka" : "Cost"} ${formatTaka(Math.round(freeCostValue))}`,
                  month: monthFree.totalValue,
                  limit: monthFree.threshold,
                  pct: monthFree.thresholdProgressPct,
                  reached: monthFree.isThresholdReached,
                },
              ].map(c => (
                <div key={c.label} className="p-4 sm:p-5 min-w-0">
                  <div className="text-xs text-ink/55">{c.label}</div>
                  <div className="num text-xl font-bold text-ink mt-0.5 truncate">{formatTaka(Math.round(c.value))}</div>
                  <div className="text-[11px] text-ink/45 mt-0.5 truncate">{c.sub}</div>
                  <div className="h-1 rounded-full bg-nv-100 overflow-hidden mt-3">
                    <div
                      className={`h-full rounded-full ${c.reached ? "bg-ink" : c.pct >= 80 ? "bg-em-300" : "bg-em-700"}`}
                      style={{ width: `${Math.min(100, c.pct)}%` }}
                    />
                  </div>
                  <div className={`num text-[11px] mt-1 ${c.reached ? "text-ink font-semibold" : c.pct >= 80 ? "text-ink font-semibold" : "text-ink/45"}`}>
                    {formatTaka(Math.round(c.month))} / {formatTaka(c.limit)} {isBn ? "bosome yi" : "this month"}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Last 7 days */}
          <div className={`${card} p-4 sm:p-5`}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-bold text-ink text-sm">{isBn ? "Nna 7 a atwam" : "Last 7 days"}</h3>
              <div className="flex items-center gap-3 text-[11px] text-ink/50">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-em-700" /> {isBn ? "Sika" : "Cash"}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-em-300" /> {isBn ? "Kwa" : "Free"}
                </span>
              </div>
            </div>
            <div className="space-y-2.5">
              {discountDays.map(d => (
                <div key={d.dayStart} className="grid grid-cols-[3rem_1fr_4.5rem] items-center gap-3">
                  <span className="text-xs text-ink/55 truncate">{d.label}</span>
                  <div className="h-2 rounded-full bg-nv-100 overflow-hidden flex">
                    <div className="h-full bg-em-700" style={{ width: `${(d.cash / maxDay) * 100}%` }} />
                    <div className="h-full bg-em-300" style={{ width: `${(d.nonCash / maxDay) * 100}%` }} />
                  </div>
                  <span className="num text-xs font-semibold text-ink text-right">{formatTaka(Math.round(d.cash + d.nonCash))}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Ledger */}
          <div className={`${card} overflow-hidden`}>
            {listHeader(isBn ? "Teɛ nhoma" : "Discount ledger", `${tNum(ledger.length)}`)}
            <div className="divide-y divide-nv-100 max-h-[28rem] overflow-y-auto">
              {ledger.map(r => (
                <div key={r.key} className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-ink truncate">
                      {r.customer}
                      <span className="ml-1.5 text-[11px] font-medium text-ink/45">· {r.free ? (isBn ? "kwa" : "free extra") : isBn ? "sika teɛ" : "cash"}</span>
                    </div>
                    <div className="text-xs text-ink/50 truncate mt-0.5">
                      {r.invoiceNo} · {r.date} · {r.detail}
                    </div>
                  </div>
                  <div className="num text-sm font-bold text-ink flex-shrink-0">{formatTaka(r.value)}</div>
                </div>
              ))}
              {ledger.length === 0 && <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Teɛ biara nni bere yi mu" : "No discounts in this period."}</div>}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- Tax ---------------- */}
      {/* ---------------- Discount limits ---------------- */}
      <BottomSheet
        open={showDiscountThresholdModal}
        onClose={() => setShowDiscountThresholdModal(false)}
        title={isBn ? "Teɛ bosome botae" : "Monthly discount limits"}
        footer={
          <button
            onClick={() => {
              const cashVal = Number(cashThresholdInput);
              const nonCashVal = Number(nonCashThresholdInput);
              updateSettings({
                cashDiscountMonthlyThreshold: cashVal > 0 ? cashVal : 1000,
                nonCashDiscountMonthlyThreshold: nonCashVal > 0 ? nonCashVal : 500,
              });
              setShowDiscountThresholdModal(false);
              toast({ type: "success", title: isBn ? "Wɔakora botae no" : "Limits saved" });
            }}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Check size={18} /> {isBn ? "Kora" : "Save limits"}
          </button>
        }
      >
        <div className="space-y-4">
          {[
            { label: isBn ? "Sika teɛ (bosome biara)" : "Cash discounts per month", value: cashThresholdInput, set: setCashThresholdInput },
            { label: isBn ? "Nneɛma kwa (bosome biara)" : "Free extras per month", value: nonCashThresholdInput, set: setNonCashThresholdInput },
          ].map(f => (
            <div key={f.label}>
              <label className="block text-xs font-semibold text-ink/70 mb-1.5">{f.label}</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink/45">₵</span>
                <input
                  type="number"
                  min="0"
                  value={f.value}
                  onChange={e => f.set(e.target.value)}
                  className="num w-full h-11 pl-7 pr-3 bg-nv-50 border border-nv-200 rounded-xl text-sm font-bold text-ink focus:bg-white focus:border-em-600 focus:outline-hidden"
                />
              </div>
            </div>
          ))}
        </div>
      </BottomSheet>
    </PlainPage>
  );
}

/** Where GRA takes VAT payments: its online portal, and its own code for mobile money. */
const GRA_WAYS = [
  { id: "portal", label: "GRA portal", icon: Landmark, saved: "GRA Ghana.gov Portal", open: () => window.open("https://etax.gra.gov.gh", "_blank", "noopener") },
  { id: "momo", label: "MTN MoMo", code: "*222#", icon: Smartphone, saved: "MTN MoMo GRA e-Payment", open: () => window.location.assign("tel:*222%23") },
];

/** One month's VAT: pay it outside the app first, then note it down here. */
function PayVatSheet({ month, isBn, onClose, onPaid }: { month: TaxMonthRecord; isBn: boolean; onClose: () => void; onPaid: (way?: string, reference?: string) => void }) {
  const { formatTaka } = useApp();
  const [way, setWay] = useState<string | null>(null);
  const [reference, setReference] = useState("");
  const [details, setDetails] = useState(false);

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      onBack={details ? () => setDetails(false) : undefined}
      title={`${isBn ? month.monthBn : month.month} VAT`}
      footer={
        details ? undefined : (
          <button onClick={() => onPaid(GRA_WAYS.find(w => w.id === way)?.saved, reference.trim() || undefined)} className={mainButton}>
            {isBn ? "Kyerɛw sɛ woatua" : "Mark as paid"}
          </button>
        )
      }
    >
      {details ? (
        <>
          <Row label={isBn ? "Tɔn" : "Sales"}>{formatTaka(month.turnover)}</Row>
          <Row label="Output VAT">{formatTaka(month.outputVat)}</Row>
          <Row label={isBn ? "Input VAT a ɛsan ba" : "Input VAT credit"}>−{formatTaka(month.inputRebate)}</Row>
          <Row label={isBn ? "Ɛsɛ sɛ wotua" : "To pay"} sum end>
            {formatTaka(month.netPayable)}
          </Row>
        </>
      ) : (
        <>
          <Hero
            end
            label={isBn ? "Ɛsɛ sɛ wotua" : "To pay"}
            right={
              <button type="button" onClick={() => setDetails(true)} className={greenLink}>
                {isBn ? "Hwɛ mu" : "Details"}
              </button>
            }
          >
            {formatTaka(month.netPayable)}
          </Hero>
          <Part>1 · {isBn ? "Tua" : "Pay"}</Part>
          {GRA_WAYS.map(w => (
            <Tap
              key={w.id}
              label={w.label}
              icon={w.icon}
              note={w.code}
              on={way === w.id}
              go={way !== w.id}
              onClick={() => {
                setWay(w.id);
                w.open();
              }}
            />
          ))}
          <Part>2 · {isBn ? "Kora" : "Save"}</Part>
          <Field label={isBn ? "Akatua nɔma" : "Reference"} value={reference} onChange={setReference} placeholder={isBn ? "Fa ka ho" : "Add"} end />
        </>
      )}
    </PlainSheet>
  );
}
