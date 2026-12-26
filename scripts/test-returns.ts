/**
 * Tests for goods that come back (src/utils/returns.ts) and for batches with a
 * date (src/utils/stock.ts). A sale returned in parts has to end at zero in every
 * amount, and the books have to stay in balance after each step.
 */

import { linesLeft, planReturn, putBack, returnRecord, returnState } from "../src/utils/returns.ts";
import { mixIn } from "../src/utils/averageCost.ts";
import { standing } from "../src/utils/debts.ts";
import { daysToExpiry, moveBatches, takeFromBatches, type Batch } from "../src/utils/stock.ts";
import { buildBalanceSheet, buildCashFlow, buildProfitAndLoss, computeOpeningCapital, type BooksData, type LedgerEntry } from "../src/utils/financialStatements.ts";
import { calculateStockMovements, collectCashDiscounts, collectNonCashDiscounts, computePeriodMetrics, productSalesRate } from "../src/utils/erpCalculations.ts";
import type { Customer, Product, Sale } from "../src/context/AppContext.tsx";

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
const near = (a: number | undefined, b: number, by = 0.005) => Math.abs((a ?? NaN) - b) < by;
const r2 = (n: number) => Math.round(n * 100) / 100;

const product = (id: number, name: string, buyPrice: number, sellPrice: number, stock: number, more: Partial<Product> = {}): Product => ({
  id, name, nameBn: name, sku: `P-${id}`, category: "Grocery", buyPrice, sellPrice, stock, min: 5, unit: "pcs", status: "in-stock", ...more,
});

/** A small shop that books a sale and a return the way the app does. */
class Shop {
  products: Product[];
  sales: Sale[] = [];
  customers: Customer[] = [];
  ledger: LedgerEntry[] = [];
  cash = 1000;
  batches: Batch[] = [];
  opening: number;
  constructor(products: Product[]) {
    this.products = products;
    this.opening = computeOpeningCapital(this.data());
  }
  data(): Omit<BooksData, "openingCapital" | "openedAt"> {
    return {
      sales: this.sales, expenses: [], purchases: [], products: this.products, customers: this.customers, suppliers: [],
      accounts: [{ balance: this.cash }], ledger: this.ledger, fixedAssets: [],
    } as never;
  }
  books(): BooksData {
    return { ...this.data(), openingCapital: this.opening, openedAt: "2026-01-01T00:00:00.000Z" } as BooksData;
  }
  difference() {
    return buildBalanceSheet(this.books()).difference;
  }
  sell(lines: Array<{ id: number; qty: number; price?: number; free?: number }>, opts: { discount?: number; paid?: number; service?: number; vat?: boolean; customer?: string } = {}) {
    const items = lines.map(l => {
      const p = this.products.find(x => x.id === l.id)!;
      const price = l.price ?? p.sellPrice;
      const from = takeFromBatches(this.batches, p.id, l.qty + (l.free || 0), p.stock, Date.now());
      this.batches = moveBatches(this.batches, from);
      return {
        productId: p.id, name: p.name, nameBn: p.nameBn, qty: l.qty, price, originalPrice: p.sellPrice, buyPrice: p.buyPrice,
        discount: Math.max(0, (p.sellPrice - price) * l.qty), freeQty: l.free, freeItemValue: l.free ? p.sellPrice : undefined, batches: from.length ? from : undefined,
      };
    });
    const subtotal = items.reduce((s, i) => s + i.qty * i.price, 0);
    const grandTotal = r2(subtotal - (opts.discount || 0) + (opts.service || 0));
    const paid = opts.paid ?? grandTotal;
    let cogs = 0;
    this.products = this.products.map(p => {
      const out = items.filter(i => i.productId === p.id).reduce((s, i) => s + i.qty + (i.freeQty || 0), 0);
      if (!out || p.type === "service") return p;
      const stock = Math.max(0, p.stock - out);
      cogs += (p.stock - stock) * p.buyPrice;
      return { ...p, stock };
    });
    const net = grandTotal / 1.219;
    const sale = {
      id: `sale-${this.sales.length + 1}`, invoiceNo: `INV-${1001 + this.sales.length}`, customer: opts.customer || "Walk-in Customer", items, subtotal,
      discount: opts.discount || 0, cashDiscount: opts.discount || 0, nonCashDiscount: items.reduce((s, i) => s + (i.freeQty || 0) * (i.freeItemValue || 0), 0),
      priceReduction: items.reduce((s, i) => s + i.discount, 0), serviceCharge: opts.service, vat: opts.vat ? r2(grandTotal - net) : 0,
      tax: opts.vat ? { vat: r2(net * 0.15 * 1.06), nhil: r2(net * 0.025), getfund: r2(net * 0.025), total: r2(grandTotal - net) } : undefined,
      grandTotal, paid, due: r2(grandTotal - paid), paymentMethod: "cash", date: "Dec 20, 2026", time: "10:00 AM", createdAt: "2026-12-20T10:00:00.000Z",
      status: "completed", cogs, costMissing: 0,
    } as Sale;
    this.sales = [sale, ...this.sales];
    this.cash = r2(this.cash + paid);
    if (sale.due > 0) this.customers = [...this.customers, { id: 1, name: sale.customer, due: sale.due } as Customer];
    return sale;
  }
  /** What AppContext's returnSale does with the plan. */
  takeBack(sold: Sale, qty: number[], damaged = false, asCredit = false) {
    const sale = standing(this.customers, this.sales, this.ledger)(sold);
    const holder = this.customers.find(c => c.name === sale.customer);
    const plan = planReturn(sale, qty, { sales: this.sales, products: this.products, customer: holder }, damaged);
    if (!plan) return null;
    const offDue = asCredit ? Math.min(plan.total, holder?.due || 0) : plan.offDue;
    this.products = putBack(this.products, plan);
    const n = this.ledger.length;
    if (plan.shelf.size) {
      this.ledger = [
        { id: `L${n}`, kind: "capital_kind", amount: plan.gift, at: "2026-12-21T10:00:00.000Z" },
        { id: `M${n}`, kind: "stock_adjust", amount: plan.worth - plan.gift - plan.cost, at: "2026-12-21T10:00:00.000Z" },
        ...this.ledger,
      ];
    }
    this.batches = moveBatches(this.batches, plan.batches);
    this.cash = r2(this.cash - (plan.total - offDue));
    this.customers = this.customers.map(c => (c === holder ? { ...c, due: r2(c.due - offDue) } : c));
    const back = { ...sale, ...returnRecord(plan, offDue), id: `sale-${this.sales.length + 1}`, returnOf: sale.id, createdAt: "2026-12-21T10:00:00.000Z", date: "Dec 21, 2026" } as Sale;
    this.sales = [back, ...this.sales];
    return { plan, back };
  }
}

