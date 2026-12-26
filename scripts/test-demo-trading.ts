/**
 * Tests for the demo shop that keeps trading (src/utils/demoTrading.ts).
 * Whatever it adds has to leave the books balanced, never pay from an empty
 * account, never book the same thing twice, and never touch a shop that is
 * not the demo.
 */

import type { BooksData } from "../src/utils/financialStatements.ts";
import { buildBalanceSheet, buildCashFlow, buildProfitAndLoss, computeOpeningCapital, stockAtCost } from "../src/utils/financialStatements.ts";
import { continueDemo, applyDemoRun, removeDemoTail, runningCosts, demoCostId, isDemoShop, withBought, DEMO_SUPPLIER } from "../src/utils/demoTrading.ts";
import type { DemoRecords } from "../src/utils/demoTrading.ts";
import { fixPurchase } from "../src/utils/purchaseFix.ts";
import type { Customer, NewPurchase, Sale } from "../src/context/AppContext.tsx";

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
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
const time = (r: { createdAt?: string }) => new Date(r.createdAt || "").getTime();

/** A demo shop whose last sale was on `lastSale`: three seeded sales, stock on the shelf, money in the accounts. */
function staleShop(lastSale: number, cash = 4850): DemoRecords {
  const sale = (n: number, when: number) => ({
    id: `sale-${1000 + n}`,
    invoiceNo: `INV-${1000 + n}`,
    customer: "Walk-in Customer",
    items: [{ productId: 1, name: "Frytol Cooking Oil 5L", nameBn: "Frytol", qty: 1, price: 135, buyPrice: 110, discount: 0 }],
    subtotal: 135,
    discount: 0,
    vat: 0,
    grandTotal: 135,
    paid: 135,
    due: 0,
    paymentMethod: "cash" as const,
    date: new Date(when).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
    time: "10:00 AM",
    createdAt: new Date(when).toISOString(),
    status: "completed" as const,
    cogs: 110,
    costMissing: 0,
  });
  const product = (id: number, name: string, buyPrice: number, sellPrice: number, stock: number, type?: "service") => ({
    id, name, nameBn: name, sku: `S-${id}`, category: "Grocery", buyPrice, sellPrice, stock, min: 5, unit: "pc", status: "in-stock" as const, type,
  });
  const account = (id: string, name: string, balance: number) => ({ id, name, nameBn: name, balance, color: "#000", bg: "#fff", in: 0, out: 0 });
  return {
    sales: [sale(3, lastSale), sale(2, lastSale - DAY), sale(1, lastSale - 2 * DAY)],
    expenses: [],
    purchases: [
      { id: "PUR-1007", supplier: "Wilmar Africa Ltd (Frytol)", date: "Nov 1, 2026", items: [{ product: "Frytol Cooking Oil 5L", qty: 10, cost: 110 }], itemCount: 1, total: 1100, paid: 1100, due: 0, status: "paid" as const },
    ],
    products: [
      product(1, "Frytol Cooking Oil 5L", 110, 135, 24),
      product(2, "Indomie Instant Noodles", 70, 85, 48),
      product(3, "Ideal Milk 160g", 9.5, 12, 8),
      product(6, "Key Soap Bar", 11, 14, 0), // out of stock: cannot be sold
      product(7, "Annapurna Salt 1kg", 6, 9, 3),
      product(9, "Tailoring", 0, 40, 0, "service"), // a service: not sold by the demo
    ],
    accounts: [account("cash", "Cash Drawer", cash), account("bkash", "MTN MoMo", 8420), account("nagad", "Telecel Cash", 3150), account("bank", "Ecobank Ghana", 24500)],
    customers: [
      { id: 1, name: "Kwame Mensah", nameBn: "Kwame Mensah", phone: "024 412 3456", totalPurchases: 0, due: 850, visits: 1, lastVisit: "Today", status: "regular" as const, rating: 5, avatar: "KM" },
    ],
  };
}

