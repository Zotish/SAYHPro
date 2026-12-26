/**
 * Tests for the three financial statements (src/utils/financialStatements.ts).
 * Each step changes the records the way the app does, then checks that
 * Assets = Liabilities + Capital still holds with nothing unexplained.
 */

import type { BooksData, LedgerEntry } from "../src/utils/financialStatements.ts";
import {
  buildProfitAndLoss,
  buildBalanceSheet,
  buildCashFlow,
  computeOpeningCapital,
  loanBalances,
  assetValue,
  assetWear,
  stockAtCost,
  statementRange,
  otherProfitItems,
} from "../src/utils/financialStatements.ts";
import { saleCost, saleVat, computePeriodMetrics } from "../src/utils/erpCalculations.ts";

let passed = 0;
let failed = 0;
function assert(condition: boolean, testName: string, details?: unknown) {
  if (condition) {
    passed++;
    console.log(`  ✓ PASS: ${testName}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${testName}`, details ?? "");
  }
}
const near = (a: number, b: number, tol = 0.011) => Math.abs(a - b) <= tol;

const DAY = 86400000;
const NOW = new Date(2026, 11, 16, 12, 0, 0).getTime(); // 16 Dec 2026, noon
const iso = (t: number) => new Date(t).toISOString();
const dec = (day: number, hour = 10) => new Date(2026, 11, day, hour).getTime();
const nov = (day: number, hour = 10) => new Date(2026, 10, day, hour).getTime();

let n = 0;
const entry = (kind: LedgerEntry["kind"], amount: number, at: number, extra: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id: `L-${++n}`,
  kind,
  amount,
  at: iso(at),
  ...extra,
});

/** A small shop the day its books are opened. */
function openShop(): BooksData {
  const data: Omit<BooksData, "openingCapital"> = {
    sales: [],
    expenses: [],
    purchases: [],
    products: [
      { stock: 10, buyPrice: 60 }, // oil
      { stock: 40, buyPrice: 5 }, // salt
      { stock: 0, buyPrice: 25, type: "service" }, // tailoring: never counted as stock
    ],
    customers: [{ due: 300 }],
    suppliers: [{ due: 200 }],
    accounts: [
      { id: "cash", name: "Cash Drawer", balance: 1000 },
      { id: "bkash", name: "MTN MoMo", balance: 500 },
    ],
    ledger: [],
    fixedAssets: [],
  };
  return { ...data, openingCapital: computeOpeningCapital(data, NOW) };
}
const acct = (d: BooksData, id: string) => d.accounts.find(a => a.id === id)!;
const checkBalanced = (d: BooksData, label: string, now = NOW) => {
  const bs = buildBalanceSheet(d, now);
  assert(bs.balanced && bs.difference === 0, `${label}: nothing unexplained`, { difference: bs.difference });
  assert(near(bs.totalAssets, bs.totalLiabilities + bs.capital), `${label}: Assets = Liabilities + Capital`, bs);
  assert(
    near(bs.capital, bs.openingCapital + bs.capitalIn + bs.profitToDate - bs.drawings),
    `${label}: capital lines add up`,
    bs
  );
  return bs;
};

console.log("\n=== 1. OPENING THE BOOKS ===");
{
  const d = openShop();
  // Stock 10×60 + 40×5 = 800 (the service is ignored); cash 1,500; owed to us 300; we owe 200
  assert(stockAtCost(d.products) === 800, "Stock at cost ignores services (10×60 + 40×5 = 800)");
  assert(d.openingCapital === 2400, "Opening capital = 1,500 + 300 + 800 − 200 = 2,400", d.openingCapital);
  const bs = checkBalanced(d, "Opening");
  assert(bs.totalAssets === 2600 && bs.totalLiabilities === 200 && bs.capital === 2400, "Opening totals: assets 2,600, liabilities 200, capital 2,400");
  assert(bs.profitToDate === 0 && bs.capitalIn === 0 && bs.drawings === 0, "No profit, capital put in or drawings yet");
  const pl = buildProfitAndLoss(d, null, NOW);
  assert(pl.netProfit === 0 && pl.income === 0, "Empty P&L");
  const cf = buildCashFlow(d, null, NOW);
  assert(cf.netChange === 0 && cf.openingCash === 1500 && cf.closingCash === 1500, "Cash flow: opening = closing = 1,500");
}

