/**
 * HAID Central Financial & Business Calculations Engine
 * 
 * Centralized, reusable mathematical models for:
 * 1. Rates of Stock Movement (Velocity, Runway, Velocity Status)
 * 2. Stock Volume Predictions (Investments, Margins, Sell-Through Estimations)
 * 3. Non-Cash Discount Estimation (Free item valuation, Period summaries)
 * 4. Cash Discount Estimation (Values, Percentages, Period summaries)
 * 5. Non-Operational Expenses (Categorization, % of Revenue Impact)
 * 6. Sale Price Advisory (Margin-preserving pricing: strictly distinguishing Margin from Markup)
 * 7. Performance Comparison & Deterministic Recommendations (3-5 actionable rules)
 */

import type { Purchase } from "../context/AppContext";
import { lastCost, sameName } from "./averageCost.ts";

// ==========================================
// SHARED: DATES, PERIODS & ITEM MATCHING
// ==========================================

const DAY_MS = 24 * 60 * 60 * 1000;

/** Parses a stored date string ("Dec 13, 2024", ISO, …). Returns NaN when unparseable. */
export function parseDateValue(value?: string | null): number {
  if (!value) return NaN;
  const t = new Date(value).getTime();
  return isNaN(t) ? NaN : t;
}

/**
 * A stored day like "Nov 15" has no year. Read it as this year, and when that
 * lands far on the wrong side of today, as the year next to it.
 * `past` dates (a debt owed since…) never lie ahead; due dates may be a little behind.
 */
export const dayWithoutYear = (text: string | undefined, now: number, past: boolean): number => {
  if (!text) return NaN;
  const year = new Date(now).getFullYear();
  const d = new Date(`${text} ${year}`);
  if (isNaN(d.getTime())) return NaN;
  if (past && d.getTime() > now + DAY_MS) d.setFullYear(year - 1);
  if (!past && d.getTime() < now - 180 * DAY_MS) d.setFullYear(year + 1);
  return d.getTime();
};

/** Best timestamp for a record: the exact ISO `createdAt` when present, else its display date. */
export function recordTime(record: { createdAt?: string; date?: string }): number {
  const exact = parseDateValue(record.createdAt);
  return isNaN(exact) ? parseDateValue(record.date) : exact;
}

export interface DateRange {
  start: number; // inclusive, epoch ms
  end: number; // exclusive, epoch ms
}

export function inRange(time: number, range?: DateRange | null): boolean {
  if (!range) return true;
  if (isNaN(time)) return false;
  return time >= range.start && time < range.end;
}

