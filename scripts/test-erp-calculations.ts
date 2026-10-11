/**
 * Test Suite for HAID ERP Financial & Business Calculations
 * Validates all 7 features and important edge cases.
 */

import {
  calculateStockMovements,
  calculateVolumePrediction,
  calculateNonCashDiscountValue,
  summarizeNonCashDiscounts,
  calculateCashDiscount,
  summarizeCashDiscounts,
  summarizeNonOperationalExpenses,
  calculateSalePriceAdvisory,
  comparePerformanceAndRecommend,
} from "../src/utils/erpCalculations.ts";

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, details?: any) {
  if (condition) {
    passed++;
    console.log(`  ✓ PASS: ${testName}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${testName}`, details ? details : "");
  }
}

console.log("\n=== 1. TEST: RATES OF STOCK MOVEMENT ===");

const sampleProducts = [
  { id: 1, name: "Ideal Milk", stock: 20, min: 10, unit: "tins" },
  { id: 2, name: "Frytol Oil", stock: 50, min: 15, unit: "bottles" },
  { id: 3, name: "Stagnant Item", stock: 15, min: 5, unit: "boxes" },
  { id: 4, name: "Zero Stock Item", stock: 0, min: 5, unit: "pcs" },
];

const now = new Date("2026-10-10T12:00:00Z");
const sampleSales = [
  // 50 tins of milk sold over 10 days
  { date: "2026-10-08", items: [{ name: "Ideal Milk", qty: 30 }] },
  { date: "2026-10-05", items: [{ name: "Ideal Milk", qty: 20 }] },
  // 5 bottles of oil sold
  { date: "2026-10-02", items: [{ name: "Frytol Oil", qty: 5 }] },
  // Stagnant item has zero sales
];

const movements = calculateStockMovements({
  products: sampleProducts,
  sales: sampleSales,
  periodDays: 10,
  referenceDate: now,
});

const milkMove = movements.find(m => m.productName === "Ideal Milk")!;
assert(milkMove.quantitySold === 50, "Quantity sold calculated correctly for milk (50)");
assert(milkMove.avgUnitsPerDay === 5, "Average daily units = 50 / 10 = 5");
assert(milkMove.avgUnitsPerWeek === 35, "Average weekly units = 5 * 7 = 35");
assert(milkMove.estimatedStockDurationDays === 4, "Estimated stock duration = 20 / 5 = 4 days");
assert(milkMove.status === "Fast Moving", "Fast moving status for 4 days runway (<= 10)");

const stagnantMove = movements.find(m => m.productName === "Stagnant Item")!;
assert(stagnantMove.quantitySold === 0, "Zero quantity sold for stagnant item");
assert(stagnantMove.status === "No Movement", "No movement status when zero sales");
assert(stagnantMove.estimatedStockDurationDays === null, "Null runway when no sales");

const zeroStockMove = movements.find(m => m.productName === "Zero Stock Item")!;
assert(zeroStockMove.currentStock === 0, "Handles zero stock gracefully");

console.log("\n=== 2. TEST: STOCK VOLUME PREDICTION ===");

// Example from prompt: Milk - 5 cartons, Cost: 120, Selling Price: 150
const volPred = calculateVolumePrediction({
  quantity: 5,
  unitCost: 120,
  expectedSellingPrice: 150,
  historicalUnitsSold: 30,
  historyDaysObserved: 30, // 1 carton per day
});

assert(volPred.totalInvestment === 600, "Total investment = 5 * 120 = 600");
assert(volPred.expectedRevenue === 750, "Expected revenue = 5 * 150 = 750");
assert(volPred.expectedGrossProfit === 150, "Expected gross profit = 750 - 600 = 150");
assert(volPred.expectedMarginPct === 20.0, "Expected margin = (150 / 750) * 100 = 20.0%");
assert(volPred.historicalSalesRatePerDay === 1.0, "Historical sales rate = 30 / 30 = 1.0/day");
assert(volPred.estimatedSellThroughDays === 5, "Estimated sell through = 5 / 1.0 = 5 days");
assert(volPred.hasEnoughHistory === true, "Has enough history flag is true");

