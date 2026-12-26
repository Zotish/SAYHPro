/**
 * HAID books: the three financial statements, worked out from one set of records.
 *
 *  1. Profit & Loss            income earned and costs incurred in a period (paid or not yet paid)
 *  2. Statement of Financial   what the business owns and owes today:
 *     Position (balance sheet) Assets = Liabilities + Capital
 *  3. Statement of Cash Flow   cash received and paid, grouped as operating, investing, financing
 *
 * Everything here is a pure function of the app's records, so it can be tested
 * without the UI. Money that is not a sale, a purchase or an expense (owner's
 * money, loans, equipment, dues collected, stock written off…) is kept in one
 * dated list, the ledger.
 */

import type { DateRange } from "./erpCalculations.ts";
import {
  inRange,
  recordTime,
  parseDateValue,
  isNonOperationalExpense,
  saleCost,
  saleVat,
  saleLinesWithoutCost,
  startOfDay,
} from "./erpCalculations.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const YEAR_MS = 365 * DAY_MS;
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = <T>(list: T[], pick: (x: T) => number) => list.reduce((s, x) => s + (pick(x) || 0), 0);

// ==========================================
// RECORDS
// ==========================================

export type LedgerKind =
  /** Owner put money into an account. */
  | "capital_in"
  /** Owner paid for something directly: stock added without a purchase, costs paid from pocket. No cash moved. */
  | "capital_kind"
  /** A balance brought in from before the records (an old supplier debt, an old customer debt). Signed. */
  | "opening_adjust"
  /** Income recorded in Cash & Accounts that is not a sale from the Sell page. */
  | "other_income"
  /** A due written down by hand (goods given on credit with no item list). */
  | "credit_given"
  /** A customer paid part of what they owe. */
  | "due_collected"
  /** A customer's debt that will not be collected. */
  | "bad_debt"
  /** A supplier was paid after the purchase. */
  | "supplier_paid"
  /** Stock value changed without a sale or purchase: damage, loss, a new buying price. Signed (+ is a gain). */
  | "stock_adjust"
  /** Bought goods that are not on the stock list, so they are a cost straight away. */
  | "purchase_expensed"
  /** A loan was received. */
  | "loan_in"
  /** Loan principal paid back. */
  | "loan_repaid"
  /** Interest paid on a loan. */
  | "loan_interest"
  /** Equipment paid for from an account. */
  | "asset_bought"
  /** Equipment sold (amount is the money received). */
  | "asset_sold"
  /** VAT paid to GRA. */
  | "vat_paid"
  /** VAT owed for sales that are not on record. */
  | "vat_due"
  /** A customer paid ahead for a job. Below zero: it became part of the sale at the handover, or was given back. */
  | "job_deposit"
  /** Material bought for a job. Below zero: that money came back. */
  | "job_material"
  /** Material that left with a job when it was handed over. */
  | "job_used"
  /** The cash counted in the drawer against the records. Signed (+ is more than expected). */
  | "drawer_diff";

export interface LedgerEntry {
  id: string;
  kind: LedgerKind;
  /**
   * Positive, except "stock_adjust", "opening_adjust" and "drawer_diff", which are signed (+ raises what
   * the business is worth). Below zero, any other kind takes back an entry that was wrong.
   */
  amount: number;
  /** ISO timestamp. */
  at: string;
  /** Cash account the money went into or came out of. */
  accountId?: string;
  note?: string;
  /** Id of the record this belongs to (loan, equipment, sale, customer…). */
  ref?: string;
  /** Lender, customer or supplier name. */
  party?: string;
}

export interface FixedAsset {
  id: string;
  name: string;
  /** What it was worth when it entered the books. */
  cost: number;
  /** ISO: when it entered the books. Wear is counted from here. */
  startAt: string;
  /** Years it should still last. Its value falls evenly to zero over this time. */
  lifeYears: number;
  soldAt?: string;
  soldFor?: number;
}