console.log("\n=== 2. SALES ===");
{
  const d = openShop();
  // Cash sale: 2 oil at ₵80. Stock that left = 2 × 60 = 120.
  d.sales.push({ date: "Dec 10, 2026", createdAt: iso(dec(10)), grandTotal: 160, paid: 160, cogs: 120, items: [{ qty: 2, price: 80, buyPrice: 60 }] });
  d.products[0].stock -= 2;
  acct(d, "cash").balance += 160;
  let bs = checkBalanced(d, "Cash sale");
  assert(bs.profitToDate === 40 && bs.cash === 1660 && bs.stock === 680, "Cash sale: profit 40, cash 1,660, stock 680");

  // Credit sale: 4 salt at ₵8 to a customer. Nothing received yet.
  d.sales.push({ date: "Dec 11, 2026", createdAt: iso(dec(11)), grandTotal: 32, paid: 0, cogs: 20, items: [{ qty: 4, price: 8, buyPrice: 5 }] });
  d.products[1].stock -= 4;
  d.customers[0].due += 32;
  bs = checkBalanced(d, "Credit sale");
  assert(bs.receivables === 332 && bs.profitToDate === 52, "Credit sale: receivables 332, profit 52 (income counts before the cash arrives)");

  const pl = buildProfitAndLoss(d, null, NOW);
  assert(pl.sales === 192 && pl.costOfGoods === 140 && pl.grossProfit === 52, "P&L: sales 192, cost 140, gross profit 52");
  const cf = buildCashFlow(d, null, NOW);
  assert(cf.fromCustomers === 160 && cf.operating === 160, "Cash flow counts only the ₵160 actually received");
  assert(near(cf.openingCash + cf.netChange, cf.closingCash) && cf.closingCash === 1660, "Opening cash + net change = closing cash = balances");

  // The customer pays ₵100 of what they owe
  d.customers[0].due -= 100;
  acct(d, "bkash").balance += 100;
  d.ledger.push(entry("due_collected", 100, dec(12), { accountId: "bkash" }));
  bs = checkBalanced(d, "Due collected");
  assert(bs.receivables === 232 && bs.profitToDate === 52, "Collecting a due moves money, not profit");
  assert(buildCashFlow(d, null, NOW).fromCustomers === 260, "Cash from customers = 160 + 100");

  // A service sale with a cost the owner paid from pocket (no stock leaves)
  d.sales.push({ date: "Dec 12, 2026", createdAt: iso(dec(12)), grandTotal: 50, paid: 50, cogs: 25, items: [{ qty: 1, price: 50, buyPrice: 25 }] });
  acct(d, "cash").balance += 50;
  d.ledger.push(entry("capital_kind", 25, dec(12), { note: "Costs paid outside the accounts" }));
  bs = checkBalanced(d, "Service sale with a pocket-paid cost");
  assert(bs.capitalIn === 25 && bs.profitToDate === 77, "Service: profit +25, owner's capital +25");
}

console.log("\n=== 3. VAT ===");
{
  const d = openShop();
  // VAT-inclusive sale of ₵120: ₵20 is tax for GRA
  d.sales.push({ date: "Dec 10, 2026", createdAt: iso(dec(10)), grandTotal: 120, paid: 120, cogs: 60, tax: { total: 20 }, items: [{ qty: 1, price: 120, buyPrice: 60 }] });
  d.products[0].stock -= 1;
  acct(d, "cash").balance += 120;
  let bs = checkBalanced(d, "VAT sale");
  const pl = buildProfitAndLoss(d, null, NOW);
  assert(pl.sales === 100 && pl.vatCollected === 20 && pl.netProfit === 40, "P&L: sales 100 before VAT, VAT 20 kept apart, profit 40");
  assert(bs.vatToPay === 20, "Balance sheet: VAT to pay 20");
  assert(saleVat(d.sales[0]) === 20 && saleCost(d.sales[0]) === 60, "saleVat / saleCost helpers");

  // Pay GRA ₵20
  acct(d, "cash").balance -= 20;
  d.ledger.push(entry("vat_paid", 20, dec(14), { accountId: "cash" }));
  bs = checkBalanced(d, "VAT paid");
  assert(bs.vatToPay === 0 && bs.vatAhead === 0, "VAT cleared");
  assert(buildCashFlow(d, null, NOW).vatPaid === 20, "Cash flow: VAT paid 20 under operating");

  // Paying ahead shows as an asset, not a negative debt
  acct(d, "cash").balance -= 30;
  d.ledger.push(entry("vat_paid", 30, dec(15), { accountId: "cash" }));
  bs = checkBalanced(d, "VAT paid ahead");
  assert(bs.vatAhead === 30 && bs.vatToPay === 0, "VAT paid ahead 30 sits with the assets");
}

