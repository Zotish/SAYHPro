import { useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import { Printer, Download, Check, ChevronRight } from "lucide-react";
import { useApp, paymentLabel } from "../context/AppContext";
import { toast } from "../components/Toast";
import PerformancePanel from "../components/PerformancePanel";
import { REPORTS_TAB_KEY } from "../components/LimitAlertPopup";
import BottomSheet from "../components/BottomSheet";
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

export default function Reports({ lang, showPL, showTax }: ReportsProps) {
  const { sales, expenses, customers, suppliers, settings, updateSettings, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  // Phone app bar slot (rendered by Layout) for the print / download buttons
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  useEffect(() => setBarEl(document.getElementById("mobile-bar-actions")), []);

  const [activeTab, setActiveTab] = useState<"pl" | "sales" | "expenses" | "dues" | "tax" | "discounts" | "comparison">(() => {
    // The limit popup can ask for a tab (e.g. Discounts)
    try {
      const asked = sessionStorage.getItem(REPORTS_TAB_KEY);
      if (asked) {
        sessionStorage.removeItem(REPORTS_TAB_KEY);
        if (asked === "discounts" || asked === "comparison") return asked;
      }
    } catch {
      /* ignore */
    }
    return showPL ? "pl" : showTax ? "tax" : "pl";
  }
  );

  // Feature 3 & 4: Discounts Tracking State
  const [discountPeriod, setDiscountPeriod] = useState<"today" | "week" | "month" | "all">("month");
  const [showDiscountThresholdModal, setShowDiscountThresholdModal] = useState(false);
  const [cashThresholdInput, setCashThresholdInput] = useState((settings.cashDiscountMonthlyThreshold || 1000).toString());
  const [nonCashThresholdInput, setNonCashThresholdInput] = useState((settings.nonCashDiscountMonthlyThreshold || 500).toString());

  // Tax records state
  const [taxRecords, setTaxRecords] = useState<TaxMonthRecord[]>(initialTaxRecords);
  const [selectedTaxMonth, setSelectedTaxMonth] = useState<TaxMonthRecord | null>(null);
  const [taxPayChannel, setTaxPayChannel] = useState("a-challan");
  const [taxChallanInput, setTaxChallanInput] = useState("");

  // Dynamic P&L calculations
  const totalRevenue = sales.reduce((sum, s) => sum + s.grandTotal, 0);
  // Cost of goods includes free extras — they left the shelf too
  const totalCOGS = sales.reduce((sum, s) => {
    return sum + s.items.reduce((cSum, item) => cSum + (item.buyPrice ?? item.price * 0.75) * (item.qty + (item.freeQty || 0)), 0);
  }, 0);
  const grossProfit = totalRevenue - totalCOGS;
  // Family & personal spending is the owner's drawings, not a business cost
  const operatingExpenseList = expenses.filter(e => !isNonOperationalExpense(e));
  const drawingsList = expenses.filter(e => isNonOperationalExpense(e));
  const totalExpenses = operatingExpenseList.reduce((sum, e) => sum + e.amount, 0);
  const totalDrawings = drawingsList.reduce((sum, e) => sum + e.amount, 0);
  const netProfit = grossProfit - totalExpenses;
  const retainedProfit = netProfit - totalDrawings;

  const grossMargin = totalRevenue > 0 ? ((grossProfit / totalRevenue) * 100).toFixed(1) : "0.0";
  const netMargin = totalRevenue > 0 ? ((netProfit / totalRevenue) * 100).toFixed(1) : "0.0";

  // Tax calculations
  const defaultTaxRate = settings.vatRegistered ? 20 : settings.taxRate || 5;
  const totalSalesVatCollected = Math.round(totalRevenue * (defaultTaxRate / 100));
  const totalInputVatRebate = Math.round(totalCOGS * 0.03); // 3% input credit
  const currentNetVatPayable = Math.max(0, totalSalesVatCollected - totalInputVatRebate);
  const totalTaxPaidThisYear = taxRecords.filter(t => t.status === "paid").reduce((sum, t) => sum + t.netPayable, 0);

  // Expense categories breakdown (operating only)
  const expenseByCategory = operatingExpenseList.reduce((acc, exp) => {
    acc[exp.category] = (acc[exp.category] || 0) + exp.amount;
    return acc;
  }, {} as Record<string, number>);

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
    const r2 = (n: number) => Math.round(n * 100) / 100;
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
    } else {
      downloadCsv("profit-and-loss", [
        ["Line", "Amount"],
        ["Sales revenue", r2(totalRevenue)],
        ["Cost of goods sold (incl. free extras)", -r2(totalCOGS)],
        ["Gross profit", r2(grossProfit)],
        ...Object.entries(expenseByCategory).map(([k, v]) => [k, -r2(v)] as Array<string | number>),
        ["Total operating expenses", -r2(totalExpenses)],
        ["Net profit", r2(netProfit)],
        ["Owner drawings (family & personal)", -r2(totalDrawings)],
        ["Profit kept in the business", r2(retainedProfit)],
      ]);
    }
    toast({ type: "success", title: isBn ? "Wɔde CSV akɔ" : "CSV downloaded" });
  };

  const handlePrint = () => {
    window.print();
  };

  const handleTaxPaymentSubmit = () => {
    if (!selectedTaxMonth) return;

    const generatedChallan = taxChallanInput || `GRA-${Date.now().toString().slice(-7)}`;

    setTaxRecords(prev =>
      prev.map(t =>
        t.id === selectedTaxMonth.id
          ? {
              ...t,
              status: "paid",
              challanNo: generatedChallan,
              paidDate: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
              paymentMethod: taxPayChannel === "a-challan" ? "GRA Ghana.gov Portal" : "MTN MoMo GRA e-Payment",
            }
          : t
      )
    );

    setSelectedTaxMonth(null);
    setTaxChallanInput("");
    toast({
      type: "success",
      title: isBn ? "Takisi Tua No Akɔ Pɛpɛɛpɛ!" : "Tax Payment Recorded!",
      message: isBn
        ? `Challan Nɔma ${generatedChallan} akɔ GRA nhyehyɛeɛ mu pɛpɛɛpɛ.`
        : `Reference ${generatedChallan} linked to your GRA VAT return.`,
    });
  };

  const [showAllSales, setShowAllSales] = useState(false);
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
    { id: "pl" as const, label: "P&L", labelBn: "Mfasoɔ" },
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

  const actions = (shape: string, size: number) => (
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
    </div>
  );

  return (
    <div className="p-3 sm:p-6 space-y-4 sm:space-y-5 pb-6 lg:pb-8">
      {/* Print / download: in the phone app bar, or a title row on desktop */}
      {barEl && createPortal(actions("w-10 h-10 rounded-full", 19), barEl)}
      <div className="hidden lg:flex items-center justify-between gap-3">
        <h2 className="font-display font-bold text-lg text-ink">{taxOnly ? (isBn ? "GRA Tax & VAT" : "Tax & VAT") : isBn ? "Amanneɛbɔ" : "Reports"}</h2>
        {actions("w-9 h-9 rounded-lg border border-nv-200 bg-white", 17)}
      </div>

      {/* Summary (Reports only) */}
      {!taxOnly && (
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

      )}

      {/* Tabs — same width as the cards; all tabs fit in one row */}
      {!taxOnly && (
      <div className="p-0.5 bg-nv-100 border border-nv-200 rounded-lg">
        <div className="flex items-center sm:grid sm:grid-cols-6">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`flex-auto px-1.5 sm:px-3.5 py-1.5 rounded-md text-[11px] sm:text-xs text-center whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === t.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink font-medium"
              }`}
            >
              {isBn ? t.labelBn : t.label}
            </button>
          ))}
        </div>
      </div>
      )}

      {/* ---------------- Profit & loss ---------------- */}
      {activeTab === "pl" && (
        <div className={`${card} px-4 sm:px-6 py-4 sm:py-5 max-w-2xl`}>
          <div className="flex items-baseline justify-between pb-2">
            <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Mfasoɔ & Nkogu" : "Profit & loss"}</h3>
            <span className="text-xs text-ink/45">{isBn ? "Bere nyinaa" : "All time"}</span>
          </div>
          <div className="divide-y divide-nv-100">
            <div>
              {line(isBn ? "Tɔn" : "Sales", formatTaka(totalRevenue))}
              {line(isBn ? "Nneɛma ka (COGS)" : "Cost of goods (incl. free extras)", `−${formatTaka(Math.round(totalCOGS))}`, { muted: true })}
              {line(isBn ? "Mfasoɔ nyinaa" : "Gross profit", `${formatTaka(Math.round(grossProfit))} · ${tNum(grossMargin)}%`, { strong: true })}
            </div>
            <div className="pt-1">
              {Object.entries(expenseByCategory)
                .sort((a, b) => b[1] - a[1])
                .map(([cat, amt]) => (
                  <div key={cat}>{line(cat, `−${formatTaka(amt)}`, { muted: true })}</div>
                ))}
              {Object.keys(expenseByCategory).length === 0 && <p className="text-sm text-ink/50 py-2">{isBn ? "Ka biara nni hɔ" : "No shop expenses yet"}</p>}
              {line(isBn ? "Dukan ka nyinaa" : "Shop expenses", `−${formatTaka(totalExpenses)}`, { strong: true })}
            </div>
            <div className="py-2">
              <div className="flex items-baseline justify-between gap-3 py-1.5">
                <span className="text-base font-bold text-ink">
                  {isBn ? "Mfasoɔ pɔtee" : "Net profit"} <span className="text-xs font-medium text-ink/45">{tNum(netMargin)}%</span>
                </span>
                <span className={`num text-lg font-bold ${netProfit < 0 ? "text-ink" : "text-em-800"}`}>{formatTaka(Math.round(netProfit))}</span>
              </div>
            </div>
            <div className="pt-1">
              {line(isBn ? "Wura sika a oyii (abusua)" : "Owner drawings (family & personal)", `−${formatTaka(totalDrawings)}`, { muted: true })}
              {line(isBn ? "Mfasoɔ a aka dukan mu" : "Profit kept in the business", formatTaka(Math.round(retainedProfit)), {
                strong: true,
                tone: retainedProfit < 0 ? "text-ink" : "text-ink",
              })}
            </div>
          </div>
          <p className="text-xs text-ink/45 mt-3 leading-relaxed">
            {isBn
              ? "Abusua ka nyɛ dukan ka — ɛyɛ sika a wura no yi fi dukan mu."
              : "Family & personal spending isn't a business cost, so it doesn't lower net profit — it's money the owner takes out."}
          </p>
        </div>
      )}

      {/* ---------------- Compare (Feature 7) ---------------- */}
      {activeTab === "comparison" && <PerformancePanel lang={lang} />}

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
            <div className="inline-flex items-center p-0.5 bg-nv-100 border border-nv-200 rounded-lg">
              {(["today", "week", "month", "all"] as const).map(p => (
                <button
                  key={p}
                  onClick={() => setDiscountPeriod(p)}
                  className={`px-2.5 sm:px-3 py-1 rounded-md text-xs whitespace-nowrap cursor-pointer ${
                    discountPeriod === p ? "bg-white text-ink font-semibold shadow-xs" : "text-ink font-medium"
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
      {activeTab === "tax" && (
        <div className="space-y-4">
          <div className={`${card} overflow-hidden`}>
            <div className="grid grid-cols-2 divide-x divide-nv-100">
              <div className="p-4 sm:p-5 min-w-0">
                <div className="text-[13px] font-medium text-ink/60">{isBn ? "VAT a wobɛtua" : "VAT to pay"}</div>
                <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(currentNetVatPayable)}</div>
              </div>
              <div className="p-4 sm:p-5 min-w-0">
                <div className="text-[13px] font-medium text-ink/60">{isBn ? "Woatua afe yi" : "Paid this year"}</div>
                <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(totalTaxPaidThisYear)}</div>
              </div>
            </div>
            <div className="px-4 sm:px-5 py-1 border-t border-nv-100 divide-y divide-nv-100">
              {line(isBn ? "Tɔn a takisi wɔ so" : "Taxable sales", formatTaka(totalRevenue), { muted: true })}
              {line(isBn ? "VAT a wɔagye" : "Output VAT", formatTaka(totalSalesVatCollected), { muted: true })}
              {line(isBn ? "Input VAT a ɛsan ba" : "Input VAT credit", `−${formatTaka(totalInputVatRebate)}`, { muted: true })}
            </div>
          </div>

          <div className={`${card} overflow-hidden`}>
            {listHeader(isBn ? "GRA VAT bosome biara" : "Monthly returns")}
            <div className="divide-y divide-nv-100">
              {taxRecords.map(rec => (
                <button
                  key={rec.id}
                  onClick={() => {
                    setTaxChallanInput("");
                    setTaxPayChannel("a-challan");
                    setSelectedTaxMonth(rec);
                  }}
                  className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-nv-50 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-ink">{isBn ? `${rec.monthBn} ${rec.year}` : `${rec.month} ${rec.year}`}</div>
                    <div className="text-xs text-ink/50 truncate mt-0.5">
                      {rec.status === "paid" ? `${isBn ? "Wɔatua" : "Paid"} ${rec.paidDate || ""}` : isBn ? "Ɛsɛ sɛ wotua" : "Due"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <div className="text-right">
                      <div className="num text-sm font-bold text-ink">{formatTaka(rec.netPayable)}</div>
                      <div className={`text-xs mt-0.5 ${rec.status === "paid" ? "text-em-700" : "text-ink font-semibold"}`}>
                        {rec.status === "paid" ? (isBn ? "Wɔatua" : "Paid") : isBn ? "Tua" : "Pay now"}
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-ink/25" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- Discount limits ---------------- */}
      <BottomSheet
        open={showDiscountThresholdModal}
        onClose={() => setShowDiscountThresholdModal(false)}
        title={isBn ? "Teɛ bosome botae" : "Monthly discount limits"}
        subtitle={isBn ? "Yɛbɛbɔ wo kɔkɔ wɔ 80% ne 100%" : "You get a reminder at 80% and when a limit is reached"}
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

      {/* ---------------- One VAT return ---------------- */}
      <BottomSheet
        open={!!selectedTaxMonth}
        onClose={() => setSelectedTaxMonth(null)}
        title={selectedTaxMonth ? (isBn ? `${selectedTaxMonth.monthBn} ${selectedTaxMonth.year}` : `${selectedTaxMonth.month} ${selectedTaxMonth.year}`) : ""}
        subtitle={isBn ? "GRA VAT return" : "GRA VAT return"}
        footer={
          selectedTaxMonth?.status === "due" ? (
            <button
              onClick={handleTaxPaymentSubmit}
              className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Check size={18} /> {isBn ? "Kyerɛw sɛ woatua" : "Record payment"} · <span className="num">{formatTaka(selectedTaxMonth.netPayable)}</span>
            </button>
          ) : (
            <button onClick={() => setSelectedTaxMonth(null)} className="w-full h-11 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer">
              {isBn ? "To mu" : "Close"}
            </button>
          )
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

            {selectedTaxMonth.status === "paid" ? (
              <div className="rounded-xl bg-nv-50 border border-nv-200 px-3.5 py-3 space-y-1 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-ink/55">{isBn ? "Wɔatua" : "Paid on"}</span>
                  <span className="text-ink font-medium">{selectedTaxMonth.paidDate}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-ink/55">{isBn ? "Kwan" : "Via"}</span>
                  <span className="text-ink font-medium text-right">{selectedTaxMonth.paymentMethod}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-ink/55">{isBn ? "Nɔma" : "Reference"}</span>
                  <span className="num text-ink font-medium">{selectedTaxMonth.challanNo}</span>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-ink/70 mb-1.5">{isBn ? "Wotuaa wɔ he" : "Paid through"}</label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-nv-100 rounded-xl">
                    {[
                      { id: "a-challan", label: "GRA portal" },
                      { id: "bkash", label: "MTN MoMo" },
                    ].map(ch => (
                      <button
                        key={ch.id}
                        onClick={() => setTaxPayChannel(ch.id)}
                        className={`h-9 rounded-lg text-xs cursor-pointer ${taxPayChannel === ch.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink/70 font-medium"}`}
                      >
                        {ch.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink/70 mb-1.5">
                    {isBn ? "Akatua nɔma" : "Payment reference"} <span className="font-normal text-ink/40">({isBn ? "sɛ ɛwɔ hɔ" : "optional"})</span>
                  </label>
                  <input
                    value={taxChallanInput}
                    onChange={e => setTaxChallanInput(e.target.value)}
                    placeholder="e.g. GRA-CHL-9982710"
                    className="w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden"
                  />
                </div>
                <p className="text-xs text-ink/45">
                  {isBn
                    ? "Tua wɔ GRA anaa MoMo so kan, na afei kyerɛw ha."
                    : "Pay on the GRA portal or MoMo first, then record it here so your books match."}
                </p>
              </>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