/** The same records as the statements read them, with the books opened on `openedAt`. */
function books(shop: DemoRecords, openingCapital: number, openedAt: number): BooksData {
  return {
    sales: shop.sales,
    expenses: shop.expenses,
    purchases: shop.purchases,
    products: shop.products,
    customers: shop.customers,
    suppliers: [],
    accounts: shop.accounts,
    ledger: [],
    fixedAssets: [],
    openingCapital,
    openedAt: new Date(openedAt).toISOString(),
  };
}

// ------------------------------------------------------------------
console.log("\n1. A shop that was last opened three weeks ago");
{
  const last = at(2026, 11, 26, 18, 40);
  const NOW = at(2026, 12, 17, 23, 30);
  const before = staleShop(last);
  // The books were opened before the gap, so every cedi the demo moves is inside the cash flow
  const opened = at(2026, 11, 20, 9);
  const capital = computeOpeningCapital({ ...books(before, 0, opened) }, NOW);
  const openingCashBefore = buildCashFlow(books(before, capital, opened), null, NOW).openingCash;

  const run = continueDemo(before, null, NOW)!;
  assert(run !== null, "History is continued");
  const after = applyDemoRun(before, run);

  const days = new Set(run.sales.map(s => new Date(time(s)).toDateString()));
  let missing = 0;
  for (let t = last + DAY; t <= NOW; t += DAY) if (!days.has(new Date(t).toDateString())) missing++;
  assert(missing === 0, "Every day since the last sale has sales", missing);
  assert(run.sales.every(s => time(s) > last && time(s) <= NOW), "No sale before the last one on record, none in the future");
  assert(run.sales.some(s => sameDay(time(s), NOW)), "Today has sales");
  assert(run.expenses.some(e => sameDay(time(e), NOW)), "Today has an expense");
  assert(run.sales.every((s, i) => i === 0 || time(run.sales[i - 1]) >= time(s)), "New sales come newest first");
  assert(after.sales[0] === run.sales[0] && after.sales.length === before.sales.length + run.sales.length, "They go on top of the sales already there");

  const numbers = [...run.sales].reverse().map(s => parseInt(s.invoiceNo.replace(/\D/g, ""), 10));
  assert(numbers[0] === 1004 && numbers.every((n, i) => i === 0 || n === numbers[i - 1] + 1), "Invoice numbers follow on from INV-1003, oldest first");
  assert(new Set(after.sales.map(s => s.id)).size === after.sales.length, "Every sale id is unique");
  assert(new Set(after.expenses.map(e => e.id)).size === after.expenses.length, "Every expense id is unique");

  const sold = new Set(run.sales.flatMap(s => s.items.map(i => i.productId)));
  assert(!sold.has(6) && !sold.has(9), "Nothing out of stock and no service is sold");
  assert(run.sales.every(s => s.items.every(i => i.qty + (i.freeQty || 0) <= (before.products.find(p => p.id === i.productId)?.stock || 0))), "No sale takes more than is on the shelf");
  assert(run.sales.every(s => s.due === 0 && s.paid === s.grandTotal && s.grandTotal > 0), "Every sale is paid in full");
  assert(run.sales.every(s => near(s.cogs || 0, s.items.reduce((sum, i) => sum + (i.buyPrice || 0) * (i.qty + (i.freeQty || 0)), 0))), "Each sale's cost is its goods at buying price");

  // Books
  const sheet = buildBalanceSheet(books(after, capital, opened), NOW);
  assert(sheet.balanced && sheet.difference === 0, "Assets = liabilities + capital, with nothing unexplained", sheet.difference);
  assert(stockAtCost(after.products) === stockAtCost(before.products), "Stock on the shelf did not move");
  const restocks = run.purchases;
  assert(restocks.every(p => p.supplier === DEMO_SUPPLIER && p.due === 0 && p.status === "paid" && near(p.total, p.items.reduce((sum, i) => sum + i.qty * i.cost, 0))), "Restocks are paid in full and add up");
  const costOf = (day: string) => run.sales.filter(s => new Date(time(s)).toDateString() === day).reduce((sum, s) => sum + (s.cogs || 0), 0);
  assert(restocks.every(p => near(p.total, costOf(new Date(p.date).toDateString()))), "Each day's restock is exactly what that day's sales cost");
  assert(new Set(restocks.map(p => p.id)).size === restocks.length && restocks.every(p => !before.purchases.some(x => x.id === p.id)), "Restocks get purchase numbers of their own");

  const flow = buildCashFlow(books(after, capital, opened), null, NOW);
  assert(near(flow.openingCash, openingCashBefore), "Cash at the start of the books is unchanged: every cedi that moved is on record", [flow.openingCash, openingCashBefore]);
  const moved = Object.values(run.money).reduce((sum, m) => sum + m.in - m.out, 0);
  const cashOf = (s: DemoRecords) => s.accounts.reduce((sum, a) => sum + a.balance, 0);
  assert(near(cashOf(after) - cashOf(before), moved), "Account balances moved by what was received less what was paid");
  const pl = buildProfitAndLoss(books(after, capital, opened), { start: last + 1, end: NOW + 1 }, NOW);
  assert(near(moved, pl.netProfit), "…which is the profit of those days (all of it in cash)", [moved, pl.netProfit]);
  assert(after.accounts.every(a => a.balance >= 0), "No account is overdrawn");

  // Bills
  const dec = run.expenses.filter(e => new Date(time(e)).getMonth() === 11);
  const salaries = run.expenses.filter(e => e.category === "Salary");
  assert(salaries.length === 1 && new Date(time(salaries[0])).getDate() === 28 && new Date(time(salaries[0])).getMonth() === 10, "The salary of 28 November is booked, December's is not due yet");
  assert(dec.filter(e => e.category === "Shop Rent").length === 1, "December has one rent");
  assert(dec.filter(e => e.category === "Electricity").length === 1 && dec.filter(e => e.category === "Marketing").length === 1, "…one electricity bill and one marketing bill");
  assert(run.expenses.every(e => e.type === "operational" && !!e.paidFrom && e.amount > 0), "Every expense is a paid shop cost");

  // Same input, same output
  const again = continueDemo(staleShop(last), null, NOW)!;
  assert(JSON.stringify(again) === JSON.stringify(run), "The same day always trades the same way");
}