console.log("\n=== 4. PURCHASES, SUPPLIERS AND STOCK ===");
{
  const d = openShop();
  // Buy 20 oil at ₵66 (cost was 60): pay 1,000 now, 320 on credit. With the 10 on the shelf that is ₵64 each.
  d.purchases.push({ date: "Dec 9, 2026", paid: 1000, paidUpfront: 1000 });
  d.products[0] = { stock: 30, buyPrice: 64 };
  acct(d, "cash").balance -= 1000;
  d.suppliers[0].due += 320;
  let bs = checkBalanced(d, "Purchase at a new cost");
  assert(bs.stock === 30 * 64 + 200 && bs.payables === 520 && bs.cash === 500, "Stock 2,120, payables 520, cash 500");
  let pl = buildProfitAndLoss(d, null, NOW);
  assert(pl.stockLosses === 0 && pl.netProfit === 0, "Buying at another price is no profit and no loss");

  // The owner sees that it was ₵66 all along and types it on the item
  d.products[0].buyPrice = 66;
  d.ledger.push(entry("opening_adjust", 60, dec(9), { note: "Buying price changed" }));
  bs = checkBalanced(d, "Buying price typed by hand");
  assert(buildProfitAndLoss(d, null, NOW).netProfit === 0 && bs.capitalIn === 60, "A price typed by hand is no profit either");

  // Pay the supplier ₵300 later
  d.suppliers[0].due -= 300;
  acct(d, "bkash").balance -= 300;
  d.purchases[0].paid += 300; // the order shows more paid, but the upfront figure stays
  d.ledger.push(entry("supplier_paid", 300, dec(13), { accountId: "bkash" }));
  bs = checkBalanced(d, "Supplier paid later");
  assert(buildCashFlow(d, null, NOW).toSuppliers === 1300, "Cash to suppliers = 1,000 at purchase + 300 later (no double count)");

  // 3 salt damaged: stock −15, a loss
  d.products[1].stock -= 3;
  d.ledger.push(entry("stock_adjust", -15, dec(14), { note: "Damaged" }));
  bs = checkBalanced(d, "Stock written off");
  pl = buildProfitAndLoss(d, null, NOW);
  assert(pl.stockLosses === 15 && pl.costOfSales === 15, "Damaged goods are a cost of ₵15");

  // Owner adds 5 salt without a purchase: capital in kind, not profit
  d.products[1].stock += 5;
  d.ledger.push(entry("capital_kind", 25, dec(14), { note: "Stock added without a purchase" }));
  bs = checkBalanced(d, "Stock added without a purchase");
  assert(bs.capitalIn === 85 && buildProfitAndLoss(d, null, NOW).netProfit === -15, "Added stock raises capital, not profit");

  // Goods bought that are not on the stock list are a cost straight away
  d.purchases.push({ date: "Dec 15, 2026", paid: 40, paidUpfront: 40 });
  acct(d, "cash").balance -= 40;
  d.ledger.push(entry("purchase_expensed", 40, dec(15)));
  bs = checkBalanced(d, "Purchase not on the stock list");
  assert(buildProfitAndLoss(d, null, NOW).purchasesExpensed === 40, "Unlisted purchase shows as a cost");

  // An old supplier debt brought in lowers what the business is worth
  d.suppliers.push({ due: 150 });
  d.ledger.push(entry("opening_adjust", -150, dec(15), { note: "Old supplier debt" }));
  bs = checkBalanced(d, "Old supplier debt brought in");
  assert(bs.capitalIn === 85 - 150, "Old debt counts against capital, not profit");
}