export interface BooksData {
  sales: Array<{
    date: string;
    createdAt?: string;
    grandTotal: number;
    paid?: number;
    cogs?: number;
    /** Lines whose cost was not known when the sale was booked. */
    costMissing?: number;
    /** Goods that came back: the sale they came from. Its amounts are below zero. */
    returnOf?: string;
    tax?: { total: number } | null;
    items: Array<{ qty: number; price: number; buyPrice?: number | null; freeQty?: number }>;
  }>;
  expenses: Array<{
    id: string;
    category: string;
    amount: number;
    date: string;
    createdAt?: string;
    type?: string;
    /** True while the bill has not been paid. */
    unpaid?: boolean;
    /** ISO: when an unpaid bill was paid later. */
    paidAt?: string;
  }>;
  purchases: Array<{ date: string; createdAt?: string; paid: number; paidUpfront?: number }>;
  products: Array<{ stock: number; buyPrice: number; type?: string }>;
  customers: Array<{ due: number }>;
  suppliers: Array<{ due: number }>;
  accounts: Array<{ id: string; name: string; balance: number }>;
  ledger: LedgerEntry[];
  fixedAssets: FixedAsset[];
  /** What the business was worth when the books were opened. Set once, see computeOpeningCapital. */
  openingCapital: number;
  /** ISO: when the books were opened. Cash movements before this are not complete, so cash flow starts here. */
  openedAt?: string;
}

// ==========================================
// SMALL HELPERS
// ==========================================

const entryTime = (e: LedgerEntry) => parseDateValue(e.at);
const ledgerSum = (data: BooksData, kind: LedgerKind, range: DateRange | null) =>
  sum(
    data.ledger.filter(e => e.kind === kind && inRange(entryTime(e), range)),
    e => e.amount
  );

/** Value of goods on the shelf at buying price. Services hold no stock. */
export function stockAtCost(products: BooksData["products"]): number {
  return sum(
    products.filter(p => p.type !== "service"),
    p => Math.max(0, p.stock || 0) * (p.buyPrice || 0)
  );
}

/** Wear booked on one piece of equipment up to time `t` (straight line, stops when sold or worn out). */
export function assetWear(asset: FixedAsset, t: number): number {
  const start = parseDateValue(asset.startAt);
  if (isNaN(start)) return 0;
  const stop = asset.soldAt ? Math.min(t, parseDateValue(asset.soldAt)) : t;
  const life = Math.max(1 / 365, asset.lifeYears || 0) * YEAR_MS;
  const share = Math.min(1, Math.max(0, (stop - start) / life));
  return asset.cost * share;
}

/** What one piece of equipment is still worth at time `t` (0 once sold). */
export function assetValue(asset: FixedAsset, t: number): number {
  if (asset.soldAt && parseDateValue(asset.soldAt) <= t) return 0;
  if (parseDateValue(asset.startAt) > t) return 0;
  return Math.max(0, asset.cost - assetWear(asset, t));
}

/** When an expense left the cash accounts: the day it was paid later, else its own date. NaN while unpaid. */
function expensePaidTime(e: BooksData["expenses"][number]): number {
  if (e.unpaid) return NaN;
  const later = parseDateValue(e.paidAt);
  return isNaN(later) ? recordTime(e) : later;
}

// ==========================================
// 1. PROFIT & LOSS
// ==========================================

export interface ProfitAndLoss {
  range: DateRange | null;
  /** Sales with VAT taken out. */
  sales: number;
  /** VAT, NHIL and GETFund collected for GRA in the sales of this period (not income). */
  vatCollected: number;
  /** Dues written down by hand: goods given on credit with no item list. */
  creditGiven: number;
  otherIncome: number;
  /** Profit on equipment sold above its value (shown with income). */
  assetGain: number;
  income: number;
  costOfGoods: number;
  /** Stock lost, damaged or re-priced, net (positive = a cost). */
  stockLosses: number;
  /** Goods bought that are not on the stock list. */
  purchasesExpensed: number;
  costOfSales: number;
  grossProfit: number;
  /** Shop expenses by category, largest first. `unpaid` is the part not yet paid. */
  expenseLines: Array<{ label: string; amount: number; unpaid: number }>;
  shopExpenses: number;
  /** Part of shopExpenses that is still to be paid. */
  unpaidExpenses: number;
  /** Wear on equipment for the period. */
  depreciation: number;
  loanInterest: number;
  badDebts: number;
  /** Equipment sold below its value. */
  assetLoss: number;
  /** Cash missing from the drawer when it was counted, net (negative = there was more). */
  drawerShort: number;
  totalExpenses: number;
  netProfit: number;
  /** Family & personal spending: the owner's money, not a business cost. */
  drawings: number;
  /** Profit kept in the business = net profit − drawings. */
  retained: number;
  salesCount: number;
  /** Sale lines in the period with no buying price on record. */
  linesWithoutCost: number;
}