// ------------------------------------------------------------------
console.log("\n2. Opening the app again");
{
  const last = at(2026, 12, 16, 19, 50);
  const morning = at(2026, 12, 17, 10, 0);
  const evening = at(2026, 12, 17, 21, 0);
  const shop0 = staleShop(last);
  const opened = at(2026, 12, 1, 9);
  const capital = computeOpeningCapital({ ...books(shop0, 0, opened) }, morning);

  const first = continueDemo(shop0, null, morning)!;
  const shop1 = applyDemoRun(shop0, first);
  assert(continueDemo(shop1, first.until, morning) === null, "Nothing is added twice for the same moment");
  assert(continueDemo(shop1, null, morning) === null, "…even when the last run was not remembered");

  const second = continueDemo(shop1, first.until, evening)!;
  const shop2 = applyDemoRun(shop1, second);
  assert(second.sales.length > 0 && second.sales.every(s => time(s) > morning && time(s) <= evening), "Later the same day, only the sales since then are added");
  assert(new Set(shop2.sales.map(s => s.id)).size === shop2.sales.length, "No sale appears twice");
  const todays = shop2.purchases.filter(p => p.supplier === DEMO_SUPPLIER && sameDay(new Date(p.date).getTime(), evening));
  assert(todays.length === 1, "The day still has one restock: the morning's, with the afternoon added", todays.length);
  const todayCost = shop2.sales.filter(s => sameDay(time(s), evening)).reduce((sum, s) => sum + (s.cogs || 0), 0);
  assert(near(todays[0].total, todayCost) && near(todays[0].paid, todayCost), "…and it covers the whole day's cost");
  assert(buildBalanceSheet(books(shop2, capital, opened), evening).balanced, "The books still balance");
  assert(shop2.expenses.filter(e => e.category === "Transport" && sameDay(time(e), evening)).length === 1, "The trip to the market is booked once");

  // A sale made by hand moves the starting point on
  const byHand = { ...shop1.sales[0], id: "sale-1765972800000", invoiceNo: "INV-9000", createdAt: new Date(at(2026, 12, 17, 15, 0)).toISOString() };
  const third = continueDemo({ ...shop1, sales: [byHand, ...shop1.sales] }, first.until, evening)!;
  assert(third.sales.every(s => time(s) > at(2026, 12, 17, 15, 0)), "After a sale made by hand, the demo only adds later ones");
  assert(third.sales[third.sales.length - 1].invoiceNo === "INV-9001", "…numbered after it");
}