// Edge case: Missing / insufficient history
const volPredNoHist = calculateVolumePrediction({
  quantity: 10,
  unitCost: 50,
  expectedSellingPrice: 70,
  historicalUnitsSold: 0,
  historyDaysObserved: 1,
});
assert(volPredNoHist.hasEnoughHistory === false, "Recognizes insufficient sales history");
assert(volPredNoHist.estimatedSellThroughDays === null, "Sell through is null when no history");

// Edge case: Negative / zero inputs
const volPredNegative = calculateVolumePrediction({
  quantity: -5,
  unitCost: -10,
  expectedSellingPrice: -20,
  historicalUnitsSold: 0,
  historyDaysObserved: 0,
});
assert(volPredNegative.quantity === 0 && volPredNegative.totalInvestment === 0, "Clamps negative inputs to 0");

console.log("\n=== 3. TEST: NON-CASH DISCOUNT ESTIMATION ===");

// Example from prompt: Buy 12 tomatoes, give 2 free extra, unit value GHS 2 -> GHS 4
const freeVal = calculateNonCashDiscountValue(2, 2);
assert(freeVal === 4.0, "Non-cash discount value for 2 free units at GHS 2 is GHS 4");

const nonCashItems = [
  { freeQuantity: 2, totalDiscountValue: 4 },
  { freeQuantity: 10, totalDiscountValue: 120 },
  { freeQuantity: 20, totalDiscountValue: 400 },
];

const nonCashSummary = summarizeNonCashDiscounts(nonCashItems, 500);
assert(nonCashSummary.totalValue === 524, "Total non-cash discount value is 524");
assert(nonCashSummary.totalFreeUnits === 32, "Total free units is 32");
assert(nonCashSummary.isThresholdReached === true, "Flags threshold reached when total 524 >= 500");

console.log("\n=== 4. TEST: CASH DISCOUNT ESTIMATION ===");

// Example from prompt: Original 100, Final 95, Discount 5 (5%)
const cashDiscountRes = calculateCashDiscount(100, 5);
assert(cashDiscountRes.discountValue === 5, "Cash discount value = 5");
assert(cashDiscountRes.finalAmount === 95, "Final amount = 95");
assert(cashDiscountRes.discountPercentage === 5.0, "Discount percentage = 5.0%");

// Edge case: Discount exceeding original sale value
const excessDiscount = calculateCashDiscount(80, 150);
assert(excessDiscount.discountValue === 80, "Discount clamped to 80 (cannot exceed original amount)");
assert(excessDiscount.finalAmount === 0, "Final amount cannot be negative");

const cashDiscountsList = [
  { originalAmount: 100, discountValue: 5 },
  { originalAmount: 500, discountValue: 50 },
  { originalAmount: 800, discountValue: 100 },
];
const cashSummary = summarizeCashDiscounts(cashDiscountsList, 1000);
assert(cashSummary.totalDiscountValue === 155, "Total cash discount value = 155");
assert(cashSummary.isThresholdReached === false, "Threshold 1000 not reached (155 < 1000)");

console.log("\n=== 5. TEST: NON-OPERATIONAL EXPENSES ===");