export function buildProfitAndLoss(data: BooksData, range: DateRange | null = null, now: number = Date.now()): ProfitAndLoss {
  const inPeriod = data.sales.filter(s => inRange(recordTime(s), range));
  const vatCollected = sum(inPeriod, saleVat);
  const sales = sum(inPeriod, s => s.grandTotal) - vatCollected;
  const costOfGoods = sum(inPeriod, saleCost);

  const creditGiven = ledgerSum(data, "credit_given", range);
  const otherIncome = ledgerSum(data, "other_income", range);
  const stockLosses = -ledgerSum(data, "stock_adjust", range);
  const purchasesExpensed = ledgerSum(data, "purchase_expensed", range);
  const loanInterest = ledgerSum(data, "loan_interest", range);
  const badDebts = ledgerSum(data, "bad_debt", range);
  const drawerShort = -ledgerSum(data, "drawer_diff", range);

  // Expenses count in the period they belong to, paid or not (accrual basis)
  const periodExpenses = data.expenses.filter(e => inRange(recordTime(e), range));
  const shop = periodExpenses.filter(e => !isNonOperationalExpense(e));
  const byCategory = new Map<string, { amount: number; unpaid: number }>();
  shop.forEach(e => {
    const prev = byCategory.get(e.category) || { amount: 0, unpaid: 0 };
    byCategory.set(e.category, { amount: prev.amount + e.amount, unpaid: prev.unpaid + (e.unpaid ? e.amount : 0) });
  });
  const expenseLines = [...byCategory.entries()]
    .map(([label, v]) => ({ label, amount: r2(v.amount), unpaid: r2(v.unpaid) }))
    .sort((a, b) => b.amount - a.amount);
  const shopExpenses = sum(shop, e => e.amount);
  const unpaidExpenses = sum(shop.filter(e => e.unpaid), e => e.amount);
  const drawings = sum(periodExpenses.filter(isNonOperationalExpense), e => e.amount);

  // Equipment: wear inside the period (never past today), and profit or loss when sold
  const from = range ? range.start : -Infinity;
  const to = Math.min(range ? range.end : Infinity, now);
  let depreciation = 0;
  let assetGain = 0;
  let assetLoss = 0;
  data.fixedAssets.forEach(a => {
    if (to > from) depreciation += Math.max(0, assetWear(a, to) - (from === -Infinity ? 0 : assetWear(a, from)));
    const sold = parseDateValue(a.soldAt);
    if (!isNaN(sold) && inRange(sold, range)) {
      const result = (a.soldFor || 0) - (a.cost - assetWear(a, sold));
      if (result >= 0) assetGain += result;
      else assetLoss += -result;
    }
  });

  const income = sales + creditGiven + otherIncome + assetGain;
  const costOfSales = costOfGoods + stockLosses + purchasesExpensed;
  const grossProfit = income - costOfSales;
  const totalExpenses = shopExpenses + depreciation + loanInterest + badDebts + assetLoss + drawerShort;
  const netProfit = grossProfit - totalExpenses;

  return {
    range,
    sales: r2(sales),
    vatCollected: r2(vatCollected),
    creditGiven: r2(creditGiven),
    otherIncome: r2(otherIncome),
    assetGain: r2(assetGain),
    income: r2(income),
    costOfGoods: r2(costOfGoods),
    stockLosses: r2(stockLosses),
    purchasesExpensed: r2(purchasesExpensed),
    costOfSales: r2(costOfSales),
    grossProfit: r2(grossProfit),
    expenseLines,
    shopExpenses: r2(shopExpenses),
    unpaidExpenses: r2(unpaidExpenses),
    depreciation: r2(depreciation),
    loanInterest: r2(loanInterest),
    badDebts: r2(badDebts),
    assetLoss: r2(assetLoss),
    drawerShort: r2(drawerShort),
    totalExpenses: r2(totalExpenses),
    netProfit: r2(netProfit),
    drawings: r2(drawings),
    retained: r2(netProfit - drawings),
    // Goods that came back lower the sales; they are not a sale of their own
    salesCount: inPeriod.filter(s => !s.returnOf).length,
    linesWithoutCost: sum(inPeriod, s => s.costMissing ?? (typeof s.cogs === "number" ? 0 : saleLinesWithoutCost(s))),
  };
}