// ------------------------------------------------------------------
console.log("\n3. Overnight, and a new month");
{
  const last = at(2026, 11, 30, 22, 0);
  const shop = staleShop(last);
  const night = continueDemo(shop, null, at(2026, 12, 1, 0, 45))!;
  assert(!night.sales.some(s => sameDay(time(s), at(2026, 12, 1))), "At 12:45 at night the shop is shut, so the new day has no sale yet");
  assert(!night.expenses.some(e => sameDay(time(e), at(2026, 12, 1))), "…and no cost yet");
  const shopNight = applyDemoRun(shop, night);
  const morning = continueDemo(shopNight, night.until, at(2026, 12, 1, 9, 0))!;
  assert(morning.sales.some(s => sameDay(time(s), at(2026, 12, 1))), "By 9 in the morning the new day already has a sale");
  assert(morning.expenses.some(e => sameDay(time(e), at(2026, 12, 1))), "…and a small cost");
  assert(!morning.expenses.some(e => e.category === "Shop Rent"), "The rent is not booked before its hour");
  assert(
    morning.sales.every(s => { const h = new Date(time(s)).getHours(); return h >= 6 && h < 24; }),
    "Every sale it adds falls inside shop hours"
  );
  const shop1 = applyDemoRun(shopNight, morning);
  const noon = continueDemo(shop1, morning.until, at(2026, 12, 1, 12, 0))!;
  const shop2 = applyDemoRun(shop1, noon);
  assert(shop2.expenses.filter(e => e.category === "Shop Rent").length === 1 && !shop2.expenses.some(e => e.category === "Salary"), "By noon on the 1st the rent is booked once; salaries wait for the 28th");
  const later = continueDemo(shop2, noon.until, at(2026, 12, 29, 12, 0))!;
  const shop3 = applyDemoRun(shop2, later);
  assert(shop3.expenses.filter(e => e.category === "Shop Rent").length === 1 && shop3.expenses.filter(e => e.category === "Salary").length === 1, "By the 29th: still one rent, and one salary");

  // A bill already on record this month (from the demo's seed, or entered by hand) is not repeated
  const withRent = staleShop(last);
  withRent.expenses.push({ id: "EXP-2", category: "Shop Rent", categoryBn: "Rent", amount: 2500, date: "Dec 1, 2026", createdAt: new Date(at(2026, 12, 1, 8, 0)).toISOString(), paidFrom: "MTN MoMo", note: "", type: "operational" });
  const run = continueDemo(withRent, null, at(2026, 12, 2, 12, 0))!;
  assert(!run.expenses.some(e => e.category === "Shop Rent") && run.expenses.some(e => e.category === "Transport"), "Rent already paid this month is not booked again; the day's costs still are");
}

// ------------------------------------------------------------------
console.log("\n4. Money");
{
  // The cash drawer holds ₵212.75: the salary has to come from an account that can pay it
  const last = at(2026, 11, 27, 22, 0);
  const payday = at(2026, 11, 28, 20, 0);
  const poor = staleShop(last, 212.75);
  const run = continueDemo(poor, null, payday)!;
  const after = applyDemoRun(poor, run);
  const salary = run.expenses.find(e => e.category === "Salary");
  assert(!!salary && salary.paidFrom !== "Cash Drawer", "A salary the drawer cannot pay comes from a fuller account", salary?.paidFrom);
  assert(after.accounts.every(a => a.balance >= 0), "No account goes below zero");
  const opened = at(2026, 11, 1, 9);
  const capital = computeOpeningCapital({ ...books(poor, 0, opened) }, payday);
  assert(buildBalanceSheet(books(after, capital, opened), payday).balanced, "The books balance");

  // A shop with no money at all: bills it cannot pay are left out, trading still balances
  const broke = staleShop(last, 0);
  broke.accounts.forEach(a => (a.balance = 0));
  const thin = continueDemo(broke, null, payday)!;
  const thinAfter = applyDemoRun(broke, thin);
  assert(thinAfter.accounts.every(a => a.balance >= 0), "With empty accounts, nothing is overdrawn");
  assert(!thin.expenses.some(e => e.category === "Salary"), "…and a salary nobody can pay is not booked");
  const brokeCapital = computeOpeningCapital({ ...books(broke, 0, opened) }, payday);
  assert(buildBalanceSheet(books(thinAfter, brokeCapital, opened), payday).balanced, "…and the books still balance");
}

