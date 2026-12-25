/**
 * Tests for putting a saved purchase right or deleting it (src/utils/purchaseFix.ts).
 * A shop that wrote a purchase down wrong and then put it right has to end up
 * exactly like one that wrote it down right at once, and its books have to stay in
 * balance after every step.
 */

import { fixPurchase, itemOf, purchaseMoney, supplierNamed } from "../src/utils/purchaseFix.ts";
import { intoBatch, moveBatches, r3, readExpiry, takeFromBatches, typedExpiry, type Batch } from "../src/utils/stock.ts";
import { buildBalanceSheet, buildCashFlow, buildProfitAndLoss, computeOpeningCapital, type BooksData, type LedgerEntry } from "../src/utils/financialStatements.ts";
import type { CashAccount, NewPurchase, Product, Purchase, PurchaseItem, Sale, Supplier } from "../src/context/AppContext.tsx";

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
const near = (a: number | undefined, b: number, by = 0.006) => Math.abs((a ?? NaN) - b) < by;
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const DAY = "Nov 10, 2026";
const HOUR = 60 * 60 * 1000;
const START = new Date(2026, 10, 10, 8).getTime();

const product = (id: number, name: string, buyPrice: number, sellPrice: number, stock: number): Product => ({
  id, name, nameBn: name, sku: `P-${id}`, category: "Grocery", buyPrice, sellPrice, stock, min: 5, unit: "pcs", status: "in-stock",
});