// ==========================================
// LOANS (from the ledger)
// ==========================================

export interface LoanBalance {
  ref: string;
  lender: string;
  received: number;
  repaid: number;
  interestPaid: number;
  /** Principal still owed. */
  outstanding: number;
  receivedAt: number;
}

/** One row per loan: what came in, what was paid back, and what is still owed. */
/**
 * What the Profit & Loss counts beyond sales, cost of goods and shop expenses:
 * other income, stock lost or re-priced, wear on equipment, loan interest, bad
 * debts… as one signed figure. Screens that show a quick profit add it, so
 * their profit is the statement's net profit for the same days.
 */
export function otherProfitItems(data: BooksData, range: DateRange | null, now: number = Date.now()): number {
  const pl = buildProfitAndLoss(data, range, now);
  return r2(pl.netProfit - (pl.sales - pl.costOfGoods - pl.shopExpenses));
}

export function loanBalances(ledger: LedgerEntry[]): LoanBalance[] {
  const loans = new Map<string, LoanBalance>();
  const get = (e: LedgerEntry) => {
    const ref = e.ref || e.id;
    if (!loans.has(ref)) loans.set(ref, { ref, lender: e.party || e.note || "Loan", received: 0, repaid: 0, interestPaid: 0, outstanding: 0, receivedAt: entryTime(e) });
    return loans.get(ref)!;
  };
  // Oldest first, so the lender name and date come from the entry that opened the loan
  [...ledger]
    .filter(e => e.kind === "loan_in" || e.kind === "loan_repaid" || e.kind === "loan_interest")
    .sort((a, b) => entryTime(a) - entryTime(b))
    .forEach(e => {
      const loan = get(e);
      if (e.kind === "loan_in") loan.received += e.amount;
      else if (e.kind === "loan_repaid") loan.repaid += e.amount;
      else loan.interestPaid += e.amount;
    });
  return [...loans.values()].map(l => ({ ...l, outstanding: r2(Math.max(0, l.received - l.repaid)) }));
}

// ==========================================
// 2. STATEMENT OF FINANCIAL POSITION
// ==========================================

export interface BalanceSheet {
  asAt: number;
  // Assets
  cashAccounts: Array<{ id: string; name: string; balance: number }>;
  cash: number;
  receivables: number;
  stock: number;
  equipment: number;
  /** VAT paid to GRA beyond what has been collected so far. */
  vatAhead: number;
  /** Material bought for jobs that are not handed over yet. */
  jobMaterial: number;
  totalAssets: number;
  // Liabilities
  payables: number;
  billsToPay: number;
  vatToPay: number;
  loans: number;
  /** What customers paid ahead for jobs that are not handed over yet. */
  deposits: number;
  totalLiabilities: number;
  // Capital
  openingCapital: number;
  /** Money and goods the owner put in, and old balances brought in. */
  capitalIn: number;
  profitToDate: number;
  drawings: number;
  /** A change in assets or liabilities that no record explains. 0 when the books are complete. */
  difference: number;
  /** Capital = Assets − Liabilities. */
  capital: number;
  /** True when Assets = Liabilities + Capital with every change explained by a record. */
  balanced: boolean;
}