// ------------------------------------------------------------------
console.log("\n5. Shops the demo must leave alone");
{
  const NOW = at(2026, 12, 17, 12, 0);
  const last = at(2026, 12, 10, 12, 0);
  const own = staleShop(last);
  own.sales = own.sales.map((s, i) => ({ ...s, id: `sale-${1765000000000 + i}` }));
  assert(!isDemoShop(own.sales) && continueDemo(own, null, NOW) === null, "A shop with only its own sales gets nothing added");
  const empty = staleShop(last);
  empty.sales = [];
  assert(continueDemo(empty, null, NOW) === null, "A shop with no sales gets nothing added");
  const bare = staleShop(last);
  bare.products = bare.products.map(p => ({ ...p, stock: 0 }));
  assert(continueDemo(bare, null, NOW) === null, "A shop with nothing on the shelf gets nothing added");
  const noAccounts = staleShop(last);
  noAccounts.accounts = [];
  assert(continueDemo(noAccounts, null, NOW) === null, "A shop with no cash accounts gets nothing added");
  assert(continueDemo(staleShop(NOW + DAY), null, NOW) === null, "A last sale dated in the future adds nothing");

  // A very long gap is filled for the last sixty days only
  const old = continueDemo(staleShop(at(2026, 6, 1)), null, NOW)!;
  const oldest = Math.min(...old.sales.map(time));
  assert(oldest >= NOW - 60 * DAY && oldest < NOW - 59 * DAY, "After a long gap, the last sixty days are filled", new Date(oldest).toString());

  // A clock that was set forward and back again does not block it for good
  assert(continueDemo(staleShop(last), NOW + 30 * DAY, NOW) !== null, "A remembered time in the future is ignored");
}

// ------------------------------------------------------------------
console.log("\n6. The day's small costs");
{
  let total = 0;
  let days = 0;
  const ids = new Set<string>();
  let badTime = 0;
  for (let d = 0; d < 120; d++) {
    const day = new Date(2026, 8, 1 + d);
    const costs = runningCosts(day);
    days += costs.length > 0 ? 1 : 0;
    costs.forEach(c => {
      total += c.amount;
      ids.add(demoCostId(c));
      if (new Date(c.at).toDateString() !== day.toDateString()) badTime++;
    });
  }
  assert(days === 120, "Every day has at least one small cost");
  assert(badTime === 0, "Each is paid on its own day");
  assert(total / 120 > 20 && total / 120 < 45, "They average ₵20–45 a day", total / 120);
  const count = Array.from({ length: 120 }, (_, d) => runningCosts(new Date(2026, 8, 1 + d)).length).reduce((a, b) => a + b, 0);
  assert(ids.size === count, "Each has an id of its own");
}