const sampleExpenses = [
  { amount: 1500, type: "operational" as const, category: "Shop Rent" },
  { amount: 500, type: "operational" as const, category: "Electricity" },
  { amount: 1800, type: "non-operational" as const, category: "School Fees" },
  { amount: 600, type: "non-operational" as const, category: "Family Support" },
];
// Total Non-Op = 2400. Revenue = 25000. % of Revenue = (2400 / 25000) * 100 = 9.6%
const nonOpSummary = summarizeNonOperationalExpenses({
  expenses: sampleExpenses,
  totalRevenue: 25000,
  monthlyThreshold: 2000,
});
assert(nonOpSummary.totalNonOpAmount === 2400, "Non-op total = 2400");
assert(nonOpSummary.totalOperatingAmount === 2000, "Operating total = 2000");
assert(nonOpSummary.percentageOfRevenue === 9.6, "Non-op is 9.6% of revenue");
assert(nonOpSummary.isThresholdReached === true, "Flags non-op threshold reached (2400 >= 2000)");

console.log("\n=== 6. TEST: SALE PRICE ADVISORY (MARGIN VS MARKUP) ===");

// Example from prompt:
// Previous Purchase Cost: GHS 15
// Previous Selling Price: GHS 20
// Margin = (20 - 15) / 20 = 25% (Markup would be (5/15) = 33.33%)
// New Purchase Cost: GHS 17
// Recommended Selling Price to maintain 25% margin: 17 / (1 - 0.25) = 17 / 0.75 = 22.67
const advisory = calculateSalePriceAdvisory({
  previousCost: 15,
  previousSellingPrice: 20,
  newCost: 17,
  targetMarginPct: 20,
});

assert(advisory.previousMarginPct === 25.0, "Previous margin is 25.0%");
assert(advisory.previousMarkupPct === 33.3, "Previous markup is 33.3% (distinguished from margin!)");
assert(advisory.recommendedSellingPrice === 22.67, "Recommended selling price = 17 / 0.75 = 22.67");
// Target margin 20%: 17 / (1 - 0.20) = 17 / 0.80 = 21.25
assert(advisory.targetMarginSellingPrice === 21.25, "Target margin 20% selling price = 17 / 0.8 = 21.25");

// Edge case: zero cost or margin 0
const zeroCostAdvisory = calculateSalePriceAdvisory({
  previousCost: 0,
  previousSellingPrice: 10,
  newCost: 5,
});
assert(zeroCostAdvisory.recommendedSellingPrice >= 5, "Handles zero previous cost safely");

console.log("\n=== 7. TEST: PERFORMANCE COMPARISON AND RECOMMENDATIONS ===");

const compResult = comparePerformanceAndRecommend({
  current: {
    revenue: 30000,
    salesCount: 120,
    grossProfit: 7500,
    profitMarginPct: 25.0,
    operatingExpenses: 2500,
    nonOperatingExpenses: 2400,
    cashDiscounts: 450,
    nonCashDiscounts: 220,
    stockMovementAvgUnitsPerDay: 45,
  },
  previous: {
    revenue: 28000,
    salesCount: 110,
    grossProfit: 7000,
    profitMarginPct: 25.0,
    operatingExpenses: 2400,
    nonOperatingExpenses: 1200,
    cashDiscounts: 300,
    nonCashDiscounts: 100,
    stockMovementAvgUnitsPerDay: 40,
  },
  desiredImprovementPct: 15,
  contextData: {
    fastestProduct: "Ideal Milk 160g",
    slowestProduct: "Gino Canned Mix",
    costHikeProduct: { name: "Frytol Oil", oldCost: 15, newCost: 17, recommendedPrice: 22.67 },
  },
});

assert(compResult.changes.revenuePct === 7.1, "Revenue growth = ((30000-28000)/28000)*100 = 7.1%");
assert(compResult.recommendations.length >= 3 && compResult.recommendations.length <= 5, "Generates between 3 and 5 recommendations");
const fastRec = compResult.recommendations.find(r => r.id === "rec-fast-stock");
assert(!!fastRec, "Includes fast stock recommendation");
const nonOpRec = compResult.recommendations.find(r => r.id === "rec-non-op");
assert(!!nonOpRec, "Includes non-op outflow recommendation");

console.log(`\nResults: ${passed} passed, ${failed} failed.\n`);
if (failed > 0) process.exit(1);