/** Everything the owner's capital is made of, apart from the opening figure. Used by the balance sheet and to open the books. */
function capitalMovements(data: BooksData, now: number) {
  return {
    capitalIn:
      ledgerSum(data, "capital_in", null) + ledgerSum(data, "capital_kind", null) + ledgerSum(data, "opening_adjust", null) - ledgerSum(data, "vat_due", null),
    profitRaw: rawNetProfit(data, now),
    drawingsRaw: sum(data.expenses.filter(isNonOperationalExpense), e => e.amount),
  };
}

/** Net profit of all time without rounding each line, so the balance check has no rounding noise. */
function rawNetProfit(data: BooksData, now: number): number {
  const vat = sum(data.sales, saleVat);
  const income =
    sum(data.sales, s => s.grandTotal) - vat + ledgerSum(data, "credit_given", null) + ledgerSum(data, "other_income", null);
  const costs =
    sum(data.sales, saleCost) -
    ledgerSum(data, "stock_adjust", null) +
    ledgerSum(data, "purchase_expensed", null) +
    sum(data.expenses.filter(e => !isNonOperationalExpense(e)), e => e.amount) +
    ledgerSum(data, "loan_interest", null) +
    ledgerSum(data, "bad_debt", null) -
    ledgerSum(data, "drawer_diff", null);
  let equipment = 0;
  data.fixedAssets.forEach(a => {
    const sold = parseDateValue(a.soldAt);
    if (!isNaN(sold) && sold <= now) equipment += (a.soldFor || 0) - (a.cost - assetWear(a, sold)) - assetWear(a, sold);
    else equipment -= assetWear(a, now);
  });
  return income - costs + equipment;
}

function netAssetsRaw(data: BooksData, now: number) {
  const cash = sum(data.accounts, a => a.balance);
  const receivables = sum(data.customers, c => c.due);
  const stock = stockAtCost(data.products);
  const equipment = sum(data.fixedAssets, a => assetValue(a, now));
  const payables = sum(data.suppliers, s => s.due);
  const billsToPay = sum(data.expenses.filter(e => e.unpaid), e => e.amount);
  const vatNet = sum(data.sales, saleVat) + ledgerSum(data, "vat_due", null) - ledgerSum(data, "vat_paid", null);
  const loans = ledgerSum(data, "loan_in", null) - ledgerSum(data, "loan_repaid", null);
  const jobMaterial = ledgerSum(data, "job_material", null) - ledgerSum(data, "job_used", null);
  const deposits = ledgerSum(data, "job_deposit", null);
  return {
    cash, receivables, stock, equipment, jobMaterial, payables, billsToPay, vatNet, loans, deposits,
    net: cash + receivables + stock + equipment + jobMaterial - payables - billsToPay - vatNet - loans - deposits,
  };
}

/**
 * The capital figure that makes the books balance right now. Called once, when
 * the books are opened (first run, or after a reset): from then on every
 * change must be explained by a record, and `difference` shows anything that is not.
 */
export function computeOpeningCapital(data: Omit<BooksData, "openingCapital">, now: number = Date.now()): number {
  const full: BooksData = { ...data, openingCapital: 0 };
  const m = capitalMovements(full, now);
  return r2(netAssetsRaw(full, now).net - (m.capitalIn + m.profitRaw - m.drawingsRaw));
}