// ------------------------------------------------------------------
console.log("\n7. Taking the demo's entries back out (when its rules change)");
{
  const last = at(2026, 11, 26, 18, 40);
  const NOW = at(2026, 12, 17, 23, 30);
  const before = staleShop(last);
  const opened = at(2026, 11, 20, 9);
  const capital = computeOpeningCapital({ ...books(before, 0, opened) }, NOW);
  const cashOf = (s: { accounts: Array<{ balance: number }> }) => s.accounts.reduce((sum, a) => sum + a.balance, 0);
  assert(removeDemoTail(before) === null, "A shop the demo has not added to: nothing to take out");

  const traded = applyDemoRun(before, continueDemo(before, null, NOW)!);
  const clean = removeDemoTail(traded)!;
  assert(JSON.stringify(clean.sales) === JSON.stringify(before.sales), "Its sales are gone, the others untouched");
  assert(clean.expenses.length === 0 && JSON.stringify(clean.purchases) === JSON.stringify(before.purchases), "Its costs and restocks are gone");
  assert(clean.accounts.every((a, i) => near(a.balance, before.accounts[i].balance) && near(a.in, 0) && near(a.out, 0)), "Every account is back where it was", clean.accounts.map(a => a.balance));
  assert(buildBalanceSheet(books({ ...traded, ...clean }, capital, opened), NOW).balanced, "The books balance without them");

  // Trading those days again gives a full, balanced history with no entry twice
  const again = applyDemoRun({ ...traded, ...clean }, continueDemo({ ...traded, ...clean }, null, NOW)!);
  assert(JSON.stringify(again.sales) === JSON.stringify(traded.sales), "Trading those days again gives the same history");
  assert(buildBalanceSheet(books(again, capital, opened), NOW).balanced, "…and balanced books");

  // A sale made by hand in the middle: what the demo did before it stays, what it did after goes
  const mid = at(2026, 12, 10, 15, 0);
  const byHand = { ...before.sales[0], id: "sale-1765357200000", invoiceNo: "INV-9000", createdAt: new Date(mid).toISOString(), date: "Dec 10, 2026" };
  const first = applyDemoRun(before, continueDemo(before, null, mid - 1000)!);
  const withHand = { ...first, sales: [byHand, ...first.sales], accounts: first.accounts.map(a => (a.id === "cash" ? { ...a, balance: a.balance + 135 - 110 } : a)) };
  // (the hand sale took ₵110 of stock: for the books it is enough that cash and profit both rose by its margin here)
  const capital2 = computeOpeningCapital({ ...books(withHand, 0, opened) }, NOW);
  const second = applyDemoRun(withHand, continueDemo(withHand, mid - 1000, NOW)!);
  const cut = removeDemoTail(second)!;
  assert(cut.sales.every(s => !/^sale-d/.test(s.id) || time(s) < mid), "After a sale made by hand, only the demo's later entries are taken out");
  assert(cut.sales.filter(s => /^sale-d/.test(s.id)).length === first.sales.filter(s => /^sale-d/.test(s.id)).length, "…everything it did before that sale stays");
  assert(cut.expenses.every(e => time(e) < mid), "…and so do the earlier costs");
  assert(near(cashOf(cut), cashOf(withHand)), "Cash is back to what it was at that sale", [cashOf(cut), cashOf(withHand)]);
  assert(buildBalanceSheet(books({ ...second, ...cut }, capital2, opened), NOW).balanced, "The books balance");
  const midDay = cut.purchases.find(p => p.supplier === DEMO_SUPPLIER && sameDay(new Date(p.date).getTime(), mid));
  const midCost = cut.sales.filter(s => /^sale-d/.test(s.id) && sameDay(time(s), mid)).reduce((sum, s) => sum + (s.cogs || 0), 0);
  assert(midCost > 0 ? !!midDay && near(midDay.total, midCost) && near(midDay.items.reduce((sum, i) => sum + i.qty * i.cost, 0), midCost) : !midDay, "The restock of that day keeps exactly the morning's goods", [midDay?.total, midCost]);

  // Money that was moved to another account since: nothing ends up below zero, and no cedi is lost
  const moved = { ...traded, accounts: traded.accounts.map(a => (a.id === "bkash" ? { ...a, balance: 0 } : a.id === "bank" ? { ...a, balance: a.balance + traded.accounts.find(x => x.id === "bkash")!.balance } : a)) };
  const back = removeDemoTail(moved)!;
  assert(back.accounts.every(a => a.balance >= -0.005), "An account emptied since is not pushed below zero");
  assert(near(cashOf(back), cashOf(before)), "…and the total is still what it was", [cashOf(back), cashOf(before)]);
}

