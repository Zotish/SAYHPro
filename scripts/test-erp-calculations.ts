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
  calculateRestockAdvisory,
  predictVolumeScenario,
  collectCashDiscounts,
  collectNonCashDiscounts,
  evaluateThreshold,
  monthRange,
  productMarginHistory,
  priceForMargin,
  comparisonRanges,
  customComparisonRanges,
  computePeriodMetrics,
  buildImprovementPlan,
  productSalesRate,
} from "../src/utils/erpCalculations.ts";
import { matchProductsFromText, matchBarcode, tokenize } from "../src/utils/productRecognition.ts";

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
  // The shop is older than the period looked at
  { date: "2026-08-20", items: [{ name: "Frytol Oil", qty: 3 }] },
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


console.log("\n=== 8. TEST: EXTENDED FEATURES (restock, volume, discounts, history, periods) ===");

const ref = new Date("2026-11-11T12:00:00");
const dayIso = (daysBack: number) => new Date(ref.getTime() - daysBack * 86400000).toISOString();

// Free units leave stock: velocity runway counts them; sold units stay separate
const mv = calculateStockMovements({
  products: [{ id: 1, name: "Potato", stock: 20, min: 5 }, { id: 9, name: "Tailoring", stock: 0, type: "service" }],
  sales: [{ date: "x", createdAt: dayIso(1), items: [{ name: "Potato", productId: 1, qty: 8, freeQty: 2 }] }],
  periodDays: 10,
  referenceDate: ref,
});
assert(mv.length === 1, "Services are excluded from stock movement");
assert(mv[0].quantitySold === 8 && mv[0].freeQuantity === 2 && mv[0].timesSold === 1, "Sold, free and frequency counted separately");
assert(mv[0].estimatedStockDurationDays === 14, "Runway uses sold + free units: 10 in the shop's first week, so 20 last 14 days", mv[0]);

// Restock tiers from the real rate
const restock = calculateRestockAdvisory({
  products: [
    { id: 1, name: "Milk", stock: 4, min: 10, buyPrice: 9.5, packSize: 48 },
    { id: 2, name: "Rice", stock: 100, min: 5, buyPrice: 85 },
  ],
  sales: [{ date: "x", createdAt: dayIso(2), items: [{ name: "Milk", productId: 1, qty: 30 }] }],
  referenceDate: ref,
});
const milk = restock.find(r => r.productId === 1)!;
assert(milk.tier === "urgent", "Below minimum → urgent");
assert(milk.suggestedQty % 48 === 0 && milk.suggestedQty > 0, "Suggested quantity rounds up to whole cartons");
assert(restock.find(r => r.productId === 2)!.tier === "slow", "Stock with no sales → slow, don't buy");

// An item the shop never had is only a name; one it sold, had or bought before is missed when it is gone
const gone = { stock: 0, min: 5, buyPrice: 30, type: "goods" };
const names = calculateRestockAdvisory({
  products: [{ id: 1, name: "Never had", ...gone }, { id: 2, name: "Sold out", ...gone }, { id: 3, name: "Bought once", ...gone }, { id: 4, name: "Almost gone", ...gone, stock: 2 }],
  sales: [{ date: "x", createdAt: dayIso(90), items: [{ name: "Sold out", productId: 2, qty: 1 }] }],
  purchases: [{ items: [{ product: "Bought once", qty: 4, cost: 36, had: 4, was: 24 }] }],
  referenceDate: ref,
});
assert(names.map(n => n.tier).join() === "slow,urgent,urgent,urgent" && names[0].budget === 0, "Never stocked, bought or sold: not something to buy", names);
assert(names[2].budget === names[2].suggestedQty * 36, "Priced at what it cost the last time", names[2]);

// One rate for every page
const shop = { products: [{ id: 1, name: "Milo", stock: 24, min: 5, buyPrice: 30 }], sales: [{ date: "x", createdAt: dayIso(0), items: [{ name: "Milo", productId: 1, qty: 6 }] }] };
const same = [
  calculateStockMovements({ ...shop, periodDays: 30, referenceDate: ref })[0].estimatedStockDurationDays,
  calculateRestockAdvisory({ ...shop, referenceDate: ref })[0].daysLeft,
  Math.round(24 / productSalesRate(shop.products[0], shop.sales, 30, ref).ratePerDay),
];
assert(same.every(n => n === 28), "24 left and 6 sold on the first day: 28 days, on every page", same);