export function buildBalanceSheet(data: BooksData, now: number = Date.now()): BalanceSheet {
  const raw = netAssetsRaw(data, now);
  const m = capitalMovements(data, now);
  const differenceRaw = raw.net - (data.openingCapital + m.capitalIn + m.profitRaw - m.drawingsRaw);
  // Pesewa-level noise from rounding is not a real difference
  const balanced = Math.abs(differenceRaw) < 0.05;

  const cash = r2(raw.cash);
  const receivables = r2(raw.receivables);
  const stock = r2(raw.stock);
  const equipment = r2(raw.equipment);
  const vatAhead = r2(Math.max(0, -raw.vatNet));
  const jobMaterial = r2(raw.jobMaterial);
  const totalAssets = r2(cash + receivables + stock + equipment + vatAhead + jobMaterial);

  const payables = r2(raw.payables);
  const billsToPay = r2(raw.billsToPay);
  const vatToPay = r2(Math.max(0, raw.vatNet));
  const loans = r2(Math.max(0, raw.loans));
  const deposits = r2(raw.deposits);
  const totalLiabilities = r2(payables + billsToPay + vatToPay + loans + deposits);

  const capital = r2(totalAssets - totalLiabilities);
  const openingCapital = r2(data.openingCapital);
  const capitalIn = r2(m.capitalIn);
  const drawings = r2(m.drawingsRaw);
  const difference = balanced ? 0 : r2(differenceRaw);
  // Profit is shown as the figure that makes the capital lines add up exactly (rounding only)
  const profitToDate = r2(capital - openingCapital - capitalIn + drawings - difference);

  return {
    asAt: now,
    cashAccounts: data.accounts.map(a => ({ id: a.id, name: a.name, balance: r2(a.balance) })),
    cash,
    receivables,
    stock,
    equipment,
    vatAhead,
    jobMaterial,
    totalAssets,
    payables,
    billsToPay,
    vatToPay,
    loans,
    deposits,
    totalLiabilities,
    openingCapital,
    capitalIn,
    profitToDate,
    drawings,
    difference,
    capital,
    balanced,
  };
}

// ==========================================
// 3. STATEMENT OF CASH FLOW (direct method)
// ==========================================

export interface CashFlow {
  range: DateRange | null;
  // Operating: running the shop day to day
  fromCustomers: number;
  otherIncome: number;
  toSuppliers: number;
  expensesPaid: number;
  vatPaid: number;
  interestPaid: number;
  /** Cash found over (+) or short (−) when the drawer was counted. */
  drawerDiff: number;
  operating: number;
  // Investing: equipment
  equipmentBought: number;
  equipmentSold: number;
  investing: number;
  // Financing: the owner and lenders
  ownerIn: number;
  ownerOut: number;
  loansIn: number;
  loansRepaid: number;
  financing: number;
  netChange: number;
  openingCash: number;
  closingCash: number;
  /** Set when the period was cut short to start where the books were opened. */
  startsAtOpening: number | null;
}

function cashMovements(data: BooksData, range: DateRange | null) {
  const paidExpenses = data.expenses.filter(e => !e.unpaid && inRange(expensePaidTime(e), range));
  return {
    fromCustomers:
      sum(data.sales.filter(s => inRange(recordTime(s), range)), s => s.paid ?? s.grandTotal) +
      ledgerSum(data, "due_collected", range) +
      // A deposit counts on the day it came, so it is taken off again when the job becomes a sale
      ledgerSum(data, "job_deposit", range),
    otherIncome: ledgerSum(data, "other_income", range),
    toSuppliers:
      sum(data.purchases.filter(p => inRange(recordTime(p), range)), p => p.paidUpfront ?? p.paid) +
      ledgerSum(data, "supplier_paid", range) +
      ledgerSum(data, "job_material", range),
    expensesPaid: sum(paidExpenses.filter(e => !isNonOperationalExpense(e)), e => e.amount),
    vatPaid: ledgerSum(data, "vat_paid", range),
    interestPaid: ledgerSum(data, "loan_interest", range),
    drawerDiff: ledgerSum(data, "drawer_diff", range),
    equipmentBought: ledgerSum(data, "asset_bought", range),
    equipmentSold: ledgerSum(data, "asset_sold", range),
    ownerIn: ledgerSum(data, "capital_in", range),
    ownerOut: sum(paidExpenses.filter(isNonOperationalExpense), e => e.amount),
    loansIn: ledgerSum(data, "loan_in", range),
    loansRepaid: ledgerSum(data, "loan_repaid", range),
  };
}

const netOf = (m: ReturnType<typeof cashMovements>) =>
  m.fromCustomers + m.otherIncome - m.toSuppliers - m.expensesPaid - m.vatPaid - m.interestPaid + m.drawerDiff -
  m.equipmentBought + m.equipmentSold +
  m.ownerIn - m.ownerOut + m.loansIn - m.loansRepaid;