console.log("\n=== 5. EXPENSES: PAID, UNPAID, PERSONAL ===");
{
  const d = openShop();
  d.sales.push({ date: "Dec 5, 2026", createdAt: iso(dec(5)), grandTotal: 600, paid: 600, cogs: 300, items: [{ qty: 5, price: 120, buyPrice: 60 }] });
  d.products[0].stock -= 5;
  acct(d, "cash").balance += 600;

  d.expenses.push({ id: "E1", category: "Shop Rent", amount: 200, date: "Dec 1, 2026", createdAt: iso(dec(1)), type: "operational" });
  acct(d, "cash").balance -= 200;
  // Electricity bill for November, still unpaid
  d.expenses.push({ id: "E2", category: "Electricity", amount: 90, date: "Nov 28, 2026", createdAt: iso(nov(28)), type: "operational", unpaid: true });
  // School fees from the till: the owner's drawings
  d.expenses.push({ id: "E3", category: "School Fees", amount: 150, date: "Dec 3, 2026", createdAt: iso(dec(3)), type: "non-operational" });
  acct(d, "cash").balance -= 150;

  let bs = checkBalanced(d, "Paid, unpaid and personal expenses");
  assert(bs.billsToPay === 90 && bs.drawings === 150, "Bills to pay 90, drawings 150");
  let pl = buildProfitAndLoss(d, null, NOW);
  assert(pl.shopExpenses === 290 && pl.unpaidExpenses === 90, "P&L counts the unpaid bill: shop expenses 290, of which 90 unpaid");
  assert(pl.netProfit === 300 - 290 && pl.drawings === 150 && pl.retained === -140, "Net profit 10, drawings 150, kept −140");
  assert(pl.expenseLines[0].label === "Shop Rent" && pl.expenseLines[1].unpaid === 90, "Expense lines sorted, unpaid part marked");

  const december = statementRange("month", undefined, new Date(NOW));
  const november = statementRange("lastMonth", undefined, new Date(NOW));
  assert(buildProfitAndLoss(d, november, NOW).shopExpenses === 90, "The unpaid bill belongs to November's P&L");
  assert(buildProfitAndLoss(d, december, NOW).shopExpenses === 200, "December's P&L has the rent only");
  let cf = buildCashFlow(d, null, NOW);
  assert(cf.expensesPaid === 200 && cf.ownerOut === 150, "Cash flow: expenses paid 200 (the unpaid bill is not cash), owner took 150");
  assert(cf.operating === 400 && cf.financing === -150, "Operating +400, financing −150");

  // The bill is paid on 14 Dec
  d.expenses[1] = { ...d.expenses[1], unpaid: false, paidAt: iso(dec(14)) };
  acct(d, "bkash").balance -= 90;
  bs = checkBalanced(d, "Unpaid bill paid later");
  assert(bs.billsToPay === 0, "No bills left to pay");
  pl = buildProfitAndLoss(d, november, NOW);
  assert(pl.shopExpenses === 90 && pl.unpaidExpenses === 0, "Still a November cost after it is paid");
  assert(buildCashFlow(d, november, NOW).expensesPaid === 0, "No cash left in November for it");
  assert(buildCashFlow(d, december, NOW).expensesPaid === 290, "The cash left in December: 200 + 90");
}

console.log("\n=== 6. OWNER'S MONEY AND LOANS ===");
{
  const d = openShop();
  acct(d, "cash").balance += 2000;
  d.ledger.push(entry("capital_in", 2000, dec(2), { accountId: "cash" }));
  let bs = checkBalanced(d, "Owner puts money in");
  assert(bs.capitalIn === 2000 && bs.profitToDate === 0, "Owner's money is capital, not income");

  acct(d, "bkash").balance += 5000;
  d.ledger.push(entry("loan_in", 5000, dec(3), { accountId: "bkash", ref: "LOAN-1", party: "Ecobank" }));
  bs = checkBalanced(d, "Loan received");
  assert(bs.loans === 5000 && bs.profitToDate === 0, "A loan is a debt, not income");

  // One instalment: 500 principal + 75 interest
  acct(d, "bkash").balance -= 575;
  d.ledger.push(entry("loan_repaid", 500, dec(15), { accountId: "bkash", ref: "LOAN-1" }));
  d.ledger.push(entry("loan_interest", 75, dec(15), { accountId: "bkash", ref: "LOAN-1" }));
  bs = checkBalanced(d, "Loan instalment");
  assert(bs.loans === 4500 && bs.profitToDate === -75, "Principal lowers the debt; only interest is a cost");
  const loan = loanBalances(d.ledger)[0];
  assert(loan.lender === "Ecobank" && loan.outstanding === 4500 && loan.interestPaid === 75 && loan.repaid === 500, "Loan summary: Ecobank owes 4,500, 75 interest paid");
  const cf = buildCashFlow(d, null, NOW);
  assert(cf.ownerIn === 2000 && cf.loansIn === 5000 && cf.loansRepaid === 500 && cf.financing === 6500, "Financing: +2,000 +5,000 −500 = 6,500");
  assert(cf.interestPaid === 75 && cf.operating === -75, "Interest paid sits in operating");
  assert(near(cf.openingCash + cf.netChange, cf.closingCash) && cf.closingCash === bs.cash, "Cash flow ends on the balance sheet's cash");
}