/** Today as "YYYY-MM-DD" in the user's own timezone (for <input type="date">). */
export function todayInputValue(ref: Date = new Date()): string {
  return new Date(ref.getTime() - ref.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/** Read an <input type="date"> value as a local date (not UTC midnight). */
export function parseDateInput(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : new Date();
}

export function startOfDay(ref: Date): Date {
  return new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
}

export function startOfMonth(ref: Date): Date {
  return new Date(ref.getFullYear(), ref.getMonth(), 1);
}

/** Calendar month that contains `ref` (1st of month → 1st of next month). */
export function monthRange(ref: Date = new Date()): DateRange {
  const start = startOfMonth(ref);
  return { start: start.getTime(), end: new Date(start.getFullYear(), start.getMonth() + 1, 1).getTime() };
}

/** "YYYY-MM" key used to remember which month an alert already fired in. */
export function monthKey(ref: Date = new Date()): string {
  return `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, "0")}`;
}

/** Last `days` days up to and including today (rolling window). */
export function lastDaysRange(days: number, ref: Date = new Date()): DateRange {
  const end = startOfDay(ref).getTime() + DAY_MS;
  return { start: end - Math.max(1, Math.round(days)) * DAY_MS, end };
}

export function normalizeItemName(name?: string): string {
  return (name || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/** A sale line belongs to a product when ids match, or (older records) when the names match. */
export function itemMatchesProduct(
  item: { productId?: number; name?: string },
  product: { id: number; name: string }
): boolean {
  if (item.productId !== undefined && item.productId !== null) return item.productId === product.id;
  return normalizeItemName(item.name) === normalizeItemName(product.name);
}

// ==========================================
// FEATURE 1: RATES OF STOCK MOVEMENT
// ==========================================

// ==========================================
// SHARED: WHAT A SALE COST AND THE VAT INSIDE IT
// ==========================================

/** The parts of a sale record needed to work out its cost and VAT. */
export type CostedSale = {
  /** Cost booked when the sale was made (stock that left the shelf + costs entered on the lines). */
  cogs?: number;
  tax?: { total: number } | null;
  items: Array<{ qty: number; price: number; buyPrice?: number | null; freeQty?: number }>;
};

/**
 * Cost of the goods in one sale. One rule for every screen, so Home, Analytics
 * and the Profit & Loss statement always agree:
 *  1. the cost booked on the sale (`cogs`), else
 *  2. each line's recorded buying price × units (free extras included).
 * A line with no recorded cost counts as 0. It is never guessed from the price.
 */
export function saleCost(sale: CostedSale): number {
  if (typeof sale.cogs === "number" && !isNaN(sale.cogs)) return sale.cogs;
  return sale.items.reduce((sum, i) => sum + (i.buyPrice ?? 0) * ((i.qty || 0) + (i.freeQty || 0)), 0);
}

/** How many lines of a sale have no buying price on record (profit on them is overstated). */
export function saleLinesWithoutCost(sale: Pick<CostedSale, "items">): number {
  return sale.items.filter(i => i.buyPrice === undefined || i.buyPrice === null).length;
}

/** VAT, NHIL and GETFund inside a sale total. It is collected for GRA, so it is not income. */
export function saleVat(sale: Pick<CostedSale, "tax">): number {
  return sale.tax?.total || 0;
}

export type StockMovementStatus = "Fast Moving" | "Normal" | "Slow Moving" | "No Movement";

export interface StockMovementItem {
  productId: number;
  productName: string;
  productNameBn?: string;
  currentStock: number;
  unit: string;
  quantitySold: number;
  freeQuantity: number; // free extras handed out — they leave stock too
  timesSold: number; // number of separate sales containing the item
  periodDays: number;
  avgUnitsPerDay: number;
  avgUnitsPerWeek: number;
  salesPerWeek: number; // frequency: how many sales per week include the item
  lastSaleDate: string | null;
  estimatedStockDurationDays: number | null; // null if no sales or infinite runway
  status: StockMovementStatus;
}

export interface CalculateStockMovementParams {
  products: Array<{
    id: number;
    name: string;
    nameBn?: string;
    stock: number;
    unit?: string;
    min?: number;
    type?: string;
  }>;
  sales: Array<{
    date: string;
    createdAt?: string;
    items: Array<{
      name: string;
      qty: number;
      price?: number;
      productId?: number;
      freeQty?: number;
    }>;
  }>;
  periodDays: number;
  referenceDate?: Date;
}

/**
 * Calculates stock movement rates across all inventory items within a selected period.
 * Services (no stock) are skipped. Free extras count as units leaving stock for the
 * runway estimate, but are reported separately from units sold.
 */
export function calculateStockMovements({
  products,
  sales,
  periodDays,
  referenceDate = new Date(),
}: CalculateStockMovementParams): StockMovementItem[] {
  const safePeriodDays = Math.max(1, Math.round(periodDays));
  const range = lastDaysRange(safePeriodDays, referenceDate);

  // Filter sales within the period window; unparseable dates can't be placed, so they're left out
  const salesInWindow = sales.filter(s => inRange(recordTime(s), range));

  return products.filter(p => p.type !== "service").map(product => {
    let quantitySold = 0;
    let freeQuantity = 0;
    let timesSold = 0;
    let latestSaleTime = 0;
    let latestSaleDateStr: string | null = null;

    salesInWindow.forEach(sale => {
      const lines = sale.items.filter(i => itemMatchesProduct(i, product));
      const qty = lines.reduce((s, i) => s + (i.qty || 0), 0);
      const free = lines.reduce((s, i) => s + (i.freeQty || 0), 0);
      // Goods that came back (below zero) take their units off again, but are not one more sale
      quantitySold += qty;
      freeQuantity += free;
      if (qty > 0 || free > 0) {
        timesSold += 1;
        const time = recordTime(sale);
        if (time > latestSaleTime) {
          latestSaleTime = time;
          latestSaleDateStr = sale.date;
        }
      }
    });

    // Sold before this period and returned in it: nothing sold, never less than that
    quantitySold = Math.max(0, quantitySold);
    freeQuantity = Math.max(0, freeQuantity);
    const { ratePerDay: outflowPerDay, observedDays } = productSalesRate(product, sales, safePeriodDays, referenceDate);
    const avgUnitsPerDay = Number((quantitySold / observedDays).toFixed(2));
    const avgUnitsPerWeek = Number(((quantitySold / observedDays) * 7).toFixed(2));
    const salesPerWeek = Number(((timesSold / observedDays) * 7).toFixed(1));

    let estimatedStockDurationDays: number | null = null;
    let status: StockMovementStatus = "No Movement";

    if (quantitySold === 0) {
      status = "No Movement";
      estimatedStockDurationDays = null;
    } else if (outflowPerDay > 0) {
      estimatedStockDurationDays = Math.round(Math.max(0, product.stock) / outflowPerDay);
      if (estimatedStockDurationDays <= 10) {
        status = "Fast Moving";
      } else if (estimatedStockDurationDays > 30) {
        status = "Slow Moving";
      } else {
        status = "Normal";
      }
    }

    return {
      productId: product.id,
      productName: product.name,
      productNameBn: product.nameBn,
      currentStock: Math.max(0, product.stock),
      unit: product.unit || "pcs",
      quantitySold,
      freeQuantity,
      timesSold,
      periodDays: safePeriodDays,
      avgUnitsPerDay,
      avgUnitsPerWeek,
      salesPerWeek,
      lastSaleDate: latestSaleDateStr,
      estimatedStockDurationDays,
      status,
    };
  });
}

// ==========================================
// FEATURE 2: PREDICTION OF EFFECTS OF STOCK VOLUMES
// ==========================================

export interface VolumePredictionScenario {
  quantity: number;
  unitCost: number;
  expectedSellingPrice: number;
  totalInvestment: number;
  expectedRevenue: number;
  expectedGrossProfit: number;
  expectedMarginPct: number;
  historicalSalesRatePerDay: number | null;
  estimatedSellThroughDays: number | null;
  hasEnoughHistory: boolean;
}

export interface CalculateVolumePredictionParams {
  quantity: number;
  unitCost: number;
  expectedSellingPrice: number;
  historicalUnitsSold: number;
  historyDaysObserved: number;
}

/**
 * Predicts the operational effects of stocking a specified volume of a product.
 * Margin is calculated as: (Revenue - Cost) / Revenue * 100
 */
export function calculateVolumePrediction({
  quantity,
  unitCost,
  expectedSellingPrice,
  historicalUnitsSold,
  historyDaysObserved,
}: CalculateVolumePredictionParams): VolumePredictionScenario {
  const safeQty = Math.max(0, quantity);
  const safeCost = Math.max(0, unitCost);
  const safePrice = Math.max(0, expectedSellingPrice);

  const totalInvestment = Number((safeQty * safeCost).toFixed(2));
  const expectedRevenue = Number((safeQty * safePrice).toFixed(2));
  const expectedGrossProfit = Number((expectedRevenue - totalInvestment).toFixed(2));
  const expectedMarginPct =
    expectedRevenue > 0
      ? Number(((expectedGrossProfit / expectedRevenue) * 100).toFixed(1))
      : 0;

  const hasEnoughHistory = historyDaysObserved >= 3 && historicalUnitsSold > 0;
  let historicalSalesRatePerDay: number | null = null;
  let estimatedSellThroughDays: number | null = null;

  if (hasEnoughHistory && historyDaysObserved > 0) {
    const rate = historicalUnitsSold / historyDaysObserved;
    historicalSalesRatePerDay = Number(rate.toFixed(2));
    if (rate > 0 && safeQty > 0) {
      estimatedSellThroughDays = Math.max(1, Math.round(safeQty / rate));
    }
  }

  return {
    quantity: safeQty,
    unitCost: safeCost,
    expectedSellingPrice: safePrice,
    totalInvestment,
    expectedRevenue,
    expectedGrossProfit,
    expectedMarginPct,
    historicalSalesRatePerDay,
    estimatedSellThroughDays,
    hasEnoughHistory,
  };
}

// ==========================================
// FEATURE 3: NON-CASH DISCOUNT ESTIMATION
// ==========================================

export interface NonCashDiscountItem {
  id: string;
  saleId: string;
  invoiceNo: string;
  date: string;
  productName: string;
  paidQuantity: number;
  freeQuantity: number;
  unitValue: number;
  totalDiscountValue: number;
}

export interface NonCashDiscountSummary {
  totalValue: number;
  totalFreeUnits: number;
  threshold: number;
  isThresholdReached: boolean;
  thresholdProgressPct: number;
}

/**
 * Calculates non-cash discount value for free items given away.
 */
export function calculateNonCashDiscountValue(freeQuantity: number, unitValue: number): number {
  const safeFree = Math.max(0, freeQuantity);
  const safeUnit = Math.max(0, unitValue);
  return Number((safeFree * safeUnit).toFixed(2));
}

/**
 * Summarizes non-cash discounts and validates against monthly threshold.
 */
export function summarizeNonCashDiscounts(
  items: Array<{ totalDiscountValue: number; freeQuantity: number }>,
  threshold: number = 500
): NonCashDiscountSummary {
  const safeThreshold = Math.max(1, threshold);
  const totalValue = Number(
    items.reduce((sum, item) => sum + (item.totalDiscountValue || 0), 0).toFixed(2)
  );
  const totalFreeUnits = items.reduce((sum, item) => sum + (item.freeQuantity || 0), 0);
  const thresholdProgressPct = Number(
    Math.min(100, (totalValue / safeThreshold) * 100).toFixed(1)
  );

  return {
    totalValue,
    totalFreeUnits,
    threshold: safeThreshold,
    isThresholdReached: totalValue >= safeThreshold,
    thresholdProgressPct,
  };
}

// ==========================================
// FEATURE 4: CASH DISCOUNT ESTIMATION
// ==========================================

export interface CashDiscountItem {
  id: string;
  saleId: string;
  invoiceNo: string;
  date: string;
  originalAmount: number;
  finalAmount: number;
  discountValue: number;
  discountPercentage: number;
}

export interface CashDiscountSummary {
  totalDiscountValue: number;
  averageDiscountPercentage: number;
  threshold: number;
  isThresholdReached: boolean;
  thresholdProgressPct: number;
}

/**
 * Calculates cash discount value and percentage.
 * Clamps discount value so it cannot exceed the original amount.
 */
export function calculateCashDiscount(
  originalAmount: number,
  discountInput: number
): { discountValue: number; finalAmount: number; discountPercentage: number } {
  const safeOriginal = Math.max(0, originalAmount);
  const safeDiscount = Math.max(0, Math.min(safeOriginal, discountInput));
  const finalAmount = Number((safeOriginal - safeDiscount).toFixed(2));
  const discountPercentage =
    safeOriginal > 0 ? Number(((safeDiscount / safeOriginal) * 100).toFixed(1)) : 0;

  return {
    discountValue: safeDiscount,
    finalAmount,
    discountPercentage,
  };
}

/**
 * Summarizes cash discounts and evaluates against configurable threshold.
 */
export function summarizeCashDiscounts(
  discounts: Array<{ discountValue: number; originalAmount: number }>,
  threshold: number = 1000
): CashDiscountSummary {
  const safeThreshold = Math.max(1, threshold);
  const totalDiscountValue = Number(
    discounts.reduce((sum, d) => sum + (d.discountValue || 0), 0).toFixed(2)
  );
  const totalOriginal = discounts.reduce((sum, d) => sum + (d.originalAmount || 0), 0);
  const averageDiscountPercentage =
    totalOriginal > 0
      ? Number(((totalDiscountValue / totalOriginal) * 100).toFixed(1))
      : 0;

  return {
    totalDiscountValue,
    averageDiscountPercentage,
    threshold: safeThreshold,
    isThresholdReached: totalDiscountValue >= safeThreshold,
    thresholdProgressPct: Number(
      Math.min(100, (totalDiscountValue / safeThreshold) * 100).toFixed(1)
    ),
  };
}

// ==========================================
// FEATURE 5: NON-OPERATIONAL EXPENSES
// ==========================================

export const NON_OPERATIONAL_CATEGORIES = [
  "School Fees",
  "Family Support",
  "Personal Emergency",
  "Donations & Gifts",
  "Personal Withdrawal",
  "Other Non-Business",
] as const;

export type NonOpCategory = (typeof NON_OPERATIONAL_CATEGORIES)[number] | string;

export interface NonOpExpenseSummary {
  totalNonOpAmount: number;
  totalOperatingAmount: number;
  totalExpenses: number;
  totalRevenue: number;
  percentageOfRevenue: number;
  threshold: number;
  isThresholdReached: boolean;
  isThresholdApproached: boolean; // >= 80% of threshold
}

/**
 * Summarizes operational vs non-operational expenses and computes revenue impact.
 */
export function summarizeNonOperationalExpenses({
  expenses,
  totalRevenue,
  monthlyThreshold = 2000,
}: {
  expenses: Array<{
    amount: number;
    type?: "operational" | "non-operational";
    category?: string;
  }>;
  totalRevenue: number;
  monthlyThreshold?: number;
}): NonOpExpenseSummary {
  const safeRevenue = Math.max(0, totalRevenue);
  const safeThreshold = Math.max(1, monthlyThreshold);

  let totalNonOpAmount = 0;
  let totalOperatingAmount = 0;

  expenses.forEach(e => {
    const isNonOp =
      e.type === "non-operational" ||
      NON_OPERATIONAL_CATEGORIES.some(
        cat => cat.toLowerCase() === (e.category || "").toLowerCase()
      );
    if (isNonOp) {
      totalNonOpAmount += e.amount || 0;
    } else {
      totalOperatingAmount += e.amount || 0;
    }
  });

  totalNonOpAmount = Number(totalNonOpAmount.toFixed(2));
  totalOperatingAmount = Number(totalOperatingAmount.toFixed(2));
  const totalExpenses = Number((totalNonOpAmount + totalOperatingAmount).toFixed(2));

  const percentageOfRevenue =
    safeRevenue > 0 ? Number(((totalNonOpAmount / safeRevenue) * 100).toFixed(1)) : 0;

  return {
    totalNonOpAmount,
    totalOperatingAmount,
    totalExpenses,
    totalRevenue: safeRevenue,
    percentageOfRevenue,
    threshold: safeThreshold,
    isThresholdReached: totalNonOpAmount >= safeThreshold,
    isThresholdApproached: totalNonOpAmount >= safeThreshold * 0.8,
  };
}

// ==========================================
// FEATURE 6: SALE PRICE ADVISORY
// ==========================================

export interface PriceAdvisoryResult {
  previousCost: number;
  previousSellingPrice: number;
  previousGrossProfit: number;
  previousMarginPct: number; // (SellingPrice - Cost) / SellingPrice * 100
  previousMarkupPct: number; // (SellingPrice - Cost) / Cost * 100
  newCost: number;
  recommendedSellingPrice: number; // To maintain previous margin %
  targetMarginSellingPrice: number | null; // If target margin % specified
  targetMarginPct: number | null;
}

/**
 * Calculates selling price advisory when purchase acquisition cost changes.
 * 
 * IMPORTANT MATHEMATICAL DEFINITIONS:
 * - Margin = (Price - Cost) / Price
 *   => Price = Cost / (1 - Margin)
 * - Markup = (Price - Cost) / Cost
 *   => Price = Cost * (1 + Markup)
 * 
 * Never confuse Margin with Markup!
 */
export function calculateSalePriceAdvisory({
  previousCost,
  previousSellingPrice,
  newCost,
  targetMarginPct,
}: {
  previousCost: number;
  previousSellingPrice: number;
  newCost: number;
  targetMarginPct?: number;
}): PriceAdvisoryResult {
  const safePrevCost = Math.max(0, previousCost);
  const safePrevSell = Math.max(safePrevCost, previousSellingPrice);
  const safeNewCost = Math.max(0, newCost);

  const previousGrossProfit = Number((safePrevSell - safePrevCost).toFixed(2));
  const previousMarginPct =
    safePrevSell > 0
      ? Number(((previousGrossProfit / safePrevSell) * 100).toFixed(1))
      : 0;
  const previousMarkupPct =
    safePrevCost > 0
      ? Number(((previousGrossProfit / safePrevCost) * 100).toFixed(1))
      : 0;

  // Margin-preserving formula: NewPrice = NewCost / (1 - MarginRate)
  let recommendedSellingPrice = safeNewCost;
  if (previousMarginPct < 100) {
    const marginRate = previousMarginPct / 100;
    recommendedSellingPrice = Number((safeNewCost / (1 - marginRate)).toFixed(2));
  } else {
    recommendedSellingPrice = Number((safeNewCost + previousGrossProfit).toFixed(2));
  }

  let targetMarginSellingPrice: number | null = null;
  let safeTargetMargin: number | null = null;

  if (targetMarginPct !== undefined && targetMarginPct !== null && targetMarginPct > 0) {
    safeTargetMargin = Math.min(99.9, Math.max(0, targetMarginPct));
    const targetRate = safeTargetMargin / 100;
    targetMarginSellingPrice = Number((safeNewCost / (1 - targetRate)).toFixed(2));
  }

  return {
    previousCost: safePrevCost,
    previousSellingPrice: safePrevSell,
    previousGrossProfit,
    previousMarginPct,
    previousMarkupPct,
    newCost: safeNewCost,
    recommendedSellingPrice,
    targetMarginSellingPrice,
    targetMarginPct: safeTargetMargin,
  };
}

// ==========================================
// FEATURE 7: PERFORMANCE COMPARISON AND RECOMMENDATIONS
// ==========================================

export interface PeriodFinancialMetrics {
  revenue: number;
  salesCount: number;
  grossProfit: number;
  profitMarginPct: number;
  operatingExpenses: number;
  nonOperatingExpenses: number;
  cashDiscounts: number;
  nonCashDiscounts: number;
  stockMovementAvgUnitsPerDay: number;
}

export interface RecommendationItem {
  id: string;
  type: "positive" | "warning" | "action";
  title: string;
  message: string;
}

export interface PeriodComparisonResult {
  current: PeriodFinancialMetrics;
  previous: PeriodFinancialMetrics;
  changes: {
    revenuePct: number;
    salesCountPct: number;
    grossProfitPct: number;
    profitMarginDiff: number;
    operatingExpensesPct: number;
    nonOperatingExpensesPct: number;
    cashDiscountsPct: number;
    nonCashDiscountsPct: number;
  };
  recommendations: RecommendationItem[];
}

/**
 * Calculates percentage change between two numeric values safely.
 */
function calcPctChange(curr: number, prev: number): number {
  if (prev === 0) return curr > 0 ? 100 : 0;
  return Number((((curr - prev) / prev) * 100).toFixed(1));
}

/**
 * Compares two equivalent business periods and generates 3-5 deterministic, actionable recommendations.
 */
export function comparePerformanceAndRecommend({
  current,
  previous,
  desiredImprovementPct = 15,
  contextData,
}: {
  current: PeriodFinancialMetrics;
  previous: PeriodFinancialMetrics;
  desiredImprovementPct?: number;
  contextData?: {
    fastestProduct?: string;
    slowestProduct?: string;
    costHikeProduct?: { name: string; oldCost: number; newCost: number; recommendedPrice: number };
  };
}): PeriodComparisonResult {
  const changes = {
    revenuePct: calcPctChange(current.revenue, previous.revenue),
    salesCountPct: calcPctChange(current.salesCount, previous.salesCount),
    grossProfitPct: calcPctChange(current.grossProfit, previous.grossProfit),
    profitMarginDiff: Number((current.profitMarginPct - previous.profitMarginPct).toFixed(1)),
    operatingExpensesPct: calcPctChange(current.operatingExpenses, previous.operatingExpenses),
    nonOperatingExpensesPct: calcPctChange(
      current.nonOperatingExpenses,
      previous.nonOperatingExpenses
    ),
    cashDiscountsPct: calcPctChange(current.cashDiscounts, previous.cashDiscounts),
    nonCashDiscountsPct: calcPctChange(current.nonCashDiscounts, previous.nonCashDiscounts),
  };

  const recs: RecommendationItem[] = [];

  // Rule 1: Fast moving stock opportunity
  if (contextData?.fastestProduct) {
    recs.push({
      id: "rec-fast-stock",
      type: "positive",
      title: "Selling fast",
      message: `${contextData.fastestProduct} sells fastest. Keep it in stock.`,
    });
  }

  // Rule 2: Slow stock clearance
  if (contextData?.slowestProduct) {
    recs.push({
      id: "rec-slow-stock",
      type: "warning",
      title: "Selling slow",
      message: `${contextData.slowestProduct} sells slowest. Try a small discount.`,
    });
  }

  // Rule 3: Cash or Non-Cash Discounts trend
  if (changes.cashDiscountsPct > 10 || changes.nonCashDiscountsPct > 10) {
    const higherType = changes.cashDiscountsPct >= changes.nonCashDiscountsPct ? "Cash" : "Non-cash";
    recs.push({
      id: "rec-discounts",
      type: "warning",
      title: "Discounts went up",
      message: `${higherType} discounts are higher than before.`,
    });
  }

  // Rule 4: Non-operational expenses impact
  if (current.revenue > 0 && current.nonOperatingExpenses > 0) {
    const nonOpPct = ((current.nonOperatingExpenses / current.revenue) * 100).toFixed(1);
    if (changes.nonOperatingExpensesPct > 0 || Number(nonOpPct) >= 5) {
      recs.push({
        id: "rec-non-op",
        type: "action",
        title: "Personal spending",
        message: `Family & personal is ${nonOpPct}% of sales.`,
      });
    }
  }

  // Rule 5: Price Advisory / Margin protection
  if (contextData?.costHikeProduct) {
    recs.push({
      id: "rec-price-advisory",
      type: "action",
      title: "Cost went up",
      message: `${contextData.costHikeProduct.name} now costs ₵${contextData.costHikeProduct.newCost.toFixed(2)}. Sell at ₵${contextData.costHikeProduct.recommendedPrice.toFixed(2)}.`,
    });
  } else if (changes.revenuePct < desiredImprovementPct) {
    const gap = (desiredImprovementPct - changes.revenuePct).toFixed(1);
    recs.push({
      id: "rec-improvement-target",
      type: "action",
      title: "Below target",
      message: `Sales are ${gap}% below your ${desiredImprovementPct}% target.`,
    });
  }

  // Limit to 3-5 concise recommendations
  return {
    current,
    previous,
    changes,
    recommendations: recs.slice(0, 5),
  };
}

// ==========================================
// SALES RATE (shared by restock advisory & volume prediction)
// ==========================================

export interface SalesRateResult {
  unitsSold: number;
  freeUnits: number;
  observedDays: number;
  ratePerDay: number; // units leaving stock per day (sold + free)
}

type RateSale = {
  date: string;
  createdAt?: string;
  items: Array<{ name: string; qty: number; productId?: number; freeQty?: number }>;
};

/** A rate is never worked out over fewer days than this: one busy first day says nothing about a month. */
const FEWEST_DAYS = 7;

/**
 * The selling rate of one product over the last `windowDays`, the only one there
 * is: Stock Movement, Restock Advisory and the Volume Predictor all use it. When
 * the shop's sales history is shorter than the window, the rate is spread over the
 * days it has been selling, so a new shop isn't diluted by days before it existed.
 */
export function productSalesRate(
  product: { id: number; name: string },
  sales: RateSale[],
  windowDays = 30,
  referenceDate: Date = new Date()
): SalesRateResult {
  const range = lastDaysRange(windowDays, referenceDate);
  let unitsSold = 0;
  let freeUnits = 0;
  let earliest = Infinity;
  sales.forEach(s => {
    const t = recordTime(s);
    if (t < earliest) earliest = t;
    if (!inRange(t, range)) return;
    s.items.forEach(i => {
      if (itemMatchesProduct(i, product)) {
        unitsSold += i.qty || 0;
        freeUnits += i.freeQty || 0;
      }
    });
  });
  unitsSold = Math.max(0, unitsSold);
  freeUnits = Math.max(0, freeUnits);
  const historyDays = earliest === Infinity ? 0 : Math.max(0, Math.ceil((range.end - earliest) / DAY_MS));
  const observedDays = Math.max(1, Math.min(windowDays, Math.max(FEWEST_DAYS, historyDays || windowDays)));
  return {
    unitsSold,
    freeUnits,
    observedDays,
    ratePerDay: Number(((unitsSold + freeUnits) / observedDays).toFixed(3)),
  };
}

// ==========================================
// RESTOCK ADVISORY ("what to buy next")
// ==========================================

export type RestockTier = "urgent" | "soon" | "safe" | "slow";

export interface RestockAdvice {
  productId: number;
  productName: string;
  unit: string;
  stock: number;
  min: number;
  perDay: number;
  perWeek: number;
  daysLeft: number | null;
  tier: RestockTier;
  suggestedQty: number;
  budget: number;
}

/**
 * Classifies every stocked product by how urgently it needs buying, using the
 * real selling rate. Suggested quantity covers `coverDays` of demand plus the
 * minimum level, rounded up to whole packs when the product has a pack size. It is
 * priced at what the item cost the last time. An item the shop never had, bought or
 * sold is only a name on the list: nothing says it has to be bought.
 */
export function calculateRestockAdvisory({
  products,
  sales,
  purchases = [],
  windowDays = 30,
  coverDays = 21,
  referenceDate = new Date(),
}: {
  products: Array<{ id: number; name: string; stock: number; min: number; unit?: string; buyPrice: number; type?: string; packSize?: number }>;
  sales: RateSale[];
  /** The newest first. */
  purchases?: Array<Pick<Purchase, "items">>;
  windowDays?: number;
  coverDays?: number;
  referenceDate?: Date;
}): RestockAdvice[] {
  return products
    .filter(p => p.type !== "service")
    .map(p => {
      const { ratePerDay } = productSalesRate(p, sales, windowDays, referenceDate);
      const stock = Math.max(0, p.stock);
      const daysLeft = ratePerDay > 0 ? Math.round(stock / ratePerDay) : null;
      const inUse =
        stock > 0 ||
        ratePerDay > 0 ||
        purchases.some(o => o.items.some(l => (l.productId === undefined ? sameName(l.product, p.name) : l.productId === p.id))) ||
        sales.some(s => s.items.some(i => itemMatchesProduct(i, p)));

      let tier: RestockTier;
      if (!inUse) tier = "slow";
      else if (stock <= 0 || stock <= p.min || (daysLeft !== null && daysLeft <= 3)) tier = "urgent";
      else if (stock <= p.min * 1.5 || (daysLeft !== null && daysLeft <= 7)) tier = "soon";
      else if (daysLeft === null || daysLeft > 45) tier = "slow";
      else tier = "safe";

      let suggestedQty = 0;
      if (tier === "urgent" || tier === "soon") {
        const target = Math.max(p.min * 2, ratePerDay * coverDays + p.min);
        suggestedQty = Math.max(1, Math.ceil(target - stock));
        const pack = Math.max(1, Math.round(p.packSize || 1));
        if (pack > 1) suggestedQty = Math.ceil(suggestedQty / pack) * pack;
      }

      return {
        productId: p.id,
        productName: p.name,
        unit: p.unit || "pcs",
        stock,
        min: p.min,
        perDay: Number(ratePerDay.toFixed(2)),
        perWeek: Number((ratePerDay * 7).toFixed(1)),
        daysLeft,
        tier,
        suggestedQty,
        budget: Number((suggestedQty * Number(Math.max(0, lastCost(p, p.buyPrice, purchases)).toFixed(2))).toFixed(2)),
      };
    });
}

// ==========================================
// FEATURE 2 (extended): BUYING SCENARIOS AT THE WHOLESALER
// ==========================================

export interface VolumeScenarioInput {
  productName: string;
  packs: number; // what the trader buys, e.g. cartons
  unitsPerPack: number; // e.g. 48 tins per carton
  costPerPack: number; // wholesaler price per pack
  sellPricePerUnit: number; // shop selling price per unit
  ratePerDay: number | null; // historical units/day; null when unknown
}

export type VolumeRisk = "low" | "medium" | "high" | "unknown";

export interface VolumeScenarioResult extends VolumeScenarioInput {
  units: number;
  unitCost: number;
  totalInvestment: number;
  expectedRevenue: number;
  expectedGrossProfit: number;
  marginPct: number;
  sellOutDays: number | null;
  unitsSoldInHorizon: number;
  revenueInHorizon: number;
  profitInHorizon: number;
  leftoverUnits: number;
  capitalTiedAtHorizon: number;
  roiPctInHorizon: number;
  cashSharePct: number | null; // investment as % of cash on hand
  risk: VolumeRisk;
}

/**
 * What buying `packs` of an item does to the business over `horizonDays`:
 * cash out today, what sells (and earns) inside the horizon at the real selling
 * rate, and how much money is still sitting on the shelf at the end.
 */
export function predictVolumeScenario(
  input: VolumeScenarioInput,
  { horizonDays, cashAvailable }: { horizonDays: number; cashAvailable?: number }
): VolumeScenarioResult {
  const packs = Math.max(0, input.packs);
  const unitsPerPack = Math.max(1, input.unitsPerPack);
  const costPerPack = Math.max(0, input.costPerPack);
  const price = Math.max(0, input.sellPricePerUnit);
  const horizon = Math.max(1, Math.round(horizonDays));

  const units = packs * unitsPerPack;
  const unitCost = costPerPack / unitsPerPack;
  const totalInvestment = Number((packs * costPerPack).toFixed(2));
  const expectedRevenue = Number((units * price).toFixed(2));
  const expectedGrossProfit = Number((expectedRevenue - totalInvestment).toFixed(2));
  const marginPct = expectedRevenue > 0 ? Number(((expectedGrossProfit / expectedRevenue) * 100).toFixed(1)) : 0;

  const rate = input.ratePerDay && input.ratePerDay > 0 ? input.ratePerDay : null;
  const sellOutDays = rate && units > 0 ? Math.max(1, Math.ceil(units / rate)) : null;
  const unitsSoldInHorizon = rate ? Math.min(units, rate * horizon) : 0;
  const revenueInHorizon = Number((unitsSoldInHorizon * price).toFixed(2));
  const profitInHorizon = Number((unitsSoldInHorizon * (price - unitCost)).toFixed(2));
  const leftoverUnits = Number((units - unitsSoldInHorizon).toFixed(1));
  const capitalTiedAtHorizon = Number((leftoverUnits * unitCost).toFixed(2));
  const roiPctInHorizon = totalInvestment > 0 ? Number(((profitInHorizon / totalInvestment) * 100).toFixed(1)) : 0;
  const cashSharePct =
    cashAvailable !== undefined && cashAvailable > 0 ? Number(((totalInvestment / cashAvailable) * 100).toFixed(1)) : null;

  let risk: VolumeRisk = "unknown";
  if (sellOutDays !== null) risk = sellOutDays <= horizon ? "low" : sellOutDays <= horizon * 2 ? "medium" : "high";

  return {
    ...input,
    packs,
    unitsPerPack,
    costPerPack,
    sellPricePerUnit: price,
    units,
    unitCost: Number(unitCost.toFixed(2)),
    totalInvestment,
    expectedRevenue,
    expectedGrossProfit,
    marginPct,
    sellOutDays,
    unitsSoldInHorizon: Number(unitsSoldInHorizon.toFixed(1)),
    revenueInHorizon,
    profitInHorizon,
    leftoverUnits,
    capitalTiedAtHorizon,
    roiPctInHorizon,
    cashSharePct,
    risk,
  };
}

// ==========================================
// FEATURES 3 & 4 (extended): DISCOUNT LEDGERS BY PERIOD
// ==========================================

type DiscountSale = {
  id: string;
  invoiceNo: string;
  date: string;
  createdAt?: string;
  customer: string;
  subtotal: number;
  grandTotal: number;
  discount: number;
  cashDiscount?: number;
  priceReduction?: number;
  /** Goods that came back: the sale they came from. */
  returnOf?: string;
  items: Array<{
    name: string;
    productId?: number;
    qty: number;
    price: number;
    originalPrice?: number;
    buyPrice?: number;
    freeQty?: number;
    freeItemValue?: number;
    line?: number;
  }>;
};

export interface CashDiscountEntry {
  saleId: string;
  invoiceNo: string;
  date: string;
  time: number;
  customer: string;
  checkoutDiscount: number; // amount knocked off the bill total
  priceReduction: number; // haggled unit prices below the list price
  discountValue: number; // both together
  originalAmount: number; // what the bill would have been at list prices
  finalAmount: number;
  discountPercentage: number;
}

/** Price reductions agreed per item ("haggling"), measured against the list price. */
export function saleHaggleReduction(sale: Pick<DiscountSale, "items">): number {
  return Number(
    sale.items
      .reduce((s, i) => s + Math.max(0, ((i.originalPrice ?? i.price) - i.price) * (i.qty || 0)), 0)
      .toFixed(2)
  );
}

/**
 * How far a sale was let go under its list prices (`off`), and under what the
 * goods had cost (`underCost`): on one of its lines, or on the bill as a whole.
 */
export function priceCuts(sale: Pick<DiscountSale, "items"> & { discount?: number }): { list: number; off: number; underCost: number } {
  const lines = sale.items.map(i => ({
    list: (i.originalPrice ?? i.price) * (i.qty || 0),
    got: i.price * (i.qty || 0),
    cost: (i.buyPrice || 0) * ((i.qty || 0) + (i.freeQty || 0)),
  }));
  const sum = (of: (l: (typeof lines)[number]) => number) => lines.reduce((n, l) => n + of(l), 0);
  const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const discount = sale.discount || 0;
  return {
    list: cents(sum(l => l.list)),
    off: cents(sum(l => Math.max(0, l.list - l.got)) + discount),
    underCost: cents(Math.max(sum(l => Math.max(0, l.cost - l.got)), sum(l => l.cost - l.got) + discount, 0)),
  };
}

/** Returned goods take their discount with them: the returns of each sale, by its id. */
function returnsBySale(sales: DiscountSale[]): Map<string, DiscountSale[]> {
  const bySale = new Map<string, DiscountSale[]>();
  sales.forEach(s => {
    if (s.returnOf) bySale.set(s.returnOf, [...(bySale.get(s.returnOf) || []), s]);
  });
  return bySale;
}

export function collectCashDiscounts(sales: DiscountSale[], range?: DateRange | null): CashDiscountEntry[] {
  const returned = returnsBySale(sales);
  return sales
    .filter(s => !s.returnOf)
    .map(s => {
      const time = recordTime(s);
      const back = returned.get(s.id) || [];
      const net = (n: number) => Math.max(0, Number(n.toFixed(2)));
      const checkoutDiscount = net(back.reduce((sum, r) => sum + (r.cashDiscount ?? r.discount ?? 0), s.cashDiscount ?? s.discount ?? 0));
      const priceReduction = net(back.reduce((sum, r) => sum + (r.priceReduction || 0), saleHaggleReduction(s)));
      const discountValue = Number((checkoutDiscount + priceReduction).toFixed(2));
      const originalAmount = Number((s.subtotal + priceReduction).toFixed(2));
      return {
        saleId: s.id,
        invoiceNo: s.invoiceNo,
        date: s.date,
        time,
        customer: s.customer,
        checkoutDiscount,
        priceReduction,
        discountValue,
        originalAmount,
        finalAmount: s.grandTotal,
        discountPercentage: originalAmount > 0 ? Number(((discountValue / originalAmount) * 100).toFixed(1)) : 0,
      };
    })
    .filter(d => d.discountValue > 0 && inRange(d.time, range));
}

export interface NonCashDiscountEntry {
  saleId: string;
  invoiceNo: string;
  date: string;
  time: number;
  customer: string;
  productName: string;
  paidQuantity: number;
  freeQuantity: number;
  unitValue: number; // selling price of one free unit
  unitCost: number; // what one free unit cost the shop
  totalDiscountValue: number; // selling value given away
  totalCostValue: number; // money actually lost at cost
}

export function collectNonCashDiscounts(sales: DiscountSale[], range?: DateRange | null): NonCashDiscountEntry[] {
  const list: NonCashDiscountEntry[] = [];
  const returned = returnsBySale(sales);
  sales.forEach(s => {
    const time = recordTime(s);
    if (s.returnOf || !inRange(time, range)) return;
    const back = (returned.get(s.id) || []).flatMap(r => r.items);
    s.items.forEach((i, line) => {
      const free = back.filter(r => r.line === line).reduce((sum, r) => sum + (r.freeQty || 0), i.freeQty || 0);
      if (free <= 0) return;
      const unitValue = i.freeItemValue || i.originalPrice || i.price;
      const unitCost = i.buyPrice ?? unitValue;
      list.push({
        saleId: s.id,
        invoiceNo: s.invoiceNo,
        date: s.date,
        time,
        customer: s.customer,
        productName: i.name,
        paidQuantity: i.qty,
        freeQuantity: free,
        unitValue,
        unitCost,
        totalDiscountValue: calculateNonCashDiscountValue(free, unitValue),
        totalCostValue: calculateNonCashDiscountValue(free, unitCost),
      });
    });
  });
  return list;
}

export interface DailyDiscountPoint {
  dayStart: number;
  label: string;
  cash: number;
  nonCash: number;
}

/** Per-day totals of cash and free-item discounts for the last `days` days. */
export function dailyDiscountSeries(sales: DiscountSale[], days = 7, referenceDate: Date = new Date()): DailyDiscountPoint[] {
  const today = startOfDay(referenceDate).getTime();
  const points: DailyDiscountPoint[] = [];
  for (let k = days - 1; k >= 0; k--) {
    const dayStart = today - k * DAY_MS;
    const range = { start: dayStart, end: dayStart + DAY_MS };
    const cash = collectCashDiscounts(sales, range).reduce((s, d) => s + d.discountValue, 0);
    const nonCash = collectNonCashDiscounts(sales, range).reduce((s, d) => s + d.totalDiscountValue, 0);
    points.push({
      dayStart,
      label: new Date(dayStart).toLocaleDateString("en-US", { weekday: "short", day: "numeric" }),
      cash: Number(cash.toFixed(2)),
      nonCash: Number(nonCash.toFixed(2)),
    });
  }
  return points;
}

export interface ThresholdStatus {
  total: number;
  limit: number;
  pct: number;
  reached: boolean;
  approaching: boolean; // ≥ 80% but not yet reached
}

export function evaluateThreshold(total: number, limit: number): ThresholdStatus {
  const safeLimit = Math.max(1, limit || 0);
  const pct = Number(Math.min(999, (total / safeLimit) * 100).toFixed(1));
  return {
    total: Number(total.toFixed(2)),
    limit: safeLimit,
    pct,
    reached: total >= safeLimit,
    approaching: total < safeLimit && total >= safeLimit * 0.8,
  };
}

// ==========================================
// FEATURE 5 (extended): PERSONAL / FAMILY SPENDING HELPERS
// ==========================================

export function isNonOperationalExpense(e: { type?: string; category?: string }): boolean {
  return (
    e.type === "non-operational" ||
    NON_OPERATIONAL_CATEGORIES.some(cat => cat.toLowerCase() === (e.category || "").toLowerCase())
  );
}

// ==========================================
// FEATURE 6 (extended): MARGIN HISTORY PER PRODUCT
// ==========================================

export interface MarginHistory {
  samples: number;
  lowestPct: number | null;
  highestPct: number | null;
  averagePct: number | null;
  lastPct: number | null;
}

/**
 * Margins actually achieved on past sales of a product (price vs. its cost at the time).
 * Pass `excludeCost` to look only at sales made before the current cost — otherwise sales
 * already priced on the new, higher cost would drag the "lowest margin" down to today's.
 */
export function productMarginHistory(
  product: { id: number; name: string },
  sales: Array<{ date: string; createdAt?: string; returnOf?: string; items: Array<{ name: string; productId?: number; price: number; buyPrice?: number }> }>,
  opts: { excludeCost?: number } = {}
): MarginHistory {
  const points: Array<{ t: number; pct: number }> = [];
  sales.forEach(s => {
    if (s.returnOf) return;
    s.items.forEach(i => {
      if (!itemMatchesProduct(i, product)) return;
      if (!i.buyPrice || i.buyPrice <= 0 || i.price <= 0) return;
      if (opts.excludeCost !== undefined && Math.abs(i.buyPrice - opts.excludeCost) < 0.005) return;
      points.push({ t: recordTime(s), pct: ((i.price - i.buyPrice) / i.price) * 100 });
    });
  });
  if (points.length === 0) return { samples: 0, lowestPct: null, highestPct: null, averagePct: null, lastPct: null };
  const pcts = points.map(p => p.pct);
  const last = points.reduce((a, b) => ((b.t || 0) > (a.t || 0) ? b : a));
  const r = (n: number) => Number(n.toFixed(1));
  return {
    samples: points.length,
    lowestPct: r(Math.min(...pcts)),
    highestPct: r(Math.max(...pcts)),
    averagePct: r(pcts.reduce((s, x) => s + x, 0) / pcts.length),
    lastPct: r(last.pct),
  };
}

/** Selling price that gives `marginPct` on `cost` (margin = profit ÷ price). */
export function priceForMargin(cost: number, marginPct: number): number {
  const m = Math.min(99.9, Math.max(0, marginPct));
  return Number((Math.max(0, cost) / (1 - m / 100)).toFixed(2));
}

// ==========================================
// FEATURE 7 (extended): REAL PERIOD METRICS & IMPROVEMENT PLAN
// ==========================================

export type ComparisonPreset = "month" | "30days" | "quarter" | "year";

export interface PeriodPair {
  current: DateRange & { label: string };
  previous: DateRange & { label: string };
}

/**
 * Two equal, back-to-back periods. "This month" is compared with the same
 * number of days at the start of last month, so a half-finished month isn't
 * judged against a full one.
 */
export function comparisonRanges(preset: ComparisonPreset, referenceDate: Date = new Date()): PeriodPair {
  const fmt = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const label = (r: DateRange) => `${fmt(r.start)} – ${fmt(r.end - 1)}`;
  const tomorrow = startOfDay(referenceDate).getTime() + DAY_MS;

  let current: DateRange;
  let previous: DateRange;
  if (preset === "month") {
    const curStart = startOfMonth(referenceDate);
    current = { start: curStart.getTime(), end: tomorrow };
    const prevStart = new Date(curStart.getFullYear(), curStart.getMonth() - 1, 1).getTime();
    const daysSoFar = Math.round((tomorrow - curStart.getTime()) / DAY_MS);
    previous = { start: prevStart, end: Math.min(curStart.getTime(), prevStart + daysSoFar * DAY_MS) };
  } else if (preset === "year") {
    const curStart = new Date(referenceDate.getFullYear(), 0, 1).getTime();
    current = { start: curStart, end: tomorrow };
    const prevStart = new Date(referenceDate.getFullYear() - 1, 0, 1).getTime();
    previous = { start: prevStart, end: prevStart + (tomorrow - curStart) };
  } else {
    const days = preset === "quarter" ? 90 : 30;
    current = { start: tomorrow - days * DAY_MS, end: tomorrow };
    previous = { start: tomorrow - 2 * days * DAY_MS, end: tomorrow - days * DAY_MS };
  }
  return { current: { ...current, label: label(current) }, previous: { ...previous, label: label(previous) } };
}

/**
 * The last `count` months (or years) up to today, compared with the same
 * length of time just before it — e.g. last 6 months vs the 6 months before.
 */
export function customComparisonRanges(count: number, unit: "months" | "years", referenceDate: Date = new Date()): PeriodPair {
  const fmt = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const label = (r: DateRange) => `${fmt(r.start)} – ${fmt(r.end - 1)}`;
  const n = Math.max(1, Math.min(unit === "years" ? 10 : 60, Math.round(count) || 1));
  const months = unit === "years" ? n * 12 : n;
  const today = startOfDay(referenceDate);
  const tomorrow = today.getTime() + DAY_MS;
  const back = (m: number) => new Date(today.getFullYear(), today.getMonth() - m, today.getDate() + 1).getTime();
  const current = { start: back(months), end: tomorrow };
  const previous = { start: back(months * 2), end: current.start };
  return { current: { ...current, label: label(current) }, previous: { ...previous, label: label(previous) } };
}

export interface PeriodMetricsDetail extends PeriodFinancialMetrics {
  netProfit: number;
  unitsSold: number;
  averageBasket: number;
  days: number;
}

type MetricsSale = DiscountSale & { nonCashDiscount?: number; cogs?: number; tax?: { total: number } | null };

export function computePeriodMetrics({
  sales,
  expenses,
  range,
}: {
  sales: MetricsSale[];
  expenses: Array<{ amount: number; date: string; createdAt?: string; type?: string; category?: string }>;
  range: DateRange;
}): PeriodMetricsDetail {
  const inPeriod = sales.filter(s => inRange(recordTime(s), range));
  const salesCount = inPeriod.filter(s => !s.returnOf).length;
  const revenue = inPeriod.reduce((s, x) => s + x.grandTotal, 0);
  const cogs = inPeriod.reduce((s, x) => s + saleCost(x), 0);
  // VAT inside the totals belongs to GRA, so it is not profit
  const grossProfit = revenue - inPeriod.reduce((s, x) => s + saleVat(x), 0) - cogs;
  const periodExpenses = expenses.filter(e => inRange(recordTime(e), range));
  const nonOperatingExpenses = periodExpenses.filter(isNonOperationalExpense).reduce((s, e) => s + e.amount, 0);
  const operatingExpenses = periodExpenses.filter(e => !isNonOperationalExpense(e)).reduce((s, e) => s + e.amount, 0);
  const cashDiscounts = collectCashDiscounts(inPeriod, range).reduce((s, d) => s + d.discountValue, 0);
  const nonCashDiscounts = collectNonCashDiscounts(inPeriod, range).reduce((s, d) => s + d.totalDiscountValue, 0);
  const unitsSold = inPeriod.reduce((s, x) => s + x.items.reduce((u, i) => u + i.qty, 0), 0);
  const days = Math.max(1, Math.round((range.end - range.start) / DAY_MS));
  const r2 = (n: number) => Number(n.toFixed(2));

  return {
    revenue: r2(revenue),
    salesCount,
    grossProfit: r2(grossProfit),
    profitMarginPct: revenue > 0 ? Number(((grossProfit / revenue) * 100).toFixed(1)) : 0,
    operatingExpenses: r2(operatingExpenses),
    nonOperatingExpenses: r2(nonOperatingExpenses),
    cashDiscounts: r2(cashDiscounts),
    nonCashDiscounts: r2(nonCashDiscounts),
    stockMovementAvgUnitsPerDay: Number((unitsSold / days).toFixed(1)),
    netProfit: r2(grossProfit - operatingExpenses),
    unitsSold,
    averageBasket: salesCount > 0 ? r2(revenue / salesCount) : 0,
    days,
  };
}

export type ImprovementMetric = "netProfit" | "grossProfit" | "revenue";

export interface ImprovementLever {
  id: string;
  title: string;
  detail: string;
  amount: number; // estimated ₵ contribution to the chosen metric over one period
}

export interface ImprovementPlan {
  metric: ImprovementMetric;
  baseline: number;
  target: number;
  gap: number;
  levers: ImprovementLever[];
  coveredAmount: number;
  coveragePct: number;
}

/**
 * Turns "improve X by N% over an equal period" into concrete, costed actions
 * built only from the shop's own numbers: sell more of the items that already
 * move, recover margin lost to cost rises, give away less, and free cash stuck
 * in slow stock.
 */
export function buildImprovementPlan({
  metric,
  targetPct,
  current,
  products,
  sales,
  range,
  referenceDate = new Date(),
}: {
  metric: ImprovementMetric;
  targetPct: number;
  current: PeriodMetricsDetail;
  products: Array<{ id: number; name: string; buyPrice: number; sellPrice: number; stock: number; min: number; unit?: string; type?: string }>;
  sales: MetricsSale[];
  range: DateRange;
  referenceDate?: Date;
}): ImprovementPlan {
  const baseline = metric === "revenue" ? current.revenue : metric === "grossProfit" ? current.grossProfit : current.netProfit;
  const pct = Math.max(0, targetPct);
  // A loss improves by shrinking it: −₵1,000 at +15% → −₵850.
  const target = Number((baseline + Math.abs(baseline) * (pct / 100)).toFixed(2));
  const gap = Number(Math.max(0, target - baseline).toFixed(2));
  const levers: ImprovementLever[] = [];
  const periodDays = current.days;
  const money = (n: number) => `₵${Math.round(n).toLocaleString("en-US")}`;

  // 1. Sell more of what already sells (top items by gross profit in the period)
  const perProduct = products
    .filter(p => p.type !== "service")
    .map(p => {
      let units = 0;
      let profit = 0;
      let revenue = 0;
      sales.forEach(s => {
        if (!inRange(recordTime(s), range)) return;
        s.items.forEach(i => {
          if (!itemMatchesProduct(i, p)) return;
          units += i.qty;
          revenue += i.price * i.qty;
          profit += (i.price - (i.buyPrice ?? p.buyPrice)) * i.qty;
        });
      });
      return { p, units, profit, revenue, unitProfit: units > 0 ? profit / units : p.sellPrice - p.buyPrice };
    })
    .filter(x => x.units > 0)
    .sort((a, b) => b.profit - a.profit);

  if (gap > 0 && perProduct.length > 0) {
    const top = perProduct.slice(0, 3);
    const share = gap * 0.5; // aim to cover half the gap from volume
    const per = share / top.length;
    top.forEach(t => {
      const perUnitGain = metric === "revenue" ? t.p.sellPrice : Math.max(0.01, t.unitProfit);
      const extraUnits = Math.ceil(per / perUnitGain);
      const perWeek = Math.ceil((extraUnits / periodDays) * 7);
      levers.push({
        id: `volume-${t.p.id}`,
        title: `Sell ${perWeek} more ${t.p.name} a week`,
        detail: `Sold ${t.units}, ${money(t.unitProfit)} profit each`,
        amount: Number((extraUnits * perUnitGain).toFixed(2)),
      });
    });
  }

  // 2. Recover margin lost to cost rises (current cost above what past sales were priced for)
  if (metric !== "revenue") {
    perProduct.forEach(t => {
      const hist = productMarginHistory(t.p, sales, { excludeCost: t.p.buyPrice });
      if (hist.highestPct === null || t.revenue <= 0) return;
      const currentPct = t.p.sellPrice > 0 ? ((t.p.sellPrice - t.p.buyPrice) / t.p.sellPrice) * 100 : 0;
      if (hist.averagePct !== null && currentPct + 1 < hist.averagePct) {
        const fairPrice = priceForMargin(t.p.buyPrice, hist.averagePct);
        const gain = Math.max(0, (fairPrice - t.p.sellPrice) * t.units);
        if (gain > 0) {
          levers.push({
            id: `price-${t.p.id}`,
            title: `Raise ${t.p.name} to ${money(fairPrice)}`,
            detail: `Cost now ${money(t.p.buyPrice)}, profit ${currentPct.toFixed(1)}% (usually ${hist.averagePct.toFixed(1)}%)`,
            amount: Number(gain.toFixed(2)),
          });
        }
      }
    });
  }

  // 3. Give away less: halve cash discounts and free extras
  const discountTotal = current.cashDiscounts + current.nonCashDiscounts;
  if (discountTotal > 0) {
    levers.push({
      id: "discounts",
      title: "Halve discounts and free extras",
      detail: `Cash ${money(current.cashDiscounts)}, free items ${money(current.nonCashDiscounts)}`,
      amount: Number((discountTotal / 2).toFixed(2)),
    });
  }

  // 4. Free cash stuck in slow stock (not profit, but money to reinvest)
  const restock = calculateRestockAdvisory({ products, sales, referenceDate });
  const slowValue = restock
    .filter(r => r.tier === "slow")
    .reduce((s, r) => {
      const p = products.find(x => x.id === r.productId);
      return s + (p ? Math.max(0, r.stock - r.min) * p.buyPrice : 0);
    }, 0);
  if (slowValue > 0 && metric !== "revenue") {
    const recovered = slowValue * 0.25 * 0.1; // clear a quarter; reinvested at ~10% margin
    levers.push({
      id: "slow-stock",
      title: "Clear slow stock",
      detail: `${money(slowValue)} stuck in slow items`,
      amount: Number(recovered.toFixed(2)),
    });
  }

  const coveredAmount = Number(levers.reduce((s, l) => s + l.amount, 0).toFixed(2));
  return {
    metric,
    baseline: Number(baseline.toFixed(2)),
    target,
    gap,
    levers,
    coveredAmount,
    coveragePct: gap > 0 ? Number(Math.min(100, (coveredAmount / gap) * 100).toFixed(0)) : 100,
  };
}