/** A small shop that books purchases, payments and sales the way the app does (context/AppContext.tsx). */
class Shop {
  now = START;
  products = [product(1, "Rice 5kg", 80, 100, 10), product(2, "Milo 400g", 30, 40, 20), product(3, "Panadol", 2, 3, 0)];
  accounts = [
    { id: "cash", name: "Cash drawer", balance: 1000, in: 0, out: 0 },
    { id: "momo", name: "MTN MoMo", balance: 500, in: 0, out: 0 },
  ] as CashAccount[];
  suppliers: Supplier[] = [{ ...supplierNamed("Kofi Wholesale", { totalPurchases: 0, paid: 0, due: 0 }), id: 1 }, { ...supplierNamed("Ama Stores", { totalPurchases: 0, paid: 0, due: 0 }), id: 2 }];
  purchases: Purchase[] = [];
  sales: Sale[] = [];
  batches: Batch[] = [];
  ledger: LedgerEntry[] = [];
  n = 0;
  opening: number;
  cashAtStart = 1500;
  constructor() {
    this.opening = computeOpeningCapital(this.data(), START);
  }
  data(): Omit<BooksData, "openingCapital"> {
    return {
      sales: this.sales, expenses: [], purchases: this.purchases, products: this.products, customers: [], suppliers: this.suppliers,
      accounts: this.accounts, ledger: this.ledger, fixedAssets: [], openedAt: new Date(START).toISOString(),
    } as never;
  }
  books(): BooksData {
    return { ...this.data(), openingCapital: this.opening };
  }
  tick() {
    this.now += 60 * 1000;
  }
  post(entry: Omit<LedgerEntry, "id" | "at"> & { at?: string }) {
    if (Math.abs(entry.amount) > 0.000001) this.ledger = [{ ...entry, id: `LG-${++this.n}`, at: entry.at || new Date(this.now).toISOString() }, ...this.ledger];
  }
  take(accountId: string, amount: number, ref?: string): number {
    const acc = this.accounts.find(a => a.id === accountId);
    const from = acc ? Math.min(amount, Math.max(0, acc.balance)) : 0;
    this.accounts = this.accounts.map(a => (a.id === accountId ? { ...a, balance: a.balance - from, out: a.out + from } : a));
    this.post({ kind: "capital_in", amount: amount - from, accountId, ref });
    return amount - from;
  }
  /** As bookPurchase does it. */
  buy(p: NewPurchase): Purchase {
    this.tick();
    const total = p.items.reduce((s, i) => s + i.qty * i.cost, 0);
    const id = `PUR-${1001 + this.purchases.length + ++this.n}`;
    const got = new Map<number, { qty: number; cost: number }>();
    let stocked = 0;
    for (const i of p.items) {
      const item = itemOf(i, this.products);
      if (!item) continue;
      got.set(item.id, { qty: (got.get(item.id)?.qty || 0) + i.qty, cost: i.cost });
      stocked += i.qty * i.cost;
      if (i.batchNo || i.expiry) this.batches = intoBatch(this.batches, item.id, i.qty, i.batchNo, i.expiry);
    }
    const items = p.items.map(i => {
      const item = itemOf(i, this.products);
      return item ? { ...i, productId: item.id, was: item.buyPrice } : i;
    });
    let value = 0;
    this.products = this.products.map(x => {
      const g = got.get(x.id);
      if (!g) return x;
      const stock = r3(x.stock + g.qty);
      const buyPrice = g.cost > 0 ? g.cost : x.buyPrice;
      value += stock * buyPrice - Math.max(0, x.stock) * x.buyPrice;
      return { ...x, stock, buyPrice };
    });
    this.post({ kind: "stock_adjust", amount: value - stocked, ref: id });
    this.post({ kind: "purchase_expensed", amount: total - stocked, ref: id });
    const due = Math.max(0, total - p.paid);
    const record: Purchase = {
      id, supplier: p.supplier, date: p.date, items, itemCount: items.length, total, paid: p.paid, due,
      status: due === 0 ? "paid" : p.paid > 0 ? "partial" : "credit", invoiceNo: p.invoiceNo, paidUpfront: p.paid,
      paidFrom: p.paid > 0 ? p.paymentMethod : undefined, createdAt: new Date(p.date).toISOString(),
    };
    if (p.paid > 0) record.ownerPaid = this.take(p.paymentMethod, p.paid, id) || undefined;
    const known = this.suppliers.some(s => s.name.toLowerCase() === p.supplier.toLowerCase());
    this.suppliers = known
      ? this.suppliers.map(s => (s.name.toLowerCase() === p.supplier.toLowerCase() ? { ...s, totalPurchases: s.totalPurchases + total, paid: s.paid + p.paid, due: s.due + due } : s))
      : [supplierNamed(p.supplier, { totalPurchases: total, paid: p.paid, due }), ...this.suppliers];
    this.purchases = [record, ...this.purchases];
    return record;
  }
  /** As recordSupplierPayment does it, for one order. */
  payLater(id: string, amount: number, accountId = "cash") {
    this.tick();
    const order = this.purchases.find(p => p.id === id)!;
    const sup = this.suppliers.find(s => s.name === order.supplier);
    if (!sup) return;
    amount = Math.min(amount, order.due);
    if (!(amount > 0)) return;
    const paid = order.paid + amount;
    const due = Math.max(0, order.total - paid);
    this.purchases = this.purchases.map(p => (p.id === id ? { ...p, paidUpfront: p.paidUpfront ?? p.paid, paid, due, status: due <= 0 ? "paid" : "partial" } : p));
    this.post({ kind: "opening_adjust", amount: -Math.max(0, amount - sup.due), ref: String(sup.id) });
    this.suppliers = this.suppliers.map(s => (s === sup ? { ...s, paid: s.paid + amount, due: Math.max(0, s.due - amount) } : s));
    this.take(accountId, amount);
    this.post({ kind: "supplier_paid", amount, accountId, ref: String(sup.id) });
  }
  sell(id: number, qty: number) {
    this.tick();
    const p = this.products.find(x => x.id === id);
    if (!p || p.stock <= 0) return;
    qty = Math.min(qty, p.stock);
    const from = takeFromBatches(this.batches, id, qty, p.stock, this.now);
    this.batches = moveBatches(this.batches, from);
    const grandTotal = r2(qty * p.sellPrice);
    this.sales = [
      {
        id: `s-${++this.n}`, invoiceNo: "", customer: "Walk-in Customer", date: DAY, time: "", createdAt: new Date(this.now).toISOString(),
        items: [{ productId: id, name: p.name, nameBn: "", qty, price: p.sellPrice, buyPrice: p.buyPrice }], subtotal: grandTotal, discount: 0, vat: 0,
        grandTotal, paid: grandTotal, due: 0, paymentMethod: "cash", status: "paid", cogs: qty * p.buyPrice, costMissing: 0,
      } as unknown as Sale,
      ...this.sales,
    ];
    this.products = this.products.map(x => (x.id === id ? { ...x, stock: r3(x.stock - qty) } : x));
    this.accounts = this.accounts.map(a => (a.id === "cash" ? { ...a, balance: a.balance + grandTotal } : a));
  }
  /** As deleteProduct does it. */
  dropItem(id: number) {
    this.tick();
    const p = this.products.find(x => x.id === id);
    if (!p) return;
    this.products = this.products.filter(x => x.id !== id);
    this.batches = this.batches.filter(b => b.productId !== id);
    this.post({ kind: "stock_adjust", amount: -Math.max(0, p.stock) * p.buyPrice, ref: String(id) });
  }
  /** As correctPurchase does it. */
  fix(id: string, after: NewPurchase | null) {
    this.tick();
    const order = this.purchases.find(p => p.id === id)!;
    const fix = fixPurchase(order, after, this, this.now);
    this.products = fix.products;
    this.batches = fix.batches;
    this.suppliers = fix.suppliers;
    this.accounts = fix.accounts;
    this.purchases = this.purchases.flatMap(p => (p.id !== id ? [p] : fix.record ? [fix.record] : []));
    fix.posts.forEach(p => this.post(p));
    return fix;
  }