console.log("\n=== 7. EQUIPMENT ===");
{
  const d = openShop();
  // A fridge bought for 3,650 in cash on 16 Dec, to last 10 years: wear is ₵1 a day
  d.fixedAssets.push({ id: "A1", name: "Fridge", cost: 3650, startAt: iso(NOW), lifeYears: 10 });
  acct(d, "cash").balance -= 1000; // the drawer only had 1,000…
  acct(d, "bkash").balance -= 500; // …and MoMo 500
  d.ledger.push(entry("asset_bought", 3650, NOW, { ref: "A1" }));
  d.ledger.push(entry("capital_in", 2150, NOW, { note: "Owner covered the rest" })); // owner topped up the shortfall
  let bs = checkBalanced(d, "Equipment bought");
  assert(bs.equipment === 3650 && bs.cash === 0, "Equipment 3,650 on the books, cash used up");
  let cf = buildCashFlow(d, null, NOW);
  assert(cf.equipmentBought === 3650 && cf.investing === -3650 && cf.ownerIn === 2150, "Investing −3,650; owner put in 2,150");

  // 100 days later it has worn by ₵100
  const later = NOW + 100 * DAY;
  assert(near(assetWear(d.fixedAssets[0], later), 100) && near(assetValue(d.fixedAssets[0], later), 3550), "100 days of wear = ₵100, value 3,550");
  bs = checkBalanced(d, "Equipment after 100 days", later);
  assert(near(bs.equipment, 3550) && near(bs.profitToDate, -100), "Wear lowers equipment and profit together");
  assert(near(buildProfitAndLoss(d, null, later).depreciation, 100), "P&L: depreciation 100");
  assert(near(buildProfitAndLoss(d, { start: NOW + 50 * DAY, end: NOW + 60 * DAY }, later).depreciation, 10), "Wear for a 10-day period = 10");
  assert(buildProfitAndLoss(d, { start: later, end: later + 30 * DAY }, later).depreciation === 0, "No wear is booked for days that have not happened yet");

  // An oven the owner already had: worth 730, to last 2 more years
  d.fixedAssets.push({ id: "A2", name: "Oven", cost: 730, startAt: iso(later), lifeYears: 2 });
  d.ledger.push(entry("capital_kind", 730, later, { ref: "A2" }));
  bs = checkBalanced(d, "Equipment the owner already had", later);
  assert(near(bs.equipment, 3550 + 730), "Owned equipment enters at its value");

  // Sell the fridge 100 more days on for 3,600: value by then 3,450, so a ₵150 gain
  const saleDay = later + 100 * DAY;
  d.fixedAssets[0] = { ...d.fixedAssets[0], soldAt: iso(saleDay), soldFor: 3600 };
  acct(d, "cash").balance += 3600;
  d.ledger.push(entry("asset_sold", 3600, saleDay, { ref: "A1", accountId: "cash" }));
  bs = checkBalanced(d, "Equipment sold", saleDay);
  const pl = buildProfitAndLoss(d, null, saleDay);
  assert(near(pl.assetGain, 150) && pl.assetLoss === 0, "Sold above its value: gain 150");
  assert(near(pl.depreciation, 200 + 100), "Wear: fridge 200 days + oven 100 days");
  assert(near(bs.equipment, 730 - 100), "Only the oven is left: 630");
  cf = buildCashFlow(d, null, saleDay);
  assert(cf.equipmentSold === 3600 && cf.investing === -50, "Investing: −3,650 + 3,600 = −50");

  // Fully worn-out equipment stops at zero
  assert(assetValue({ id: "x", name: "Old", cost: 100, startAt: iso(NOW), lifeYears: 1 }, NOW + 800 * DAY) === 0, "Worn-out equipment is worth 0, never negative");
}