const range = { start: new Date(2026, 11, 1).getTime(), end: new Date(2027, 0, 1).getTime() };
const zeroAll = (shop: Shop, sale: Sale) => {
  const all = shop.sales.filter(s => s.id === sale.id || s.returnOf === sale.id);
  const keys = ["subtotal", "discount", "cashDiscount", "nonCashDiscount", "priceReduction", "vat", "grandTotal", "cogs"] as const;
  const left = keys.map(k => [k, r2(all.reduce((s, x) => s + (x[k] || 0), 0))]).filter(([, n]) => n !== 0);
  const units = all.flatMap(s => s.items).reduce((s, i) => s + i.qty + (i.freeQty || 0), 0);
  return left.length === 0 && units === 0 ? null : { left, units };
};

console.log("\n1. A wrong sale is cancelled");
{
  const shop = new Shop([product(1, "Milo", 30, 40, 50), product(2, "Rice", 80, 100, 20)]);
  const before = { products: shop.products, cash: shop.cash };
  const sale = shop.sell([{ id: 1, qty: 3, price: 38 }, { id: 2, qty: 1, free: 1 }], { discount: 4 });
  assert(near(shop.difference(), 0), "The books balance after the sale", shop.difference());
  assert(near(sale.grandTotal, 210), "3 Milo at 38 and 1 Rice, less 4", sale.grandTotal);
  const done = shop.takeBack(sale, [3, 1])!;
  assert(done.plan.last && near(done.plan.total, 210) && near(done.plan.money, 210), "All of it is given back", done.plan);
  assert(shop.products.every((p, i) => p.stock === before.products[i].stock) && shop.cash === before.cash, "Stock and cash are what they were");
  assert(zeroAll(shop, sale) === null, "Sale and return cancel out in every amount", zeroAll(shop, sale));
  assert(returnState(sale, shop.sales) === "all", "The sale counts as cancelled");
  assert(near(shop.difference(), 0), "The books still balance", shop.difference());
  const pl = buildProfitAndLoss(shop.books(), range);
  assert(near(pl.sales, 0) && near(pl.netProfit, 0) && pl.salesCount === 1, "Nothing earned, and one sale in the count", pl);
  assert(planReturn(sale, [1, 1], { sales: shop.sales, products: shop.products }) === null, "It cannot come back a second time");
}