// Sales rate spreads over the days actually observed, a week at least
const rate = productSalesRate({ id: 1, name: "Milk" }, [{ date: "x", createdAt: dayIso(2), items: [{ name: "Milk", productId: 1, qty: 30 }] }], 30, ref);
assert(rate.observedDays === 7 && rate.ratePerDay === 4.286, "Three days of history count as a week: 30 units = 4.3/day", rate);
const older = productSalesRate({ id: 1, name: "Milk" }, [
  { date: "x", createdAt: dayIso(2), items: [{ name: "Milk", productId: 1, qty: 30 }] },
  { date: "x", createdAt: dayIso(11), items: [{ name: "Rice", productId: 2, qty: 1 }] },
], 30, ref);
assert(older.observedDays === 12 && older.ratePerDay === 2.5, "Twelve days since the first sale: 30 units = 2.5/day", older);
const long = productSalesRate({ id: 1, name: "Milk" }, [
  { date: "x", createdAt: dayIso(2), items: [{ name: "Milk", productId: 1, qty: 30 }] },
  { date: "x", createdAt: dayIso(200), items: [{ name: "Rice", productId: 2, qty: 1 }] },
], 30, ref);
assert(long.observedDays === 30 && long.ratePerDay === 1, "An older shop: over the whole period", long);

// Buying scenario: 5 cartons × 48 tins
const sc = predictVolumeScenario(
  { productName: "Milk", packs: 5, unitsPerPack: 48, costPerPack: 456, sellPricePerUnit: 12, ratePerDay: 10 },
  { horizonDays: 14, cashAvailable: 4560 }
);
assert(sc.units === 240 && sc.totalInvestment === 2280, "5 cartons = 240 tins costing ₵2,280");
assert(sc.unitsSoldInHorizon === 140 && sc.leftoverUnits === 100, "14 days at 10/day sells 140, leaves 100");
assert(sc.profitInHorizon === 350 && sc.capitalTiedAtHorizon === 950, "Profit in horizon ₵350, ₵950 still on the shelf");
assert(sc.sellOutDays === 24 && sc.risk === "medium" && sc.cashSharePct === 50, "Sells out in 24 days (medium risk), uses 50% of cash");

// Cash discounts include haggled prices; free items valued at price and cost
const discSales = [
  {
    id: "s1", invoiceNo: "INV-1", date: "x", createdAt: dayIso(0), customer: "A", subtotal: 100, grandTotal: 95, discount: 5, cashDiscount: 5,
    items: [{ name: "Oil", qty: 2, price: 50, originalPrice: 52, buyPrice: 40, freeQty: 1, freeItemValue: 52 }],
  },
  {
    id: "s2", invoiceNo: "INV-2", date: "x", createdAt: dayIso(40), customer: "B", subtotal: 50, grandTotal: 48, discount: 2,
    items: [{ name: "Oil", qty: 1, price: 50 }],
  },
];
const cd = collectCashDiscounts(discSales, monthRange(ref));
assert(cd.length === 1 && cd[0].checkoutDiscount === 5 && cd[0].priceReduction === 4 && cd[0].discountValue === 9, "Month view: ₵5 off the bill + ₵4 haggled = ₵9");
const nc = collectNonCashDiscounts(discSales, null);
assert(nc[0].totalDiscountValue === 52 && nc[0].totalCostValue === 40, "Free item worth ₵52, cost the shop ₵40");

const th = evaluateThreshold(850, 1000);
assert(th.approaching && !th.reached && th.pct === 85, "85% of a limit is 'approaching', not reached");

// Margin history before the current cost
const hist = productMarginHistory(
  { id: 7, name: "Frytol" },
  [
    { date: "x", items: [{ name: "Frytol", productId: 7, price: 135, buyPrice: 100 }] },
    { date: "x", items: [{ name: "Frytol", productId: 7, price: 133, buyPrice: 100 }] },
    { date: "x", items: [{ name: "Frytol", productId: 7, price: 135, buyPrice: 110 }] },
  ],
  { excludeCost: 110 }
);
assert(hist.samples === 2 && hist.lowestPct === 24.8, "Lowest margin before the cost rise = (133−100)/133 = 24.8%");
assert(priceForMargin(110, 24.8) === 146.28, "Price to keep 24.8% on ₵110 cost = ₵146.28");

// Equal back-to-back periods
const pair = comparisonRanges("30days", ref);
assert(pair.current.end - pair.current.start === pair.previous.end - pair.previous.start, "Comparison periods are equal length");
assert(pair.previous.end === pair.current.start, "Periods are back to back");