console.log("\n=== 8. OTHER INCOME, HAND-WRITTEN DUES, BAD DEBTS ===");
{
  const d = openShop();
  acct(d, "cash").balance += 80;
  d.ledger.push(entry("other_income", 80, dec(6), { accountId: "cash", note: "Delivery fee" }));
  d.customers[0].due += 70;
  d.ledger.push(entry("credit_given", 70, dec(7), { party: "Ama" }));
  let bs = checkBalanced(d, "Other income and a hand-written due");
  let pl = buildProfitAndLoss(d, null, NOW);
  assert(pl.otherIncome === 80 && pl.creditGiven === 70 && pl.income === 150, "Income: other 80 + credit given 70");
  assert(buildCashFlow(d, null, NOW).operating === 80, "Only the ₵80 was cash");

  // A customer who owed ₵120 is removed: a bad debt
  d.customers[0].due -= 120;
  d.ledger.push(entry("bad_debt", 120, dec(8)));
  bs = checkBalanced(d, "Bad debt");
  pl = buildProfitAndLoss(d, null, NOW);
  assert(pl.badDebts === 120 && pl.netProfit === 30, "Bad debt 120 is a cost: profit 150 − 120 = 30");
  assert(bs.receivables === 250, "Receivables 300 + 70 − 120 = 250");
}

console.log("\n=== 9. PERIODS AND CASH AT START / END ===");
{
  const d = openShop();
  // November: sale 400 cash (cost 240), rent 100
  d.sales.push({ date: "Nov 10, 2026", createdAt: iso(nov(10)), grandTotal: 400, paid: 400, cogs: 240, items: [{ qty: 4, price: 100, buyPrice: 60 }] });
  d.products[0].stock -= 4;
  d.expenses.push({ id: "N1", category: "Shop Rent", amount: 100, date: "Nov 1, 2026", createdAt: iso(nov(1)), type: "operational" });
  // December: sale 200 cash (cost 120), owner puts in 500
  d.sales.push({ date: "Dec 4, 2026", createdAt: iso(dec(4)), grandTotal: 200, paid: 200, cogs: 120, items: [{ qty: 2, price: 100, buyPrice: 60 }] });
  d.products[0].stock -= 2;
  d.ledger.push(entry("capital_in", 500, dec(5), { accountId: "cash" }));
  acct(d, "cash").balance += 400 - 100 + 200 + 500;
  checkBalanced(d, "Two months of trading");

  const ref = new Date(NOW);
  const novRange = statementRange("lastMonth", undefined, ref)!;
  const decRange = statementRange("month", undefined, ref)!;
  const novCf = buildCashFlow(d, novRange, NOW);
  const decCf = buildCashFlow(d, decRange, NOW);
  assert(novCf.openingCash === 1500 && novCf.netChange === 300 && novCf.closingCash === 1800, "November: 1,500 + 300 = 1,800");
  assert(decCf.openingCash === 1800 && decCf.netChange === 700 && decCf.closingCash === 2500, "December starts where November ended: 1,800 + 700 = 2,500");
  const all = buildCashFlow(d, null, NOW);
  assert(all.openingCash === 1500 && all.closingCash === 2500 && all.netChange === 1000, "All time: 1,500 → 2,500");
  assert(buildProfitAndLoss(d, novRange, NOW).netProfit === 60 && buildProfitAndLoss(d, decRange, NOW).netProfit === 80, "Profit by month: November 60, December 80");
  assert(buildProfitAndLoss(d, null, NOW).netProfit === 140, "All-time profit = the months added up");
  const year = statementRange("year", undefined, ref)!;
  assert(buildProfitAndLoss(d, year, NOW).netProfit === 140, "This year covers both months");

  const custom = statementRange("custom", { from: new Date(2026, 10, 10), to: new Date(2026, 10, 10) })!;
  assert(custom.end - custom.start === DAY, "A one-day custom range covers the whole day");
  assert(buildProfitAndLoss(d, custom, NOW).sales === 400, "Custom range picks up that day's sale");
  const swapped = statementRange("custom", { from: new Date(2026, 11, 20), to: new Date(2026, 11, 10) })!;
  assert(swapped.end > swapped.start, "Custom dates the wrong way round still give a valid range");
  assert(statementRange("all") === null, '"All time" has no limits');
}