console.log("\n2. Returned one by one");
{
  const shop = new Shop([product(1, "Soap", 3.35, 7.99, 40), product(2, "Milk", 5.1, 6.45, 40)]);
  const sale = shop.sell([{ id: 1, qty: 3, price: 7.5, free: 1 }, { id: 2, qty: 4 }], { discount: 3.33, service: 1.17, vat: true });
  for (const qty of [[1, 0], [0, 1], [1, 2], [0, 0], [5, 5]]) shop.takeBack(sale, qty);
  assert(zeroAll(shop, sale) === null, "Four returns take off exactly what the sale had", zeroAll(shop, sale));
  assert(near(shop.cash, 1000), "All the money went back", shop.cash);
  assert(shop.products[0].stock === 40 && shop.products[1].stock === 40, "All the goods are back, the free one too");
  assert(near(shop.difference(), 0), "The books balance", shop.difference());
  const tax = shop.sales.reduce((s, x) => s + (x.tax?.total || 0), 0);
  assert(near(tax, 0), "No VAT is left to pay on it", tax);
  assert(shop.sales.filter(s => s.returnOf).length === 4, "A return of nothing is not written down");
}

console.log("\n3. Bought on credit");
{
  const shop = new Shop([product(1, "Rice", 80, 100, 20)]);
  const sale = shop.sell([{ id: 1, qty: 5 }], { paid: 200, customer: "Ama" });
  const one = shop.takeBack(sale, [2])!;
  assert(near(one.plan.offDue, 200) && near(one.plan.money, 0), "Two come back: ₵200 off the ₵300 still owed, no money", one.plan);
  assert(near(shop.customers[0].due, 100) && near(shop.cash, 1200), "Ama owes ₵100 now");
  const two = shop.takeBack(sale, [2])!;
  assert(near(two.plan.offDue, 100) && near(two.plan.money, 100), "Two more: the last ₵100 of the debt, and ₵100 in money", two.plan);
  assert(near(shop.customers[0].due, 0) && near(shop.cash, 1100), "Ama owes nothing");
  assert(near(shop.difference(), 0), "The books balance", shop.difference());

  const paidUp = new Shop([product(1, "Rice", 80, 100, 20)]);
  const s2 = paidUp.sell([{ id: 1, qty: 2 }], { paid: 0, customer: "Yaw" });
  paidUp.customers = paidUp.customers.map(c => ({ ...c, due: 0 })); // paid the debt since
  paidUp.cash += 200;
  const back = paidUp.takeBack(s2, [1])!;
  assert(near(back.plan.offDue, 0) && near(back.plan.money, 100), "Already paid since: the money goes back, no debt below zero", back.plan);

  // Two sales on credit, ₵100 and then ₵60. The ₵100 paid since was for the older one
  const two2 = new Shop([product(1, "Rice", 80, 100, 20), product(2, "Milk", 8, 12, 50)]);
  const older = two2.sell([{ id: 1, qty: 1 }], { paid: 0, customer: "Esi" });
  const newer = two2.sell([{ id: 2, qty: 5 }], { paid: 0, customer: "Esi" });
  two2.sales = two2.sales.map(s => (s.id === older.id ? { ...s, createdAt: "2026-12-10T10:00:00.000Z" } : s));
  two2.customers = [{ id: 1, name: "Esi", due: 60 } as Customer];
  two2.cash += 100;
  const b1 = two2.takeBack(older, [1])!;
  assert(near(b1.plan.money, 100) && near(two2.customers[0].due, 60), "The older one was paid for: its money goes back, the other debt stays", b1.plan);
  const b2 = two2.takeBack(newer, [5])!;
  assert(near(b2.plan.offDue, 60) && near(b2.plan.money, 0) && near(two2.customers[0].due, 0), "The newer one was not: it comes off what she owes", b2.plan);
  assert(near(two2.cash, 1000) && near(two2.difference(), 0), "The drawer is where it began, and the books balance", [two2.cash, two2.difference()]);
}