// Custom: last N months / years vs the same length before
const six = customComparisonRanges(6, "months", new Date(2026, 10, 13));
assert(new Date(six.current.start).getMonth() === 4 && new Date(six.current.start).getDate() === 14, "Last 6 months starts May 14 (for Nov 13)");
assert(six.previous.end === six.current.start && new Date(six.previous.start).getMonth() === 10 && new Date(six.previous.start).getFullYear() === 2025, "6 months before starts Nov 14, 2025");
const two = customComparisonRanges(2, "years", new Date(2026, 10, 13));
assert(new Date(two.current.start).getFullYear() === 2024 && new Date(two.previous.start).getFullYear() === 2022, "Last 2 years vs the 2 years before");

const metrics = computePeriodMetrics({
  sales: discSales,
  expenses: [
    { amount: 20, date: "x", createdAt: dayIso(1), category: "Rent", type: "operational" },
    { amount: 30, date: "x", createdAt: dayIso(1), category: "School Fees", type: "non-operational" },
  ],
  range: pair.current,
});
assert(metrics.revenue === 95 && metrics.salesCount === 1, "Period metrics only count sales inside the period");
assert(metrics.operatingExpenses === 20 && metrics.nonOperatingExpenses === 30, "Personal spending kept out of operating expenses");
assert(metrics.grossProfit === 95 - 120 && metrics.netProfit === -45, "COGS includes the free unit: 3 × ₵40");

const plan = buildImprovementPlan({
  metric: "revenue",
  targetPct: 10,
  current: { ...metrics, revenue: 1000 },
  products: [{ id: 1, name: "Oil", buyPrice: 40, sellPrice: 52, stock: 30, min: 5 }],
  sales: discSales,
  range: pair.current,
  referenceDate: ref,
});
assert(plan.baseline === 1000 && plan.target === 1100 && plan.gap === 100, "+10% on ₵1,000 → target ₵1,100, gap ₵100");
assert(plan.levers.length > 0 && plan.coveredAmount > 0, "Plan proposes costed actions");

const lossPlan = buildImprovementPlan({
  metric: "netProfit",
  targetPct: 15,
  current: { ...metrics, netProfit: -1000 },
  products: [{ id: 1, name: "Oil", buyPrice: 40, sellPrice: 52, stock: 30, min: 5 }],
  sales: discSales,
  range: pair.current,
  referenceDate: ref,
});
assert(lossPlan.target === -850 && lossPlan.gap === 150, "+15% on a −₵1,000 loss → cut it to −₵850 (gap ₵150)");

// ── 9. Camera product recognition (barcode + label text) ──
const shelf = [
  { id: 1, name: "Frytol Cooking Oil 5L", brand: "Wilmar", sku: "OIL-001", barcode: "89411000101" },
  { id: 2, name: "Indomie Instant Noodles", brand: "De-United Foods", sku: "NOD-002", barcode: "89411000102" },
  { id: 3, name: "Ideal Evaporated Milk 160g", brand: "Nestlé Ghana", sku: "DAI-003", barcode: "89411000103" },
  { id: 4, name: "Milo Drink 400g", brand: "Nestlé Ghana", sku: "BEV-004", barcode: "89411000104" },
];
assert(matchBarcode("8941100-0103", shelf)?.product.id === 3, "Barcode match ignores dashes/spaces");
assert(matchBarcode("0000", shelf) === null, "Unknown barcode → no match (never guesses)");
assert(!tokenize("Net Wt 400g PACK").length, "Unit sizes and generic pack words are ignored");
const frytolText = "FRYT0L\nPURE VEGETABLE\nCOOKING OIL\n5 Litres";
assert(matchProductsFromText("FRYTOL Vegetable Cooking Oil", shelf)[0]?.product.id === 1, "Label text 'FRYTOL … OIL' → Frytol");
assert(matchProductsFromText(frytolText, shelf)[0]?.product.id === 1, "OCR misread 'FRYT0L' still matches Frytol (1-letter tolerance)");
assert(matchProductsFromText("instant noodles chicken flavour indomie", shelf)[0]?.product.id === 2, "Indomie label → Indomie");
assert(matchProductsFromText("evaporated milk", shelf).length === 0, "Only generic words (no brand/first word) → no guess");
assert(matchProductsFromText("", shelf).length === 0, "Empty OCR text → no match");

console.log(`\nResults: ${passed} passed, ${failed} failed.\n`);
if (failed > 0) process.exit(1);