// ------------------------------------------------------------------
console.log("\n8. A restock somebody has put right, or deleted, is left alone");
{
  const last = at(2026, 12, 16, 18, 0);
  const morning = at(2026, 12, 17, 14, 0);
  const evening = at(2026, 12, 17, 21, 0);
  const shop0 = staleShop(last);
  const opened = at(2026, 12, 1, 9);
  const capital = computeOpeningCapital({ ...books(shop0, 0, opened) }, morning);
  const shop1 = applyDemoRun(shop0, continueDemo(shop0, null, morning)!);
  const restock = shop1.purchases.find(p => p.supplier === DEMO_SUPPLIER && sameDay(new Date(p.date).getTime(), morning))!;

  // The owner says: that was bought on credit
  const change = (after: NewPurchase | null) => {
    const fix = fixPurchase(restock, after, { ...shop1, batches: [], suppliers: [], ledger: [] }, morning);
    const purchases = shop1.purchases.flatMap(p => (p !== restock ? [p] : fix.record ? [fix.record] : []));
    return { shop: { ...shop1, products: fix.products, accounts: fix.accounts, purchases }, suppliers: fix.suppliers, ledger: fix.posts.map((p, i) => ({ ...p, id: `L${i}` })) };
  };
  const inOrder = (c: ReturnType<typeof change>, shop: DemoRecords) => buildBalanceSheet({ ...books(shop, capital, opened), suppliers: c.suppliers, ledger: c.ledger }, evening).balanced;
  const credit = change({ supplier: DEMO_SUPPLIER, invoiceNo: restock.invoiceNo, date: restock.date, items: restock.items, paid: 0, paymentMethod: "cash" });
  assert(credit.suppliers.length === 1 && near(credit.suppliers[0].due, restock.total) && inOrder(credit, credit.shop), "Put on credit: the wholesaler is owed for it");
  const later = applyDemoRun(credit.shop, continueDemo(credit.shop, morning, evening)!);
  const todays = later.purchases.filter(p => p.supplier === DEMO_SUPPLIER && sameDay(new Date(p.date).getTime(), evening));
  assert(todays.length === 2 && todays.some(p => p.id === restock.id && near(p.due, restock.total)), "The rest of the day's goods go on a restock of their own", todays.map(p => [p.id, p.total, p.due]));
  assert(inOrder(credit, later), "The books still balance in the evening");
  const kept = removeDemoTail(later);
  assert(!kept || inOrder(credit, { ...later, ...kept }), "…and when the demo's rules change");
  assert(!kept || kept.purchases.some(p => p.id === restock.id && near(p.due, restock.total)), "What was put right is not rewritten");

  const deleted = change(null);
  assert(near(deleted.shop.accounts.reduce((sum, a) => sum + a.balance, 0) - shop1.accounts.reduce((sum, a) => sum + a.balance, 0), restock.total), "Deleted: its money is back");
  const after = applyDemoRun(deleted.shop, continueDemo(deleted.shop, morning, evening)!);
  assert(inOrder(deleted, deleted.shop) && inOrder(deleted, after), "The books balance, then and in the evening");
  const cut = removeDemoTail(after);
  assert(!cut || inOrder(deleted, { ...after, ...cut }), "…and when the demo's rules change");
}

console.log("\n9. What a customer bought");
{
  const yaw = { id: 5, name: "Yaw Addo", phone: "054 662 3120", totalPurchases: 100, visits: 1, due: 0 } as Customer;
  const esi = { ...yaw, id: 6, name: "Esi", phone: "020 000 0000", totalPurchases: 900, visits: 9 };
  const sale = (customer: string, grandTotal: number, more = {}) => ({ id: `s${grandTotal}`, customer, grandTotal, due: 0, paid: grandTotal, items: [], ...more }) as unknown as Sale;
  const sales = [sale("Yaw Addo", 60), sale("Yaw Addo", 90), sale("Yaw A.", 25, { customerPhone: "054 662 3120" }), sale("Yaw Addo", -15, { returnOf: "s60" }), sale("Walk-in Customer", 500), sale("Esi", 40)];
  const [y, e] = withBought([yaw, esi], sales);
  assert(near(y.totalPurchases, 160) && y.visits === 3, "Raised to the sales on record, less what came back", y);
  assert(e === esi, "More than the record tells, from before it: left as it is");
  assert(withBought([y, e], sales)[0] === y, "Working it out again changes nothing");
}

console.log(`\nResults: ${passed} passed, ${failed} failed.\n`);
if (failed > 0) process.exit(1);
