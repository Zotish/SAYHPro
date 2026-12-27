import { useState, useMemo, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Printer, Download, Check, MoreVertical, Landmark, Smartphone } from "lucide-react";
import { useApp, isReturn, paymentLabel } from "../context/AppContext";
import { useKept, useStop } from "../context/Trail";
import { toast } from "../components/Toast";
import PerformancePanel from "../components/PerformancePanel";
import StaffSales from "../components/StaffSales";
import FinancialStatements, { type StatementExport } from "../components/FinancialStatements";
import { useBooks } from "../context/useBooks";
import { usePaidNow } from "../context/usePaidNow";
import { buildProfitAndLoss } from "../utils/financialStatements";
import { REPORTS_TAB_KEY } from "../components/LimitAlertPopup";
import DayRows from "../components/DayRows";
import DropMenu, { menuLine } from "../components/DropMenu";
import usePageSearch from "../components/PageSearch";
import PlainPage, { BarRow, HBar, Legend, ListRow, Split, plain } from "../components/PlainPage";
import PlainSheet, { Field, Hero, Part, Row, Tap, greenLink, mainButton } from "../components/SheetKit";
import SpanTabs, { spanName, spanRange, startWith, type SpanChoice } from "../components/SpanTabs";
import { shortName } from "../utils/avatar";
import { expenseName } from "../utils/expenseNames";
import { returnMarks, returnWord } from "../utils/returns";
import { demoVatMonths, vatMonths, type TaxMonthRecord } from "../utils/vatMonths";
import {
  summarizeCashDiscounts,
  summarizeNonCashDiscounts,
  collectCashDiscounts,
  collectNonCashDiscounts,
  dailyDiscountSeries,
  inRange,
  isNonOperationalExpense,
  monthRange,
  recordTime,
  saleVat,
  DateRange,
} from "../utils/erpCalculations";

interface ReportsProps {
  lang: "en" | "bn";
  showPL?: boolean;
  showTax?: boolean;
  setScreen: (s: string) => void;
  onBack?: () => void;
}

/** The days an open report shows, and how they read behind a figure. */
export interface ReportSpan {
  range: DateRange | null;
  name: string;
}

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
  return (
    <DropMenu label={label} shape={shape} icon={<MoreVertical size={size} />}>
      {close =>
        items.map(it => {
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
              className={`${menuLine} justify-between`}
            >
              <span className={on ? "font-medium" : ""}>{it.label}</span>
              {on ? <Check size={16} className="text-em-700 flex-shrink-0" /> : null}
            </button>
          );
        })
      }
    </DropMenu>
  );
}

