/**
 * Putting a saved purchase right, or taking it out.
 *
 * Afterwards the records hold what they would have held had the purchase been
 * written down like this in the first place: stock, buying prices, batches, the
 * money, what the supplier is owed and the books all move by the difference.
 * This module works that out; it changes nothing itself.
 */

import type { CashAccount, NewPurchase, PriceChange, Product, Purchase, PurchaseItem, Supplier } from "../context/AppContext";
import type { LedgerEntry, LedgerKind } from "./financialStatements.ts";
import { isDemoRestock } from "./demoTrading.ts";
import { newId } from "./ids.ts";
import { intoBatch, moveBatches, r3, stockStatus, takeFromBatches, type Batch } from "./stock.ts";

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The item on the stock list a line is about: by its number, or by name for a line that has none. */
export const itemOf = (line: Pick<PurchaseItem, "product" | "productId">, products: Product[]): Product | undefined =>
  products.find(p => p.type !== "service" && (line.productId === undefined ? sameName(p.name, line.product) : p.id === line.productId));

/** A supplier who is met for the first time on a purchase. */
export const supplierNamed = (name: string, totals: Pick<Supplier, "totalPurchases" | "paid" | "due">): Supplier => ({
  id: newId(),
  name,
  nameBn: name,
  contact: "",
  nextPayment: "—",
  avatar: (name || "S").slice(0, 1).toUpperCase(),
  category: "General",
  ...totals,
});

export interface PurchaseMoney {
  /** What should have been paid on the day of the purchase. */
  upfront: number;
  /** Comes back, to the account it was paid from. */
  back: number;
  backTo: string;
  /** The part of `back` that was paid to the supplier after that day. */
  backLater: number;
  /** Still goes out, from the account chosen now. */
  out: number;
}

/** What comes back and what still goes out when `paid` is what should have been paid for this purchase, from `accountId`. */
export function purchaseMoney(order: Purchase, paid: number, accountId: string): PurchaseMoney {
  const onTheDay = order.paidUpfront ?? order.paid;
  const later = Math.max(0, r2(order.paid - onTheDay));
  const upfront = Math.max(0, r2(paid - later));
  const backLater = Math.max(0, r2(later - paid));
  const backTo = order.paidFrom ?? accountId;
  // It came from another account after all: the first one gets everything back
  const moved = upfront > 0 && onTheDay > 0 && backTo !== accountId;
  return {
    upfront,
    backTo,
    backLater,
    back: r2((moved ? onTheDay : Math.max(0, onTheDay - upfront)) + backLater),
    out: moved ? upfront : Math.max(0, r2(upfront - onTheDay)),
  };
}

interface FixData {
  /** The newest first. */
  purchases: Purchase[];
  products: Product[];
  batches: Batch[];
  suppliers: Supplier[];
  accounts: CashAccount[];
  ledger: LedgerEntry[];
}

export interface PurchaseFix extends Pick<FixData, "products" | "batches" | "suppliers" | "accounts"> {
  /** The purchase as it is kept from now on. Missing when it is taken out. */
  record?: Purchase;
  posts: Array<Omit<LedgerEntry, "id">>;
  money: PurchaseMoney;
  /** Items that no longer cost what they did before the purchase, for the price check. */
  changes: PriceChange[];
}