console.log("\n4. Damaged, or a new buying price");
{
  const shop = new Shop([product(1, "Eggs", 40, 60, 10)]);
  const sale = shop.sell([{ id: 1, qty: 2 }]);
  shop.takeBack(sale, [1], true);
  assert(shop.products[0].stock === 8, "Damaged goods do not go back on the shelf");
  assert(near(shop.difference(), 0), "The books balance", shop.difference());
  assert(near(buildProfitAndLoss(shop.books(), range).netProfit, 60 - 80), "The shop keeps the cost of both and the price of one", buildProfitAndLoss(shop.books(), range).netProfit);

  // One sold at 100, ten bought at 110, then the one comes back
  const dearer = new Shop([product(1, "Oil", 100, 130, 10)]);
  const s2 = dearer.sell([{ id: 1, qty: 1 }]);
  dearer.products = dearer.products.map(p => ({ ...p, ...mixIn(p, 10, 110) }));
  dearer.cash -= 1100;
  assert(near(dearer.difference(), 0) && near(dearer.products[0].buyPrice, 2000 / 19), "The books balance after goods at another price", dearer.difference());
  dearer.takeBack(s2, [1]);
  assert(near(dearer.difference(), 0) && dearer.products[0].stock === 20 && near(dearer.products[0].buyPrice, 105), "It goes back at the 100 it had cost", dearer.products[0]);
  assert(near(buildProfitAndLoss(dearer.books(), range).netProfit, 0), "And nothing was earned by it", buildProfitAndLoss(dearer.books(), range).netProfit);

  // Its cost was a typing mistake, put right since
  const typo = new Shop([product(1, "Oil", 1000, 130, 10)]);
  const s5 = typo.sell([{ id: 1, qty: 1 }]);
  typo.ledger = [{ id: "fix", kind: "stock_adjust", amount: -9 * 900, at: "2026-12-20T12:00:00.000Z" }];
  typo.products = typo.products.map(p => ({ ...p, buyPrice: 100 }));
  typo.takeBack(s5, [1]);
  assert(typo.products[0].buyPrice === 100 && near(typo.difference(), 0), "A cost that was put right since does not come back with the goods", [typo.products[0], typo.difference()]);

  // Nobody knew its cost when it was sold
  const unknown = new Shop([product(1, "Oil", 0, 130, 10)]);
  const s6 = unknown.sell([{ id: 1, qty: 1 }]);
  unknown.ledger = [{ id: "k", kind: "capital_kind", amount: 900, at: "2026-12-20T12:00:00.000Z" }];
  unknown.products = unknown.products.map(p => ({ ...p, buyPrice: 100 }));
  unknown.takeBack(s6, [1]);
  assert(near(unknown.difference(), 0) && near(buildProfitAndLoss(unknown.books(), range).netProfit, 0) && unknown.products[0].buyPrice === 100, "A cost that is known by now is not a profit", unknown.difference());

  const gone = new Shop([product(1, "Oil", 100, 130, 10), product(2, "Haircut", 0, 50, 0, { type: "service" })]);
  const s3 = gone.sell([{ id: 1, qty: 1 }, { id: 2, qty: 1 }]);
  gone.products = gone.products.filter(p => p.id !== 1);
  gone.ledger = [{ id: "d", kind: "stock_adjust", amount: -900, at: "2026-12-20T12:00:00.000Z" }];
  const back = gone.takeBack(s3, [1, 1])!;
  assert(back.plan.shelf.size === 0 && near(back.plan.total, 180), "An item no longer on the list, and a service: only the money goes back", back.plan);
  assert(near(gone.difference(), 0), "The books balance", gone.difference());

  const oversold = new Shop([product(1, "Bread", 10, 15, 2)]);
  const s4 = oversold.sell([{ id: 1, qty: 3 }]);
  oversold.takeBack(s4, [3]);
  assert(near(oversold.difference(), 0), "Sold more than was on record, then returned: the books balance", oversold.difference());
}