console.log("\n=== 9b. CASH FLOW STARTS WHERE THE BOOKS OPEN ===");
{
  // Records from before the books were opened: a ₵400 sale on 10 Nov, books opened 1 Dec with ₵1,500 in hand
  const d = openShop();
  d.openedAt = iso(dec(1, 0));
  d.sales.push({ date: "Nov 10, 2026", createdAt: iso(nov(10)), grandTotal: 400, paid: 400, cogs: 240, items: [{ qty: 4, price: 100, buyPrice: 60 }] });
  d.sales.push({ date: "Dec 4, 2026", createdAt: iso(dec(4)), grandTotal: 200, paid: 200, cogs: 120, items: [{ qty: 2, price: 100, buyPrice: 60 }] });
  acct(d, "cash").balance += 200; // only December's money is in today's balance on top of the opening 1,500
  const all = buildCashFlow(d, null, NOW);
  assert(all.startsAtOpening === dec(1, 0) && all.fromCustomers === 200, "All time is counted from the opening day: only December's ₵200");
  assert(all.openingCash === 1500 && all.closingCash === 1700, "Cash at start is the cash held when the books opened");
  const novemberOnly = buildCashFlow(d, statementRange("lastMonth", undefined, new Date(NOW)), NOW);
  assert(novemberOnly.netChange === 0 && novemberOnly.openingCash === 1500 && novemberOnly.closingCash === 1500, "A period before the opening shows no movement, not a guess");
  const december = buildCashFlow(d, statementRange("month", undefined, new Date(NOW)), NOW);
  assert(december.startsAtOpening === null && december.netChange === 200, "A period after the opening is not cut");
  assert(buildProfitAndLoss(d, null, NOW).sales === 600, "Profit & Loss still covers every recorded sale");
}

console.log("\n=== 9c. THE FIRST DAY OF A NEW SHOP ===");
{
  // Opened at ten in the morning with nothing. What is bought or spent that day carries the day alone, which is midnight.
  const data: Omit<BooksData, "openingCapital"> = {
    sales: [], expenses: [], purchases: [], products: [{ stock: 0, buyPrice: 15 }], customers: [], suppliers: [],
    accounts: [{ id: "cash", name: "Cash Drawer", balance: 0 }], ledger: [], fixedAssets: [], openedAt: iso(dec(16, 10)),
  };
  const d: BooksData = { ...data, openingCapital: computeOpeningCapital(data, NOW) };
  const midnight = iso(dec(16, 0));
  d.ledger.push(entry("capital_in", 200, dec(16, 10.1), { accountId: "cash" }));
  d.purchases.push({ date: "Dec 16, 2026", createdAt: midnight, paid: 75, paidUpfront: 75 });
  d.products[0].stock = 5;
  d.expenses.push({ id: "e1", amount: 20, date: "Dec 16, 2026", createdAt: midnight, type: "operational", category: "Transport" });
  d.accounts[0].balance = 200 - 75 - 20;
  const all = buildCashFlow(d, null, NOW);
  assert(all.openingCash === 0 && all.closingCash === 105, "It starts at ₵0, not below it, and ends at what is in the drawer", all);
  assert(all.toSuppliers === 75 && all.expensesPaid === 20 && all.ownerIn === 200, "The first day's purchase and expense are money out");
  const month = buildCashFlow(d, statementRange("month", undefined, new Date(NOW)), NOW);
  assert(month.openingCash === 0 && month.toSuppliers === 75, "…in the month as well", month);
  assert(buildBalanceSheet(d, NOW).balanced, "The books balance");
}

console.log("\n=== 10. THE CHECK CATCHES WHAT IS NOT RECORDED ===");
{
  const d = openShop();
  acct(d, "cash").balance += 50; // money appears with no record
  const bs = buildBalanceSheet(d, NOW);
  assert(!bs.balanced && bs.difference === 50, "₵50 with no record shows as a ₵50 difference", bs.difference);
  assert(near(bs.totalAssets, bs.totalLiabilities + bs.capital), "The totals still tie; the difference is shown, not hidden");
  assert(near(bs.capital, bs.openingCapital + bs.capitalIn + bs.profitToDate - bs.drawings + bs.difference), "Capital lines + difference add up");

  // Rounding noise is not a difference
  const e = openShop();
  e.products[1].stock = 39.9999999; // 0.00005 cedi of dust
  assert(buildBalanceSheet(e, NOW).balanced, "Sub-pesewa rounding noise does not raise a difference");
}