  item(id: number) {
    return this.products.find(p => p.id === id)!;
  }
  supplier(name: string) {
    return this.suppliers.find(s => s.name === name);
  }
  cash(id = "cash") {
    return this.accounts.find(a => a.id === id)!.balance;
  }
  profit() {
    return buildProfitAndLoss(this.books(), null, this.now).netProfit;
  }
  flow() {
    return buildCashFlow(this.books(), null, this.now);
  }
  /** What is wrong with the shop, if anything. */
  faults(): string[] {
    const found: string[] = [];
    const sheet = buildBalanceSheet(this.books(), this.now);
    if (!sheet.balanced) found.push(`books are out by ${sheet.difference}`);
    // Every pesewa that moved is in the cash flow, so it still starts at the cash the shop opened with
    if (!near(this.flow().openingCash, this.cashAtStart, 0.02)) found.push(`cash flow starts at ${this.flow().openingCash}`);
    this.products.forEach(p => {
      if (p.stock < 0 || p.buyPrice < 0) found.push(`${p.name}: stock ${p.stock}, price ${p.buyPrice}`);
      const held = r3(this.batches.reduce((s, b) => s + (b.productId === p.id ? b.qty : 0), 0));
      if (held > p.stock + 0.0005) found.push(`${p.name}: ${held} in batches, ${p.stock} on the shelf`);
    });
    this.accounts.forEach(a => a.balance < -0.005 && found.push(`${a.id}: ${a.balance}`));
    this.suppliers.forEach(s => (s.due < 0 || s.paid < 0 || s.totalPurchases < 0) && found.push(`${s.name}: due ${s.due}, paid ${s.paid}`));
    this.purchases.forEach(p => {
      if (p.due < 0 || p.paid < 0 || !near(p.paid + p.due, p.total)) found.push(`${p.id}: ${p.paid} + ${p.due} ≠ ${p.total}`);
      if ((p.ownerPaid || 0) > (p.paidUpfront ?? p.paid) + 0.006) found.push(`${p.id}: the owner covered more than was paid`);
    });
    // A supplier is owed what their orders show
    for (const s of this.suppliers) {
      const owed = this.purchases.filter(p => p.supplier.toLowerCase() === s.name.toLowerCase()).reduce((sum, p) => sum + p.due, 0);
      if (!near(owed, s.due, 0.02)) found.push(`${s.name} is owed ${s.due}, their orders say ${owed}`);
    }
    return found;
  }
}

const buying = (items: PurchaseItem[], paid: number | "all" = "all", more: Partial<NewPurchase> = {}): NewPurchase => ({
  supplier: "Kofi Wholesale", date: DAY, items, paid: paid === "all" ? items.reduce((s, i) => s + i.qty * i.cost, 0) : paid, paymentMethod: "cash", ...more,
});

