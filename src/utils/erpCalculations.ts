/**
 * HAID ERP Central Financial & Business Calculations Engine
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

// ==========================================
// FEATURE 1: RATES OF STOCK MOVEMENT
// ==========================================

export type StockMovementStatus = "Fast Moving" | "Normal" | "Slow Moving" | "No Movement";

export interface StockMovementItem {
  productId: number;
  productName: string;
  productNameBn?: string;
  currentStock: number;
  unit: string;
  quantitySold: number;
  periodDays: number;
  avgUnitsPerDay: number;
  avgUnitsPerWeek: number;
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
  }>;
  sales: Array<{
    date: string;
    items: Array<{
      name: string;
      qty: number;
      price?: number;
    }>;
  }>;
  periodDays: number;
  referenceDate?: Date;
}

/**
 * Calculates stock movement rates across all inventory items within a selected period.
 */
export function calculateStockMovements({
  products,
  sales,
  periodDays,
  referenceDate = new Date(),
}: CalculateStockMovementParams): StockMovementItem[] {
  const safePeriodDays = Math.max(1, Math.round(periodDays));
  const cutoffTime = referenceDate.getTime() - safePeriodDays * 24 * 60 * 60 * 1000;

  // Filter sales within the period window
  const salesInWindow = sales.filter(s => {
    const saleTime = new Date(s.date).getTime();
    if (isNaN(saleTime)) return true; // fallback if unparseable
    return saleTime >= cutoffTime;
  });

  return products.map(product => {
    let quantitySold = 0;
    let latestSaleTime = 0;
    let latestSaleDateStr: string | null = null;

    salesInWindow.forEach(sale => {
      const item = sale.items.find(i => i.name.toLowerCase() === product.name.toLowerCase());
      if (item && item.qty > 0) {
        quantitySold += item.qty;
        const time = new Date(sale.date).getTime();
        if (!isNaN(time) && time > latestSaleTime) {
          latestSaleTime = time;
          latestSaleDateStr = sale.date;
        } else if (!latestSaleDateStr) {
          latestSaleDateStr = sale.date;
        }
      }
    });

    const avgUnitsPerDay = Number((quantitySold / safePeriodDays).toFixed(2));
    const avgUnitsPerWeek = Number((avgUnitsPerDay * 7).toFixed(2));

    let estimatedStockDurationDays: number | null = null;
    let status: StockMovementStatus = "No Movement";

    if (quantitySold === 0) {
      status = "No Movement";
      estimatedStockDurationDays = null;
    } else if (avgUnitsPerDay > 0) {
      estimatedStockDurationDays = Math.round(product.stock / avgUnitsPerDay);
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
      periodDays: safePeriodDays,
      avgUnitsPerDay,
      avgUnitsPerWeek,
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
      title: "Fast Stock Movement",
      message: `${contextData.fastestProduct} is selling faster than your average product. Ensure adequate inventory to prevent stockouts.`,
    });
  }

  // Rule 2: Slow stock clearance
  if (contextData?.slowestProduct) {
    recs.push({
      id: "rec-slow-stock",
      type: "warning",
      title: "Slow Stock Capital Lock",
      message: `${contextData.slowestProduct} has slow stock movement. Consider a promotion to free up working capital.`,
    });
  }

  // Rule 3: Cash or Non-Cash Discounts trend
  if (changes.cashDiscountsPct > 10 || changes.nonCashDiscountsPct > 10) {
    const higherType = changes.cashDiscountsPct >= changes.nonCashDiscountsPct ? "Cash" : "Non-cash";
    recs.push({
      id: "rec-discounts",
      type: "warning",
      title: "Increased Discounts",
      message: `${higherType} discounts increased compared with the previous period. Monitor margins on discounted bills.`,
    });
  }

  // Rule 4: Non-operational expenses impact
  if (current.revenue > 0 && current.nonOperatingExpenses > 0) {
    const nonOpPct = ((current.nonOperatingExpenses / current.revenue) * 100).toFixed(1);
    if (changes.nonOperatingExpensesPct > 0 || Number(nonOpPct) >= 5) {
      recs.push({
        id: "rec-non-op",
        type: "action",
        title: "Non-Operational Outflow",
        message: `Non-operational expenses represent ${nonOpPct}% of revenue this period. Balance personal withdrawals with business cashflow.`,
      });
    }
  }

  // Rule 5: Price Advisory / Margin protection
  if (contextData?.costHikeProduct) {
    recs.push({
      id: "rec-price-advisory",
      type: "action",
      title: "Sale Price Advisory",
      message: `${contextData.costHikeProduct.name} acquisition cost rose to ₵${contextData.costHikeProduct.newCost}. A selling price of ₵${contextData.costHikeProduct.recommendedPrice} preserves your previous margin.`,
    });
  } else if (changes.revenuePct < desiredImprovementPct) {
    const gap = (desiredImprovementPct - changes.revenuePct).toFixed(1);
    recs.push({
      id: "rec-improvement-target",
      type: "action",
      title: "Improvement Target Gap",
      message: `Revenue is ${gap}% below your ${desiredImprovementPct}% improvement target. Focus on high-velocity staples and minimizing discounts.`,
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