export function buildCashFlow(data: BooksData, asked: DateRange | null = null, now: number = Date.now()): CashFlow {
  // Cash can only be followed from the day the books were opened. That whole day counts: what is
  // bought or spent on it is kept with the day alone, which is midnight, before the books' first minute
  const openedAt = parseDateValue(data.openedAt);
  const opened = isNaN(openedAt) ? NaN : startOfDay(new Date(openedAt)).getTime();
  const cut = !isNaN(opened) && (!asked || asked.start < opened);
  const range: DateRange | null = cut ? { start: opened, end: Math.max(opened, asked ? asked.end : Infinity) } : asked;
  const m = cashMovements(data, range);
  const operating = m.fromCustomers + m.otherIncome - m.toSuppliers - m.expensesPaid - m.vatPaid - m.interestPaid + m.drawerDiff;
  const investing = m.equipmentSold - m.equipmentBought;
  const financing = m.ownerIn - m.ownerOut + m.loansIn - m.loansRepaid;
  const netChange = operating + investing + financing;

  // Cash at the end of the period: today's balances, less anything that moved after the period closed
  const cashNow = sum(data.accounts, a => a.balance);
  const movedAfter = range && range.end <= now ? netOf(cashMovements(data, { start: range.end, end: Infinity })) : 0;
  const closingCash = cashNow - movedAfter;

  return {
    range: asked,
    fromCustomers: r2(m.fromCustomers),
    otherIncome: r2(m.otherIncome),
    toSuppliers: r2(m.toSuppliers),
    expensesPaid: r2(m.expensesPaid),
    vatPaid: r2(m.vatPaid),
    interestPaid: r2(m.interestPaid),
    drawerDiff: r2(m.drawerDiff),
    operating: r2(operating),
    equipmentBought: r2(m.equipmentBought),
    equipmentSold: r2(m.equipmentSold),
    investing: r2(investing),
    ownerIn: r2(m.ownerIn),
    ownerOut: r2(m.ownerOut),
    loansIn: r2(m.loansIn),
    loansRepaid: r2(m.loansRepaid),
    financing: r2(financing),
    netChange: r2(netChange),
    openingCash: r2(closingCash - netChange),
    closingCash: r2(closingCash),
    startsAtOpening: cut ? opened : null,
  };
}

/** All the money that came in and went out in a period, for the Money page and under the statement alike. */
export function moneyInAndOut(cf: CashFlow): { in: number; out: number } {
  return {
    in: r2(cf.fromCustomers + cf.otherIncome + cf.equipmentSold + cf.ownerIn + cf.loansIn + Math.max(0, cf.drawerDiff)),
    out: r2(cf.toSuppliers + cf.expensesPaid + cf.vatPaid + cf.interestPaid + cf.equipmentBought + cf.ownerOut + cf.loansRepaid + Math.max(0, -cf.drawerDiff)),
  };
}

// ==========================================
// PERIODS
// ==========================================

export type StatementPeriod = "month" | "lastMonth" | "year" | "all" | "custom";

/** Calendar period for a statement. "all" is null (no limit). Custom dates are inclusive. */
export function statementRange(period: StatementPeriod, custom?: { from: Date; to: Date }, ref: Date = new Date()): DateRange | null {
  if (period === "all") return null;
  if (period === "custom" && custom) {
    const start = new Date(custom.from.getFullYear(), custom.from.getMonth(), custom.from.getDate()).getTime();
    const end = new Date(custom.to.getFullYear(), custom.to.getMonth(), custom.to.getDate() + 1).getTime();
    return { start: Math.min(start, end - DAY_MS), end: Math.max(end, start + DAY_MS) };
  }
  if (period === "year") return { start: new Date(ref.getFullYear(), 0, 1).getTime(), end: new Date(ref.getFullYear() + 1, 0, 1).getTime() };
  const offset = period === "lastMonth" ? -1 : 0;
  return {
    start: new Date(ref.getFullYear(), ref.getMonth() + offset, 1).getTime(),
    end: new Date(ref.getFullYear(), ref.getMonth() + offset + 1, 1).getTime(),
  };
}