/** Everything the owner sees that a correction has to get right. */
const seen = (s: Shop) => ({
  stock: s.products.map(p => p.stock),
  price: s.products.map(p => p.buyPrice),
  cash: s.accounts.map(a => r2(a.balance)),
  suppliers: s.suppliers.map(x => [x.name, r2(x.totalPurchases), r2(x.paid), r2(x.due)]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  batches: s.batches.filter(b => b.qty > 0).map(b => [b.productId, b.no, b.expiry || "", b.qty]).sort((a, b) => String(a).localeCompare(String(b))),
  orders: s.purchases.map(p => [p.supplier, r2(p.total), r2(p.paid), r2(p.due), p.status, p.items.map(i => [i.product, i.qty, i.cost, i.was])]),
  profit: s.profit(),
  capital: r2(buildBalanceSheet(s.books(), s.now).capital),
  toSuppliers: s.flow().toSuppliers,
  owner: s.flow().ownerIn,
});
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Written down wrong, then put right, against written down right at once. `between` happens in both. */
function compare(name: string, wrong: NewPurchase, right: NewPurchase | null, between: (s: Shop, id: string | undefined) => void = () => {}) {
  const a = new Shop();
  const first = a.buy(wrong);
  between(a, first.id);
  a.fix(first.id, right);
  const b = new Shop();
  const second = right ? b.buy(right) : undefined;
  between(b, second?.id);
  const [x, y] = [seen(a), seen(b)];
  assert(same(x, y), name, { corrected: x, right: y });
  const faults = [...a.faults(), ...b.faults()];
  assert(faults.length === 0, `${name}: books balanced`, faults);
}

console.log("\n1. Put right = written down right at once");
compare("Quantity 100 instead of 10", buying([{ product: "Rice 5kg", qty: 100, cost: 80 }], 500), buying([{ product: "Rice 5kg", qty: 10, cost: 80 }], 500));
compare("Cost 800 instead of 80, on credit", buying([{ product: "Rice 5kg", qty: 2, cost: 800 }], 0), buying([{ product: "Rice 5kg", qty: 2, cost: 80 }], 0));
compare("Cost 32 instead of 35: the price follows", buying([{ product: "Milo 400g", qty: 4, cost: 32 }]), buying([{ product: "Milo 400g", qty: 4, cost: 35 }]));
compare("An item too many", buying([{ product: "Rice 5kg", qty: 1, cost: 85 }, { product: "Milo 400g", qty: 5, cost: 28 }]), buying([{ product: "Rice 5kg", qty: 1, cost: 85 }]));
compare("An item forgotten", buying([{ product: "Rice 5kg", qty: 1, cost: 85 }]), buying([{ product: "Rice 5kg", qty: 1, cost: 85 }, { product: "Milo 400g", qty: 5, cost: 28 }]));
compare("The wrong item", buying([{ product: "Rice 5kg", qty: 3, cost: 30 }]), buying([{ product: "Milo 400g", qty: 3, cost: 30 }]));
compare("Paid, not on credit", buying([{ product: "Rice 5kg", qty: 2, cost: 80 }], 0), buying([{ product: "Rice 5kg", qty: 2, cost: 80 }]));
compare("On credit, not paid", buying([{ product: "Rice 5kg", qty: 2, cost: 80 }]), buying([{ product: "Rice 5kg", qty: 2, cost: 80 }], 0));
compare("Part paid", buying([{ product: "Rice 5kg", qty: 2, cost: 80 }], 100), buying([{ product: "Rice 5kg", qty: 2, cost: 80 }], 40));
compare("Another account", buying([{ product: "Rice 5kg", qty: 2, cost: 80 }]), buying([{ product: "Rice 5kg", qty: 2, cost: 80 }], "all", { paymentMethod: "momo" }));
compare("Another supplier", buying([{ product: "Rice 5kg", qty: 2, cost: 80 }], 60), buying([{ product: "Rice 5kg", qty: 2, cost: 80 }], 60, { supplier: "Ama Stores" }));
compare("Goods that are not on the stock list", buying([{ product: "Shelf paint", qty: 3, cost: 20 }]), buying([{ product: "Shelf paint", qty: 2, cost: 25 }]));
compare("Batch and date", buying([{ product: "Panadol", qty: 50, cost: 2, batchNo: "A12", expiry: "2027-06-30" }]), buying([{ product: "Panadol", qty: 50, cost: 2, batchNo: "B12", expiry: "2027-08-31" }]));
compare("Fewer in the batch", buying([{ product: "Panadol", qty: 50, cost: 2, batchNo: "A12" }]), buying([{ product: "Panadol", qty: 40, cost: 2, batchNo: "A12" }]));
compare("Deleted", buying([{ product: "Rice 5kg", qty: 5, cost: 95 }, { product: "Panadol", qty: 20, cost: 2.5, batchNo: "A12" }, { product: "Bags", qty: 1, cost: 12 }], 200), null);

console.log("\n2. The account was short, and the owner covered the rest");
compare("Too much, covered by the owner", buying([{ product: "Rice 5kg", qty: 20, cost: 80 }]), buying([{ product: "Rice 5kg", qty: 2, cost: 80 }]));
compare("Still short, by less", buying([{ product: "Rice 5kg", qty: 20, cost: 80 }]), buying([{ product: "Rice 5kg", qty: 15, cost: 80 }]));
compare("Short after the correction", buying([{ product: "Rice 5kg", qty: 2, cost: 80 }]), buying([{ product: "Rice 5kg", qty: 20, cost: 80 }]));
compare("Covered, then deleted", buying([{ product: "Rice 5kg", qty: 20, cost: 80 }]), null);
compare("Covered, then from the other account", buying([{ product: "Rice 5kg", qty: 20, cost: 80 }]), buying([{ product: "Rice 5kg", qty: 20, cost: 80 }], "all", { paymentMethod: "momo" }));

console.log("\n3. Things happened in between");
{
  // Sold at a wrong cost: the profit in the end is the one of the right cost
  const wrong = buying([{ product: "Milo 400g", qty: 10, cost: 300 }], 0);
  const right = buying([{ product: "Milo 400g", qty: 10, cost: 31 }], 0);
  const a = new Shop();
  const id = a.buy(wrong).id;
  a.sell(2, 6);
  const before = a.profit();
  a.fix(id, right);
  const b = new Shop();
  b.buy(right);
  b.sell(2, 6);
  assert(Math.abs(before - b.profit()) > 1000 && near(a.profit(), b.profit()), "Sold in between at the wrong cost: the profit comes right", [before, a.profit(), b.profit()]);
  assert(a.item(2).buyPrice === 31 && a.item(2).stock === 24 && a.faults().length === 0, "…and so do stock and price", a.faults());
}
{
  // 10 written down, 4 really came, and more than that is sold
  const s = new Shop();
  const id = s.buy(buying([{ product: "Panadol", qty: 10, cost: 2 }])).id;
  s.sell(3, 8);
  s.fix(id, buying([{ product: "Panadol", qty: 4, cost: 2 }]));
  assert(s.item(3).stock === 0 && s.faults().length === 0, "More sold than came: the stock stops at 0, the books still add up", [s.item(3), s.faults()]);
}
{
  const s = new Shop();
  const id = s.buy(buying([{ product: "Rice 5kg", qty: 5, cost: 80 }], 100)).id;
  s.payLater(id, 150, "momo");
  s.fix(id, buying([{ product: "Rice 5kg", qty: 4, cost: 80 }], 250));
  const p = s.purchases[0];
  assert(p.paid === 250 && p.due === 70 && p.paidUpfront === 100 && s.supplier("Kofi Wholesale")!.due === 70, "Paid the supplier since: that stays a later payment", p);
  assert(s.cash() === 900 && s.cash("momo") === 350 && s.faults().length === 0, "…no money moves when what was paid stays the same", [s.cash(), s.cash("momo"), s.faults()]);
  s.fix(id, buying([{ product: "Rice 5kg", qty: 1, cost: 80 }]));
  assert(s.purchases[0].paid === 80 && s.purchases[0].paidUpfront === 0 && s.cash() === 1070 && s.faults().length === 0, "Less than was paid later: the rest comes back", [s.purchases[0], s.cash(), s.faults()]);
}
{
  // The same item bought again: the newest purchase decides the price
  const s = new Shop();
  const first = s.buy(buying([{ product: "Rice 5kg", qty: 1, cost: 90 }])).id;
  const second = s.buy(buying([{ product: "Rice 5kg", qty: 1, cost: 95 }])).id;
  s.fix(first, buying([{ product: "Rice 5kg", qty: 1, cost: 88 }]));
  assert(s.item(1).buyPrice === 95, "An older purchase does not change the price of a newer one", s.item(1).buyPrice);
  s.fix(second, null);
  assert(s.item(1).buyPrice === 90 && s.faults().length === 0, "Deleting the newest one puts the price before it back", [s.item(1).buyPrice, s.faults()]);
}
{
  // The price was changed by hand since
  const s = new Shop();
  const id = s.buy(buying([{ product: "Rice 5kg", qty: 1, cost: 90 }])).id;
  s.post({ kind: "stock_adjust", amount: s.item(1).stock * 3 });
  s.products = s.products.map(p => (p.id === 1 ? { ...p, buyPrice: 93 } : p));
  s.fix(id, buying([{ product: "Rice 5kg", qty: 1, cost: 85 }]));
  assert(s.item(1).buyPrice === 93 && s.faults().length === 0, "A price set by hand since then is kept", [s.item(1).buyPrice, s.faults()]);
}
{
  // The item got another name, or is gone
  const s = new Shop();
  const id = s.buy(buying([{ product: "Rice 5kg", qty: 3, cost: 80 }, { product: "Milo 400g", qty: 2, cost: 30 }])).id;
  s.products = s.products.map(p => (p.id === 1 ? { ...p, name: "Royal Aroma 5kg" } : p));
  const saved = s.purchases[0].items;
  s.fix(id, buying([{ ...saved[0], product: "Royal Aroma 5kg", qty: 1 }, saved[1]]));
  assert(s.item(1).stock === 11 && s.purchases[0].items[0].product === "Royal Aroma 5kg", "An item that got another name is still found", s.item(1));
  s.dropItem(2);
  const left = s.purchases[0].items;
  s.fix(id, buying([left[0], { ...left[1], qty: 1 }]));
  assert(s.purchases[0].total === 110 && s.faults().length === 0, "An item that is gone from the list only changes the money", [s.purchases[0], s.faults()]);
}
{
  // Another name for the supplier on the purchase only: a new one joins the list
  const s = new Shop();
  const id = s.buy(buying([{ product: "Rice 5kg", qty: 2, cost: 80 }], 60)).id;
  s.fix(id, buying([{ product: "Rice 5kg", qty: 2, cost: 80 }], 60, { supplier: "New Man" }));
  assert(near(s.supplier("New Man")?.due, 100) && s.supplier("Kofi Wholesale")!.due === 0 && s.faults().length === 0, "A supplier who is not on the list yet joins it", [s.suppliers, s.faults()]);
}
{
  // The supplier was taken off the list
  const s = new Shop();
  const id = s.buy(buying([{ product: "Rice 5kg", qty: 2, cost: 80 }])).id;
  s.suppliers = s.suppliers.filter(x => x.name !== "Kofi Wholesale");
  s.fix(id, buying([{ product: "Rice 5kg", qty: 1, cost: 80 }]));
  assert(!s.supplier("Kofi Wholesale") && s.faults().length === 0, "Taken off the list, and nothing owed: they stay off it", s.suppliers);
  s.fix(id, buying([{ product: "Rice 5kg", qty: 1, cost: 80 }], 0));
  assert(near(s.supplier("Kofi Wholesale")?.due, 80) && s.faults().length === 0, "…and come back when they are owed something", [s.suppliers, s.faults()]);
}
{
  // Older records: the supplier's page shows less owed than the order does. The rest is an old balance.
  const s = new Shop();
  const id = s.buy(buying([{ product: "Rice 5kg", qty: 2, cost: 80 }], 0)).id;
  s.suppliers = s.suppliers.map(x => (x.name === "Kofi Wholesale" ? { ...x, due: 100 } : x));
  s.post({ kind: "opening_adjust", amount: 60 });
  s.fix(id, null);
  const sheet = buildBalanceSheet(s.books(), s.now);
  assert(s.supplier("Kofi Wholesale")!.due === 0 && sheet.balanced, "Less owed on the supplier's page than on the order: never below 0, books balanced", sheet.difference);
}

console.log("\n4. The price check after a correction");
{
  const s = new Shop();
  const id = s.buy(buying([{ product: "Milo 400g", qty: 1, cost: 300 }])).id;
  const up = s.fix(id, buying([{ product: "Milo 400g", qty: 1, cost: 36 }])).changes;
  assert(up.length === 1 && up[0].oldCost === 30 && up[0].newCost === 36, "Compares with the price before the purchase", up);
  assert(s.fix(id, buying([{ product: "Milo 400g", qty: 2, cost: 36 }])).changes.length === 0, "Says nothing when only the quantity changed");
  assert(s.fix(id, buying([{ product: "Milo 400g", qty: 2, cost: 30 }])).changes.length === 0, "…or when the old price is back");
}

console.log("\n5. What is asked of the account");
{
  const order = { paid: 160, paidUpfront: 160, total: 160, due: 0, paidFrom: "cash" } as Purchase;
  assert(purchaseMoney(order, 160, "cash").out === 0 && purchaseMoney(order, 160, "cash").back === 0, "Nothing when what was paid stays the same");
  assert(purchaseMoney(order, 200, "cash").out === 40, "The difference when it was more");
  assert(purchaseMoney(order, 100, "cash").back === 60 && purchaseMoney(order, 100, "cash").out === 0, "Nothing when it was less: that comes back");
  const other = purchaseMoney(order, 160, "momo");
  assert(other.out === 160 && other.back === 160 && other.backTo === "cash", "All of it when it came from another account", other);
  assert(purchaseMoney(order, 0, "momo").backTo === "cash" && purchaseMoney(order, 0, "momo").out === 0, "On credit after all: back to the account it came from");
  const old = { paid: 160, total: 160, due: 0 } as Purchase;
  assert(purchaseMoney(old, 100, "momo").backTo === "momo", "An older record does not say where it was paid from: the account chosen now");
}

console.log("\n6. A saved date, typed again");
for (const date of ["2027-06-30", "2027-06-15", "2028-02-29", "2027-02-28", "2026-12-31", "2027-01-01"]) {
  assert(readExpiry(typedExpiry(date)) === date, `${date} is typed as ${typedExpiry(date)}`, readExpiry(typedExpiry(date)));
}
assert(typedExpiry(undefined) === "", "No date is typed as nothing");

console.log("\n7. Thousands of steps in any order");
{
  // Small repeatable random stream
  let seed = 20261225;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pick = <T,>(list: T[]): T => list[Math.floor(random() * list.length)];
  const some = (from: number, to: number) => from + Math.floor(random() * (to - from + 1));
  const NAMES = ["Rice 5kg", "Milo 400g", "Panadol", "Shelf paint"];
  const anyPurchase = (): NewPurchase => {
    const names = NAMES.filter(() => random() < 0.5);
    const items: PurchaseItem[] = (names.length ? names : ["Milo 400g"]).map(name => ({
      product: name, qty: pick([1, 2, 5, 12, 40, 0.5, 2.25]), cost: pick([2, 9.5, 28, 30, 80, 95.25, 4.166667]),
      ...(random() < 0.35 ? { batchNo: pick(["A12", "B7"]), expiry: pick(["2027-06-30", "2026-12-15", undefined]) } : {}),
    }));
    const total = items.reduce((s, i) => s + i.qty * i.cost, 0);
    return buying(items, pick([total, 0, r2(total * random())]), { supplier: pick(["Kofi Wholesale", "Ama Stores", "New Man"]), paymentMethod: pick(["cash", "momo"]) });
  };
  let steps = 0;
  let bad: string[] = [];
  let trail: string[] = [];
  for (let run = 0; run < 100 && !bad.length; run++) {
    const s = new Shop();
    trail = [];
    for (let i = 0; i < 40 && !bad.length; i++, steps++) {
      const dice = random();
      const order = s.purchases.length ? pick(s.purchases) : undefined;
      if (dice < 0.3 || !order) trail.push(`buy ${s.buy(anyPurchase()).id}`);
      else if (dice < 0.45) (trail.push(`sell`), s.sell(some(1, 3), some(1, 9)));
      else if (dice < 0.6) (trail.push(`pay ${order.id}`), s.payLater(order.id, pick([order.due, order.due * random(), 10]), pick(["cash", "momo"])));
      else if (dice < 0.62) (trail.push("drop an item"), s.dropItem(some(1, 3)));
      else if (dice < 0.75) (trail.push(`delete ${order.id}`), s.fix(order.id, null));
      else {
        // The same lines with other numbers, or something else altogether
        const items = order.items.filter(() => random() < 0.85).map(l => ({ ...l, qty: random() < 0.5 ? l.qty : pick([1, 3, 7]), cost: random() < 0.6 ? l.cost : pick([3, 31, 82]) }));
        const total = items.reduce((sum, l) => sum + l.qty * l.cost, 0);
        const after = items.length && random() < 0.75 ? buying(items, pick([total, Math.min(total, order.paid), 0]), { supplier: order.supplier, paymentMethod: order.paidFrom || "cash" }) : anyPurchase();
        trail.push(`fix ${order.id}`);
        s.fix(order.id, after);
      }
      bad = s.faults();
    }
  }
  assert(bad.length === 0, `${steps} steps: books balanced, cash explained, nothing below zero`, { bad, trail: trail.slice(-6) });
}

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