/** `after` is the purchase as it should have been, null when there was none. */
export function fixPurchase(order: Purchase, after: NewPurchase | null, data: FixData, now: number = Date.now()): PurchaseFix {
  const lines = after?.items || [];
  const total = r2(lines.reduce((sum, l) => sum + l.qty * l.cost, 0));
  const paid = after ? Math.min(total, r2(after.paid)) : 0;
  const due = r2(total - paid);

  // Dated like the purchase's own entries, so that every period comes out right
  const at = data.ledger.find(e => e.ref === order.id)?.at ?? order.createdAt ?? new Date(now).toISOString();
  const note = `Purchase ${after ? "corrected" : "deleted"} (${order.id})`;
  const posts: PurchaseFix["posts"] = [];
  const post = (kind: LedgerKind, amount: number, more: Partial<LedgerEntry> = {}) => {
    if (Math.abs(amount) > 0.000001) posts.push({ kind, amount, at, ref: order.id, note, ...more });
  };

  // ---- Stock and buying prices ----
  const moved = new Map<number, { qty: number; before?: PurchaseItem; after?: PurchaseItem }>();
  /** What the lines on the stock list cost, now less before. */
  let stocked = 0;
  const count = (line: PurchaseItem, sign: 1 | -1) => {
    const item = itemOf(line, data.products);
    if (!item) return;
    const m = moved.get(item.id) || { qty: 0 };
    m.qty = r3(m.qty + sign * line.qty);
    // The last line of an item is the one that sets its buying price
    m[sign > 0 ? "after" : "before"] = line;
    moved.set(item.id, m);
    stocked += sign * line.qty * line.cost;
  };
  order.items.forEach(l => count(l, -1));
  lines.forEach(l => count(l, 1));

  // A purchase entered later has its own say about the price. The demo's daily restock only repeats it.
  const since = data.purchases.slice(0, Math.max(0, data.purchases.findIndex(p => p.id === order.id))).filter(p => !isDemoRestock(p));
  const boughtSince = (id: number) => since.some(p => p.items.some(l => itemOf(l, data.products)?.id === id));

  const changes: PriceChange[] = [];
  let value = 0;
  const products = data.products.map(p => {
    const m = moved.get(p.id);
    if (!m) return p;
    const stock = Math.max(0, r3(p.stock + m.qty));
    const from = m.before?.cost || 0;
    const to = m.after?.cost || 0;
    const was = m.before ? m.before.was : p.buyPrice;
    // The price follows only while it is still the one this purchase gave the item
    const ours = !boughtSince(p.id) && (from <= 0 || Math.abs(p.buyPrice - from) < 0.005);
    const buyPrice = !ours || Math.abs(to - from) < 0.005 ? p.buyPrice : to > 0 ? to : was ?? p.buyPrice;
    if (buyPrice !== p.buyPrice && to > 0 && was !== undefined && Math.abs(buyPrice - was) >= 0.01) {
      changes.push({ productId: p.id, name: p.name, oldCost: was, newCost: buyPrice, sellPrice: p.sellPrice });
    }
    value += stock * buyPrice - Math.max(0, p.stock) * p.buyPrice;
    return { ...p, stock, buyPrice, status: stockStatus(stock, p.min, p.type) };
  });
  // Whatever moves the stock's value beyond the cost of the goods (units already sold, units re-priced)
  post("stock_adjust", value - stocked);
  // Goods that are not on the stock list are a cost straight away
  post("purchase_expensed", total - order.total - stocked, { party: after?.supplier ?? order.supplier });

  // ---- Batches ----
  const dated = new Map<string, { id: number; no: string; expiry?: string; qty: number }>();
  const countBatch = (line: PurchaseItem, sign: 1 | -1) => {
    const item = itemOf(line, data.products);
    if (!item || (!line.batchNo && !line.expiry)) return;
    const key = JSON.stringify([item.id, line.batchNo || "", line.expiry || ""]);
    const b = dated.get(key) || { id: item.id, no: line.batchNo || "", expiry: line.expiry, qty: 0 };
    b.qty = r3(b.qty + sign * line.qty);
    dated.set(key, b);
  };
  order.items.forEach(l => countBatch(l, -1));
  lines.forEach(l => countBatch(l, 1));
  let batches = data.batches;
  for (const b of dated.values()) {
    const kept = batches.find(x => x.productId === b.id && x.no === b.no && x.expiry === b.expiry);
    if (b.qty > 0) batches = intoBatch(batches, b.id, b.qty, b.no, b.expiry);
    else if (b.qty < 0 && kept) batches = moveBatches(batches, [{ id: kept.id, qty: -b.qty }]);
  }
  // Never more in the batches than there is on the shelf
  for (const id of moved.keys()) {
    const held = r3(batches.reduce((sum, b) => sum + (b.productId === id ? b.qty : 0), 0));
    const over = r3(held - (products.find(p => p.id === id)?.stock || 0));
    if (over > 0) batches = moveBatches(batches, takeFromBatches(batches, id, over, held, now));
  }

  // ---- What the supplier is owed ----
  let suppliers = data.suppliers;
  /** `add`: the totals to start with when the supplier is not on the list, so what is owed is never lost. */
  const owe = (name: string, by: { total: number; paid: number; due: number }, add?: { total: number; paid: number; due: number }) => {
    const s = suppliers.find(x => sameName(x.name, name));
    let moves = 0;
    if (s) {
      const owed = s.due + by.due < 0.005 ? 0 : s.due + by.due;
      moves = owed - s.due;
      const next = { ...s, totalPurchases: Math.max(0, s.totalPurchases + by.total), paid: Math.max(0, s.paid + by.paid), due: owed };
      suppliers = suppliers.map(x => (x === s ? next : x));
    } else if (add) {
      moves = add.due;
      suppliers = [supplierNamed(name, { totalPurchases: add.total, paid: add.paid, due: add.due }), ...suppliers];
    }
    // A debt the list never showed, or no longer shows, is an old balance
    post("opening_adjust", by.due - moves, { ref: s && String(s.id), party: name, note: "Supplier debt not on record" });
  };
  const right = { total, paid, due };
  if (after && sameName(after.supplier, order.supplier)) {
    owe(order.supplier, { total: total - order.total, paid: paid - order.paid, due: due - order.due }, due > 0 ? right : undefined);
  } else {
    owe(order.supplier, { total: -order.total, paid: -order.paid, due: -order.due });
    if (after) owe(after.supplier, right, right);
  }

  // ---- The money ----
  const first = data.accounts[0]?.id || "cash";
  const asked = purchaseMoney(order, paid, after?.paymentMethod ?? order.paidFrom ?? first);
  const money = { ...asked, backTo: data.accounts.some(a => a.id === asked.backTo) ? asked.backTo : first };
  let accounts = data.accounts;
  // What the owner had put in goes back to the owner, the rest into the account
  const ownerBack = Math.min(money.back, order.ownerPaid || 0);
  const returned = money.back - ownerBack;
  if (returned > 0) {
    accounts = accounts.map(a => (a.id === money.backTo ? { ...a, balance: a.balance + returned, out: Math.max(0, a.out - returned) } : a));
  }
  const payer = accounts.find(a => a.id === after?.paymentMethod);
  const taken = Math.min(money.out, Math.max(0, payer?.balance || 0));
  if (payer && taken > 0) {
    accounts = accounts.map(a => (a.id === payer.id ? { ...a, balance: a.balance - taken, out: a.out + taken } : a));
  }
  const ownerMore = money.out - taken;
  post("capital_in", -ownerBack, { accountId: money.backTo, note: `Owner's money given back (${order.id})` });
  post("capital_in", ownerMore, { accountId: payer?.id, note: "Owner covered a purchase" });
  post("supplier_paid", -money.backLater, { accountId: money.backTo, party: order.supplier });

  if (!after) return { products, batches, suppliers, accounts, posts, money, changes };
  const ownerPaid = (order.ownerPaid || 0) - ownerBack + ownerMore;
  const day = new Date(after.date);
  const record: Purchase = {
    ...order,
    supplier: after.supplier,
    date: after.date || order.date,
    items: lines.map(l => {
      const item = itemOf(l, data.products);
      if (!item) return l;
      const before = moved.get(item.id)?.before;
      return { ...l, productId: item.id, was: before ? before.was : item.buyPrice };
    }),
    itemCount: lines.length,
    total,
    paid,
    due,
    status: due <= 0 ? "paid" : paid > 0 ? "partial" : "credit",
    invoiceNo: after.invoiceNo,
    paidUpfront: money.upfront,
    paidFrom: money.upfront > 0 ? payer?.id : undefined,
    ownerPaid: ownerPaid > 0.005 ? ownerPaid : undefined,
    createdAt: after.date === order.date || isNaN(day.getTime()) ? order.createdAt : day.toISOString(),
    correctedAt: new Date(now).toISOString(),
  };
  return { record, products, batches, suppliers, accounts, posts, money, changes };
}