console.log("\n5. What the reports say");
{
  const shop = new Shop([product(1, "Milo", 30, 40, 50)]);
  const a = shop.sell([{ id: 1, qty: 4, price: 35, free: 1 }], { discount: 10 });
  shop.sell([{ id: 1, qty: 2 }]);
  shop.takeBack(a, [4]);
  const m = computePeriodMetrics({ sales: shop.sales, expenses: [], range });
  assert(m.salesCount === 2 && near(m.revenue, 80) && near(m.averageBasket, 40), "Two sales, ₵80, ₵40 each", m);
  assert(m.unitsSold === 2 && near(m.cashDiscounts, 0) && near(m.nonCashDiscounts, 0), "The returned units and their discount are gone", m);
  assert(collectCashDiscounts(shop.sales, range).length === 0 && collectNonCashDiscounts(shop.sales, range).length === 0, "No discount listed for goods that came back");
  const move = calculateStockMovements({ products: shop.products, sales: shop.sales, periodDays: 30, referenceDate: new Date(2026, 11, 25) })[0];
  assert(move.quantitySold === 2 && move.freeQuantity === 0, "Stock movement counts what stayed sold", move);
  assert(productSalesRate(shop.products[0], shop.sales, 30, new Date(2026, 11, 25)).unitsSold === 2, "The sales rate too");
  assert(linesLeft(a, shop.sales)[0].qty === 0 && linesLeft(a, shop.sales)[0].free === 0, "Nothing of it is left to return");
}

console.log("\n6. The drawer is counted");
{
  const shop = new Shop([product(1, "Milo", 30, 40, 50)]);
  shop.sell([{ id: 1, qty: 1 }]);
  shop.cash -= 15; // counted ₵15 short
  shop.ledger = [{ id: "c", kind: "drawer_diff", amount: -15, at: "2026-12-21T18:00:00.000Z", accountId: "cash" }];
  assert(near(shop.difference(), 0), "The books balance with ₵15 missing", shop.difference());
  const pl = buildProfitAndLoss(shop.books(), range);
  assert(near(pl.drawerShort, 15) && near(pl.netProfit, 10 - 15), "It is a cost", pl);
  const cf = buildCashFlow(shop.books(), range);
  assert(near(cf.netChange, 40 - 15) && near(cf.openingCash, 1000) && near(cf.closingCash, 1025), "The cash flow ends at what is in the drawer", cf);
}

console.log("\n7. Batches with a date");
{
  const now = new Date(2026, 11, 25, 12).getTime();
  const b = (id: string, qty: number, expiry?: string, at = "2026-12-01"): Batch => ({ id, productId: 1, no: id, expiry, qty, at });
  const list = [b("late", 10, "2027-06-30"), b("soon", 4, "2027-01-05"), b("dead", 3, "2026-12-24"), b("none", 5)];
  assert(JSON.stringify(takeFromBatches(list, 1, 6, 22, now)) === JSON.stringify([{ id: "soon", qty: 4 }, { id: "late", qty: 2 }]), "The first to expire is sold first");
  assert(takeFromBatches(list, 1, 20, 22, now).at(-1)?.id === "dead", "What has expired is touched last", takeFromBatches(list, 1, 20, 22, now));
  assert(takeFromBatches(list, 1, 3, 25, now).length === 0, "Older units with no batch go before any batch");
  assert(takeFromBatches(list, 2, 3, 5, now).length === 0, "Another item's batches are left alone");
  assert(moveBatches(list, [{ id: "soon", qty: 9 }]).find(x => x.id === "soon")!.qty === 0, "A batch never goes below zero");
  assert(daysToExpiry("2026-12-25", now) === 0 && daysToExpiry("2026-12-26", now) === 1 && daysToExpiry("2026-12-24", now) === -1, "Good until the end of its day");

  const shop = new Shop([product(1, "Syrup", 10, 15, 14)]);
  shop.batches = [b("soon", 4, "2099-01-05"), b("late", 10, "2099-06-30")];
  const sale = shop.sell([{ id: 1, qty: 6 }]);
  assert(shop.batches[0].qty === 0 && shop.batches[1].qty === 8, "Six sold: four of the first, two of the next", shop.batches);
  shop.takeBack(sale, [3]);
  assert(shop.batches[0].qty === 1 && shop.batches[1].qty === 10, "Three come back: the last ones taken go back first", shop.batches);
  shop.takeBack(sale, [3]);
  assert(shop.batches[0].qty === 4 && shop.batches[1].qty === 10, "And the rest to where they came from", shop.batches);
}

console.log(`\nResults: ${passed} passed, ${failed} failed.\n`);
if (failed > 0) process.exit(1);