export default function Reports({ lang, showPL, showTax, setScreen }: ReportsProps) {
  const { sales, expenses, customers, suppliers, settings, ownShop, updateSettings, ledger, vatPayments, payVatReturn, askIfShort, setCurrentInvoice, tNum, formatTaka } = useApp();
  const paidNow = usePaidNow();
  const isBn = lang === "bn";
  // Phone app bar slot (rendered by Layout) for the print / download buttons
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  useEffect(() => setBarEl(document.getElementById("mobile-bar-actions")), []);

  const [activeTab] = useKept<"pl" | "sales" | "staff" | "expenses" | "dues" | "tax" | "discounts" | "comparison">("reports.view", () => {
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

  // The days each list shows, by its tab
  const [spans, setSpans] = useKept<Record<string, SpanChoice>>("reports.spans", {});
  const choice = spans[activeTab] ?? startWith(activeTab === "staff" ? "week" : "month");
  const setChoice = (to: SpanChoice) => setSpans(all => ({ ...all, [activeTab]: to }));
  const listRange = useMemo(() => spanRange(choice), [choice.span, choice.days.from, choice.days.to]);
  const [query, setQuery] = useKept("reports.search", "");
  const { searchIcon, searchBelow, searchField } = usePageSearch({
    isBn,
    value: query,
    onChange: text => {
      // What is looked for may be from any day
      if (text && !query) setChoice({ ...choice, span: "all" });
      setQuery(text);
    },
    placeholder: isBn ? "Hwehwɛ" : "Search",
  });
  const q = query.trim().toLowerCase();
  const found = (...words: Array<string | undefined>) => !q || words.some(w => w?.toLowerCase().includes(q));

  // Feature 3 & 4: Discounts Tracking State
  const [showDiscountThresholdModal, setShowDiscountThresholdModal] = useState(false);
  const [cashThresholdInput, setCashThresholdInput] = useState((settings.cashDiscountMonthlyThreshold || 1000).toString());
  const [nonCashThresholdInput, setNonCashThresholdInput] = useState((settings.nonCashDiscountMonthlyThreshold || 500).toString());

  // VAT returns, with how and when the paid ones were paid
  const vatOn = !!settings.vatRegistered;
  const taxRecords = useMemo<TaxMonthRecord[]>(
    () => (ownShop ? vatMonths(sales, ledger) : demoVatMonths(sales, ledger, vatOn)).map(t => (t.status === "paid" ? { ...t, ...vatPayments[t.id] } : t)),
    [ownShop, sales, ledger, vatOn, vatPayments]
  );
  const [selectedTaxMonth, setSelectedTaxMonth] = useState<TaxMonthRecord | null>(null);

  const marks = useMemo(() => returnMarks(sales), [sales]);

  const books = useBooks();
  // The statements tab hands over its CSV builder for the Download button
  const statementExport = useRef<StatementExport | null>(null);

  // The two figures on top cover the same days as the report under them, and say which
  const [statementSpan, setStatementSpan] = useState<ReportSpan>({ range: null, name: spanName(startWith("all"), isBn) });
  const span: ReportSpan = activeTab === "pl" || activeTab === "comparison" ? statementSpan : { range: listRange, name: spanName(choice, isBn) };
  const top = useMemo(() => {
    const its = sales.filter(s => inRange(recordTime(s), span.range));
    const revenue = its.reduce((sum, s) => sum + s.grandTotal, 0);
    const profit = buildProfitAndLoss(books, span.range).netProfit;
    return { revenue, vat: its.reduce((sum, s) => sum + saleVat(s), 0), profit, margin: revenue > 0 ? ((profit / revenue) * 100).toFixed(1) : "0.0" };
  }, [sales, books, span.range?.start, span.range?.end]);

  // VAT: what the months that are not paid yet add up to
  const openMonths = taxRecords.filter(t => t.status === "due");
  const vatInSales = openMonths.reduce((sum, t) => sum + Math.max(0, t.outputVat), 0);
  const vatCredit = openMonths.reduce((sum, t) => sum + t.inputRebate, 0);
  const vatLeft = Math.round(openMonths.reduce((sum, t) => sum + t.left, 0) * 100) / 100;
  const vatPaidThisYear = taxRecords.filter(t => t.status === "paid" && t.year === new Date().getFullYear()).reduce((sum, t) => sum + t.netPayable, 0);

  // Features 3 & 4: discount ledgers for the selected view
  const cashDiscountsList = useMemo(() => collectCashDiscounts(sales, listRange), [sales, listRange]);
  const nonCashDiscountsList = useMemo(() => collectNonCashDiscounts(sales, listRange), [sales, listRange]);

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
  /** The look of the buttons beside the page's name on a computer. */
  const onHead = "w-10 h-10 rounded-xl border border-nv-200 bg-white";
  const handleExportReport = () => {
    if (activeTab === "sales" || activeTab === "staff") {
      downloadCsv("sales", [
        ["Invoice", "Date", "Time", "Customer", "Payment", "Subtotal", "Discount", "Total", "Paid", "Due", "Return of", "Sold by"],
        ...(activeTab === "staff" ? sales : listedSales).map(paidNow).map(x => [x.invoiceNo, x.date, x.time, x.customer, paymentLabel(x.paymentMethod), x.subtotal, x.discount, x.grandTotal, x.paid, x.due, x.returnOfNo || "", x.by || ""]),
      ]);
    } else if (activeTab === "expenses") {
      downloadCsv("expenses", [
        ["Date", "Category", "Type", "Amount", "Paid from", "Note"],
        ...listedExpenses.map(x => [x.date, x.category, isNonOperationalExpense(x) ? "Personal" : "Shop", x.amount, x.paidFrom, x.note]),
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

  /** The money leaves the account it was paid from. */
  const markTaxPaid = (rec: TaxMonthRecord, accountId: string, paymentMethod?: string, reference?: string) =>
    askIfShort(accountId, rec.left, () => {
      payVatReturn({ id: rec.id, name: rec.month, amount: rec.left }, accountId, {
        paidDate: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
        paymentMethod,
        challanNo: reference,
      });
      setSelectedTaxMonth(null);
    });

  const owedToYou = customers.filter(c => c.due > 0 && found(c.name, c.phone)).sort((a, b) => b.due - a.due);
  const youOwe = suppliers.filter(x => x.due > 0 && found(x.name, x.contact)).sort((a, b) => b.due - a.due);
  const byTime = (a: Parameters<typeof recordTime>[0], b: Parameters<typeof recordTime>[0]) => (recordTime(b) || 0) - (recordTime(a) || 0);
  const listedSales = sales.filter(s => inRange(recordTime(s), listRange) && found(s.customer, s.customerPhone, s.invoiceNo, s.by, ...s.items.map(i => i.name))).sort(byTime);
  const listedExpenses = expenses
    .filter(e => inRange(recordTime(e), listRange) && found(expenseName(e.category), expenseName(e.category, true), e.paidFrom, e.note))
    .sort(byTime);
  const discountLines = [
    ...nonCashDiscountsList.map((nc, idx) => ({
      id: `nc-${idx}`,
      time: nc.time,
      invoiceNo: nc.invoiceNo,
      date: nc.date,
      customer: nc.customer,
      free: true,
      detail: `${nc.productName} · ${isBn ? "Kwa" : "Free"} ${tNum(nc.freeQuantity)}`,
      value: nc.totalDiscountValue,
    })),
    ...cashDiscountsList.map((cd, idx) => ({
      id: `cd-${idx}`,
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
  ]
    .filter(r => found(r.customer, r.invoiceNo, r.detail))
    .sort((a, b) => b.time - a.time);

  const TABS = [
    { id: "pl" as const, label: "Statements", labelBn: "Nkontaa" },
    { id: "comparison" as const, label: "Compare", labelBn: "Toto ho" },
    { id: "sales" as const, label: "Sales", labelBn: "Tɔn" },
    // Only once sales carry the name of who made them
    ...(settings.staffLogin || sales.some(s => s.by) ? [{ id: "staff" as const, label: "Staff", labelBn: "Adwumayɛfoɔ" }] : []),
    { id: "expenses" as const, label: "Expenses", labelBn: "Ka" },
    { id: "dues" as const, label: "Dues", labelBn: "Aka" },
    { id: "discounts" as const, label: "Discounts", labelBn: "Teɛ" },
  ];
  // Tax & VAT is its own screen (More / sidebar), opened with showTax
  const taxOnly = !!showTax;

  // A report picked from the menu is a view of its own, at the top of the page: "back" returns to the one before it
  const { openView } = useStop();
  const openReport = (id: (typeof TABS)[number]["id"]) => {
    if (id === activeTab) document.querySelector("main")?.scrollTo({ top: 0 });
    else openView({ "reports.view": id });
  };

  // Lists that can be searched, and those with the two figures beside them on a wide computer
  const listed = ["sales", "expenses", "dues", "discounts"].includes(activeTab);
  const beside = ["sales", "staff", "expenses"].includes(activeTab);

  const actions = (shape: string, size: number, withMenu = false) => (
    <div className="flex items-center gap-1">
      {withMenu && shape.includes("full") && listed ? searchIcon : null}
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
  const taxSheet = selectedTaxMonth?.status === "due" && !selectedTaxMonth.running ? (
      <PayVatSheet
        isBn={isBn}
        month={selectedTaxMonth}
        onClose={() => setSelectedTaxMonth(null)}
        onPaid={(accountId, way, reference) => markTaxPaid(selectedTaxMonth, accountId, way, reference)}
      />
  ) : (
      <PlainSheet
        isBn={isBn}
        open={!!selectedTaxMonth}
        onClose={() => setSelectedTaxMonth(null)}
        title={selectedTaxMonth ? `${isBn ? selectedTaxMonth.monthBn : selectedTaxMonth.month} ${selectedTaxMonth.year}` : ""}
      >
        {selectedTaxMonth && (
          <>
            <Hero label={isBn ? "VAT a wobɛtua" : "VAT to pay"}>{formatTaka(selectedTaxMonth.status === "paid" ? 0 : selectedTaxMonth.left)}</Hero>
            <Row label={isBn ? "Tɔn" : "Sales"}>{formatTaka(selectedTaxMonth.turnover)}</Row>
            <Row label="Output VAT">{formatTaka(selectedTaxMonth.outputVat)}</Row>
            {selectedTaxMonth.inputRebate > 0 && <Row label={isBn ? "Input VAT a ɛsan ba" : "Input VAT credit"}>−{formatTaka(selectedTaxMonth.inputRebate)}</Row>}
            {selectedTaxMonth.status === "paid" && (
              <>
                <Row label={isBn ? "Wɔatua" : "Paid"}>{formatTaka(selectedTaxMonth.netPayable)}</Row>
                {selectedTaxMonth.paidDate ? <Row label={isBn ? "Da" : "Paid on"}>{selectedTaxMonth.paidDate}</Row> : null}
                {selectedTaxMonth.paymentMethod ? <Row label={isBn ? "Kwan" : "Via"}>{selectedTaxMonth.paymentMethod}</Row> : null}
                {selectedTaxMonth.challanNo ? <Row label={isBn ? "Nɔma" : "Reference"}>{selectedTaxMonth.challanNo}</Row> : null}
              </>
            )}
          </>
        )}
      </PlainSheet>
  );

  // Tax & VAT: the returns as a chart, what is owed, and the return that is due
  if (taxOnly) {
    const months = taxRecords.slice(0, 6).reverse(); // oldest on the left
    const tallest = Math.max(1, ...months.map(m => m.netPayable));
    const dueReturns = openMonths.filter(r => !r.running && r.left > 0.004);
    const monthName = (rec: TaxMonthRecord) => (isBn ? `${rec.monthBn} ${rec.year}` : `${rec.month} ${rec.year}`);
    return (
      <PlainPage bar={actions(onHead, 18)}>
        {barEl && createPortal(actions("w-10 h-10 rounded-full", 19), barEl)}

        <Split
          after
          side={
            <>
              {/* What is owed now, and what it is made of */}
              <div className={plain.section}>
                <span>{isBn ? "VAT a wobɛtua" : "VAT to pay"}</span>
                <span className="num text-ink">{formatTaka(vatLeft)}</span>
              </div>
              {vatOn || vatLeft > 0 ? (
                <div className="flex flex-col gap-3 -mt-2">
                  <BarRow label={<span className="text-ink/55">{isBn ? "VAT a wɔagye" : "Output VAT"}</span>} value={formatTaka(vatInSales)} share={vatInSales > 0 ? 100 : 0} />
                  {vatCredit > 0 && (
                    <BarRow
                      label={<span className="text-ink/55">{isBn ? "Input VAT a ɛsan ba" : "Input VAT credit"}</span>}
                      value={`−${formatTaka(vatCredit)}`}
                      share={vatInSales > 0 ? (vatCredit / vatInSales) * 100 : 0}
                      light
                    />
                  )}
                </div>
              ) : (
                <div className={plain.list}>
                  <div className={plain.row}>
                    <span className="text-ink/55">{isBn ? "VAT nni so" : "VAT is off"}</span>
                    <button onClick={() => updateSettings({ vatRegistered: true })} className={plain.link}>
                      {isBn ? "Sɔ" : "Turn on"}
                    </button>
                  </div>
                </div>
              )}

              {dueReturns.length > 0 && (
                <div className={plain.list}>
                  {dueReturns.map(rec => (
                    <div key={rec.id} className={plain.row}>
                      <span className="min-w-0">
                        <span className="block truncate">{monthName(rec)}</span>
                        <span className={`block ${plain.sub}`}>
                          {isBn ? "Ɛsɛ sɛ wotua" : "Due"} <span className="num">{formatTaka(rec.left)}</span>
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
            </>
          }
        >
          {/* VAT returns, month by month. Tap a month for its details. */}
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className={plain.label}>{isBn ? "Woatua afe yi" : "Paid this year"}</span>
              <span className={plain.mid}>{formatTaka(vatPaidThisYear)}</span>
            </div>
            <div className="flex gap-4 text-[11px] text-ink/55">
              {months.map(m => (
                <span key={m.id} className="num flex-1 text-center truncate">
                  {formatTaka(Math.round(m.netPayable))}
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
                  <span className={`block w-full lg:max-w-14 mx-auto rounded-t-[4px] ${m.status === "paid" ? "bg-em-700" : "bg-em-200"}`} style={{ height: `${Math.max(3, (m.netPayable / tallest) * 100)}%` }} />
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
        </Split>

        {taxSheet}
      </PlainPage>
    );
  }

  const summary = (
    <div className="grid grid-cols-2 gap-4">
      {[
        { label: isBn ? "Tɔn" : "Sales", value: top.revenue, sub: "VAT", small: formatTaka(Math.round(top.vat * 100) / 100) },
        { label: isBn ? "Mfasoɔ" : "Net profit", value: Math.round(top.profit), sub: isBn ? "Mfasoɔ" : "Margin", small: `${tNum(top.margin)}%` },
      ].map(f => (
        <div key={f.label} className="min-w-0">
          <div className={`num ${plain.label} truncate`}>
            {f.label} · {span.name}
          </div>
          <div className="num text-lg font-medium tracking-tight text-ink mt-0.5 truncate">{formatTaka(f.value)}</div>
          <div className="num text-[13px] text-ink/55 mt-0.5 truncate">
            {f.sub} {f.small}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <PlainPage
      bar={
        <>
          {listed ? searchField : null}
          {actions(onHead, 18, true)}
        </>
      }
    >
      {barEl && createPortal(actions("w-10 h-10 rounded-full", 19, true), barEl)}
      {listed ? searchBelow : null}
      {beside ? null : summary}

      {/* ---------------- Financial statements: Profit & loss, balance sheet, cash flow ---------------- */}
      {activeTab === "pl" && <FinancialStatements lang={lang} exportRef={statementExport} onSpan={setStatementSpan} />}

      {/* ---------------- Compare (Feature 7) ---------------- */}
      {activeTab === "comparison" && (
        <div className="flex flex-col gap-5">
          <PerformancePanel lang={lang} onSpan={setStatementSpan} />
        </div>
      )}

      {/* ---------------- Sales ---------------- */}
      {activeTab === "sales" && (
        <Split side={summary}>
          <SpanTabs isBn={isBn} value={choice} onChange={setChoice} all />
          <DayRows
            isBn={isBn}
            name="reports.sales"
            rows={listedSales}
            timeOf={recordTime}
            amountOf={s => s.grandTotal}
            empty={isBn ? "Biribiara nni hɔ" : "No sales here"}
            line={s => (
              <ListRow
                name={s.customer}
                sub={[s.invoiceNo, s.time, s.by || paymentLabel(s.paymentMethod)].filter(Boolean).join(" · ")}
                value={<span className={marks.get(s.id) === "all" ? "text-ink/55" : ""}>{formatTaka(s.grandTotal)}</span>}
                valueSub={isReturn(s) || marks.has(s.id) ? returnWord(marks.get(s.id), isBn) : s.discount > 0 ? `−${formatTaka(s.discount)}` : undefined}
                onClick={() => {
                  setCurrentInvoice(s);
                  setScreen("invoice");
                }}
              />
            )}
          />
        </Split>
      )}

      {/* ---------------- Who sold it ---------------- */}
      {activeTab === "staff" && (
        <Split side={summary}>
          <StaffSales isBn={isBn} setScreen={setScreen} choice={choice} onChoice={setChoice} />
        </Split>
      )}

      {/* ---------------- Expenses ---------------- */}
      {activeTab === "expenses" && (
        <Split side={summary}>
          <SpanTabs isBn={isBn} value={choice} onChange={setChoice} all />
          <div className="flex items-baseline justify-between gap-3">
            <span className={plain.label}>{isBn ? "Ka" : "Expenses"}</span>
            <span className={plain.mid}>{formatTaka(listedExpenses.reduce((sum, e) => sum + e.amount, 0))}</span>
          </div>
          <DayRows
            isBn={isBn}
            name="reports.expenses"
            rows={listedExpenses}
            timeOf={recordTime}
            amountOf={e => e.amount}
            empty={isBn ? "Ka biara nni hɔ" : "No expenses here"}
            line={e => (
              <ListRow
                name={
                  <>
                    {expenseName(e.category, isBn)}
                    {isNonOperationalExpense(e) && <span className="text-[13px] text-ink/55"> · {isBn ? "wo ho" : "personal"}</span>}
                  </>
                }
                sub={[e.unpaid ? (isBn ? "Wontua ɛ" : "Not paid") : e.paidFrom, e.note].filter(Boolean).join(" · ")}
                value={formatTaka(e.amount)}
              />
            )}
          />
        </Split>
      )}

      {/* ---------------- Dues ---------------- */}
      {activeTab === "dues" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-10 items-start">
          {[
            {
              title: isBn ? "Atɔfoɔ de wo ka" : "Customers owe you",
              total: owedToYou.reduce((s, c) => s + c.due, 0),
              rows: owedToYou.map(c => ({ id: `c-${c.id}`, name: c.name, sub: c.phone, amount: c.due })),
            },
            {
              title: isBn ? "Wode agorɔfoɔ ka" : "You owe suppliers",
              total: youOwe.reduce((s, x) => s + x.due, 0),
              rows: youOwe.map(x => ({ id: `s-${x.id}`, name: shortName(x.name), sub: x.contact, amount: x.due })),
            },
          ].map(group => (
            <div key={group.title} className="min-w-0">
              <div className="flex items-baseline justify-between gap-3 pb-2 border-b border-nv-200">
                <span className={plain.label}>{group.title}</span>
                <span className={plain.mid}>{formatTaka(group.total)}</span>
              </div>
              {group.rows.map(r => (
                <ListRow key={r.id} name={r.name} sub={r.sub} value={formatTaka(r.amount)} />
              ))}
              {group.rows.length === 0 && <p className="py-8 text-center text-sm text-ink/55">{isBn ? "Biribiara nni hɔ" : q ? "Nothing found" : "Nothing owed"}</p>}
            </div>
          ))}
        </div>
      )}

      {/* ---------------- Discounts (Features 3 & 4) ---------------- */}
      {activeTab === "discounts" && (
        <>
          <SpanTabs isBn={isBn} value={choice} onChange={setChoice} all />

          <Split
            side={
              <>
                {/* Totals and the limits of this month */}
                <div className="grid grid-cols-2 gap-5">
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
                    <div key={c.label} className="min-w-0">
                      <div className={plain.label}>{c.label}</div>
                      <div className={`${plain.mid} mt-0.5 truncate`}>{formatTaka(Math.round(c.value))}</div>
                      <div className="num text-xs text-ink/55 mt-0.5 mb-2.5">{c.sub}</div>
                      <HBar share={c.pct} tone={c.reached ? "bg-ink" : undefined} />
                      <div className={`num text-xs mt-1 ${c.pct >= 80 ? "text-ink" : "text-ink/55"}`}>
                        {formatTaka(Math.round(c.month))} / {formatTaka(c.limit)} {isBn ? "bosome yi" : "this month"}
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  onClick={() => {
                    setCashThresholdInput(String(settings.cashDiscountMonthlyThreshold || 1000));
                    setNonCashThresholdInput(String(settings.nonCashDiscountMonthlyThreshold || 500));
                    setShowDiscountThresholdModal(true);
                  }}
                  className={`${plain.link} self-start -my-1.5 py-1.5`}
                >
                  {isBn ? "Sesa botae" : "Edit limits"}
                </button>

                {/* Last 7 days */}
                <div className="flex flex-col gap-2.5">
                  <div className={plain.section}>
                    <span>{isBn ? "Nna 7 a atwam" : "Last 7 days"}</span>
                    <Legend
                      items={[
                        { label: isBn ? "Sika" : "Cash", tone: "bg-em-700" },
                        { label: isBn ? "Kwa" : "Free", tone: "bg-em-300" },
                      ]}
                    />
                  </div>
                  {discountDays.map(d => (
                    <div key={d.dayStart} className="grid grid-cols-[3rem_1fr_4.5rem] items-center gap-3 text-[13px]">
                      <span className="text-ink/55 truncate">{d.label}</span>
                      <div className="h-1.5 rounded-full bg-nv-100 overflow-hidden flex">
                        <div className="h-full bg-em-700" style={{ width: `${(d.cash / maxDay) * 100}%` }} />
                        <div className="h-full bg-em-300" style={{ width: `${(d.nonCash / maxDay) * 100}%` }} />
                      </div>
                      <span className="num font-medium text-ink text-right">{formatTaka(Math.round(d.cash + d.nonCash))}</span>
                    </div>
                  ))}
                </div>
              </>
            }
          >
            {/* Ledger */}
            <DayRows
              isBn={isBn}
              name="reports.discounts"
              rows={discountLines}
              timeOf={r => r.time}
              amountOf={r => r.value}
              empty={isBn ? "Teɛ biara nni bere yi mu" : "No discounts here"}
              line={r => (
                <ListRow
                  name={
                    <>
                      {r.customer}
                      <span className="text-[13px] text-ink/55"> · {r.free ? (isBn ? "kwa" : "free extra") : isBn ? "sika teɛ" : "cash"}</span>
                    </>
                  }
                  sub={`${r.invoiceNo} · ${r.detail}`}
                  value={formatTaka(r.value)}
                />
              )}
            />
          </Split>
        </>
      )}

      {/* ---------------- Discount limits ---------------- */}
      <PlainSheet
        isBn={isBn}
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
            }}
            className={mainButton}
          >
            {isBn ? "Kora" : "Save limits"}
          </button>
        }
      >
        <Field money label={isBn ? "Sika teɛ" : "Cash discounts"} value={cashThresholdInput} onChange={setCashThresholdInput} />
        <Field money label={isBn ? "Nneɛma kwa" : "Free extras"} value={nonCashThresholdInput} onChange={setNonCashThresholdInput} end />
      </PlainSheet>
    </PlainPage>
  );
}

/** Where GRA takes VAT payments: its online portal, and its own code for mobile money. */
const GRA_WAYS = [
  { id: "portal", label: "GRA portal", icon: Landmark, saved: "GRA Ghana.gov Portal", from: "bank", open: () => window.open("https://etax.gra.gov.gh", "_blank", "noopener") },
  { id: "momo", label: "MTN MoMo", code: "*222#", icon: Smartphone, saved: "MTN MoMo GRA e-Payment", from: "bkash", open: () => window.location.assign("tel:*222%23") },
];

/** One month's VAT: pay it outside the app first, then note it down here. */
function PayVatSheet({ month, isBn, onClose, onPaid }: { month: TaxMonthRecord; isBn: boolean; onClose: () => void; onPaid: (accountId: string, way?: string, reference?: string) => void }) {
  const { accounts, formatTaka } = useApp();
  const [way, setWay] = useState<string | null>(null);
  // The account that goes with the way it was paid, until another is chosen
  const [chosen, setChosen] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const wayUsed = GRA_WAYS.find(w => w.id === way);
  const from = accounts.find(a => a.id === (chosen ?? wayUsed?.from ?? "bkash")) ?? accounts[0];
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
          <button onClick={() => onPaid(from.id, wayUsed?.saved, reference.trim() || undefined)} className={mainButton}>
            {isBn ? "Kyerɛw sɛ woatua" : "Mark as paid"}
          </button>
        )
      }
      list={
        picking
          ? {
              title: isBn ? "Firi" : "From",
              value: from.id,
              items: accounts.map(a => ({ id: a.id, label: isBn ? shortName(a.nameBn) : a.name, note: formatTaka(a.balance) })),
              onPick: id => {
                setChosen(id);
                setPicking(false);
              },
            }
          : null
      }
      onPickClose={() => setPicking(false)}
    >
      {details ? (
        <>
          <Row label={isBn ? "Tɔn" : "Sales"}>{formatTaka(month.turnover)}</Row>
          <Row label="Output VAT">{formatTaka(month.outputVat)}</Row>
          {month.inputRebate > 0 && <Row label={isBn ? "Input VAT a ɛsan ba" : "Input VAT credit"}>−{formatTaka(month.inputRebate)}</Row>}
          {month.left < month.netPayable && <Row label={isBn ? "Wɔatua" : "Paid"}>−{formatTaka(Math.round((month.netPayable - month.left) * 100) / 100)}</Row>}
          <Row label={isBn ? "Ɛsɛ sɛ wotua" : "To pay"} sum end>
            {formatTaka(month.left)}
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
            {formatTaka(month.left)}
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
          <Row label={isBn ? "Firi" : "From"} onClick={() => setPicking(true)}>
            {isBn ? shortName(from.nameBn) : from.name}
          </Row>
          <Field label={isBn ? "Akatua nɔma" : "Reference"} value={reference} onChange={setReference} placeholder={isBn ? "Fa ka ho" : "Add"} end />
        </>
      )}
    </PlainSheet>
  );
}