console.log("\n=== 11. ONE COST RULE EVERYWHERE ===");
{
  assert(saleCost({ cogs: 12.5, items: [{ qty: 3, price: 10, buyPrice: 99 }] }) === 12.5, "A booked cost wins over the line prices");
  assert(saleCost({ items: [{ qty: 2, price: 10, buyPrice: 6, freeQty: 1 }] }) === 18, "Without a booked cost: buying price × (paid + free units)");
  assert(saleCost({ items: [{ qty: 2, price: 10 }] }) === 0, "No cost on record → 0, never a guess from the price");
  const pl = buildProfitAndLoss(
    { ...openShop(), sales: [{ date: "Dec 2, 2026", createdAt: iso(dec(2)), grandTotal: 20, paid: 20, items: [{ qty: 2, price: 10 }] }] },
    null,
    NOW
  );
  assert(pl.linesWithoutCost === 1 && pl.costOfGoods === 0, "P&L flags the line that has no cost");
  const m = computePeriodMetrics({
    sales: [
      { id: "s", invoiceNo: "I", date: "Dec 2, 2026", createdAt: iso(dec(2)), customer: "x", subtotal: 120, grandTotal: 120, discount: 0, cogs: 60, tax: { total: 20 }, items: [{ name: "Oil", qty: 1, price: 120, buyPrice: 60 }] },
    ],
    expenses: [],
    range: statementRange("month", undefined, new Date(NOW))!,
  });
  assert(m.grossProfit === 40 && m.netProfit === 40, "Home / Compare profit also leaves VAT out: 120 − 20 − 60 = 40");
}

console.log("\n=== 12. EVERY SCREEN SHOWS THE STATEMENT'S PROFIT ===");
{
  // December: a sale, a paid and an unpaid shop bill, damaged stock, loan interest, rent received, a bad debt
  const d = openShop();
  const month = statementRange("month", undefined, new Date(NOW))!;
  d.sales.push({ date: "Dec 3, 2026", createdAt: iso(dec(3)), grandTotal: 1000, paid: 1000, cogs: 600, items: [{ qty: 10, price: 100, buyPrice: 60 }] });
  d.expenses.push({ amount: 150, date: "Dec 4, 2026", createdAt: iso(dec(4)), type: "operational", category: "Shop Rent" });
  d.expenses.push({ amount: 80, date: "Dec 5, 2026", createdAt: iso(dec(5)), type: "operational", category: "Electricity", unpaid: true });
  d.expenses.push({ amount: 200, date: "Dec 6, 2026", createdAt: iso(dec(6)), type: "non-operational", category: "School Fees" });
  d.ledger.push(
    { id: "a", kind: "stock_adjust", amount: -40, at: iso(dec(7)) },
    { id: "b", kind: "loan_interest", amount: 25, at: iso(dec(8)) },
    { id: "c", kind: "other_income", amount: 90, at: iso(dec(9)) },
    { id: "e", kind: "bad_debt", amount: 30, at: iso(dec(10)) }
  );
  const pl = buildProfitAndLoss(d, month, NOW);
  const quick = computePeriodMetrics({
    sales: d.sales.map((x, i) => ({ id: `s${i}`, invoiceNo: `I${i}`, customer: "x", subtotal: x.grandTotal, discount: 0, ...x, items: x.items.map(it => ({ name: "Item", ...it })) })),
    expenses: d.expenses,
    range: month,
  });
  assert(quick.netProfit === 170, "The quick profit is sales − cost − shop bills: 1,000 − 600 − 230 = 170");
  assert(otherProfitItems(d, month, NOW) === -5, "Everything else nets to −5: +90 income − 40 stock − 25 interest − 30 bad debt");
  assert(quick.netProfit + otherProfitItems(d, month, NOW) === pl.netProfit && pl.netProfit === 165, "Quick profit + the rest = the statement's net profit (165)");
  assert(otherProfitItems(openShop(), month, NOW) === 0, "Nothing extra on record → nothing added");
}

console.log(`\nResults: ${passed} passed, ${failed} failed.\n`);
if (failed > 0) process.exit(1);
