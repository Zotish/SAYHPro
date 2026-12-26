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
import { itemOf, lastCost, mixIn, PRICE_TYPED, priceAfter, sameName, samePrice, type Shelf } from "./averageCost.ts";
import { isDemoRestock } from "./demoTrading.ts";
import { newId } from "./ids.ts";
import { intoBatch, moveBatches, r3, stockStatus, takeFromBatches, type Batch } from "./stock.ts";

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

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
  /** Later purchases of the same items: they found another shelf than they thought. */
  later: Purchase[];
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
  const linesById = (items: PurchaseItem[]) => {
    const by = new Map<number, PurchaseItem[]>();
    for (const line of items) {
      const item = itemOf(line, data.products);
      if (item) by.set(item.id, [...(by.get(item.id) || []), line]);
    }
    return by;
  };
  const before = linesById(order.items);
  const then = linesById(lines);
  const units = (list: PurchaseItem[] = []) => list.reduce((sum, l) => sum + l.qty, 0);
  const costs = (list: PurchaseItem[] = []) => list.reduce((sum, l) => sum + l.qty * l.cost, 0);
  const place = data.purchases.findIndex(p => p.id === order.id);
  // Bought later, the first one first. The demo's daily restock only repeats the price.
  const since = data.purchases.slice(0, Math.max(0, place)).filter(p => !isDemoRestock(p)).reverse();
  const older = data.purchases.slice(place + 1);
  const later = new Map<string, Purchase>();

  /** What the lines on the stock list cost, now less before. */
  let stocked = 0;
  /** Value that nobody paid for (utils/averageCost), now less before. */
  let gift = 0;
  let value = 0;
  const kept = new Map<number, PurchaseItem[]>();
  const changes: PriceChange[] = [];
  const products = data.products.map(p => {
    const mine = before.get(p.id);
    const right = then.get(p.id);
    if (!mine && !right) return p;
    const more = r3(units(right) - units(mine));
    stocked += costs(right) - costs(mine);

    // Every purchase of this item from here on, first as it was booked and then as it should have been
    const next = since.flatMap(o => o.items.map((line, at) => ({ line, at, id: o.id })).filter(x => itemOf(x.line, data.products)?.id === p.id));
    const found: Shelf = mine ? { stock: mine[0].had ?? 0, buyPrice: mine[0].was ?? p.buyPrice } : { stock: next[0]?.line.had ?? p.stock, buyPrice: next[0]?.line.was ?? p.buyPrice };
    /** Older records took the new price for every unit, and do so again. */
    const old = !!mine && mine[0].had === undefined;
    const giftOf = (line: PurchaseItem) => (line.had === undefined ? 0 : mixIn({ stock: line.had, buyPrice: line.was || 0 }, line.qty, line.cost).gift);
    let was = mine ? priceAfter(mine[mine.length - 1]) : found.buyPrice;
    gift -= (mine || []).reduce((sum, l) => sum + giftOf(l), 0);
    let shelf = found;
    const lined = (right || []).map(l => {
      const line: PurchaseItem = { ...l, productId: p.id, was: shelf.buyPrice, had: old ? undefined : Math.max(0, shelf.stock) };
      shelf = { stock: r3(shelf.stock + l.qty), buyPrice: priceAfter(line) };
      gift += giftOf(line);
      return line;
    });
    kept.set(p.id, lined);
    let is = shelf.buyPrice;
    for (const { line, at, id } of next) {
      // A price that was typed by hand in between stays what it is
      const follows = line.was !== undefined && samePrice(line.was, was);
      const moved: PurchaseItem = { ...line, was: follows ? is : line.was, had: line.had === undefined ? undefined : Math.max(0, r3(line.had + more)) };
      gift += giftOf(moved) - giftOf(line);
      was = priceAfter(line);
      is = priceAfter(moved);
      if (moved.was !== line.was || moved.had !== line.had) {
        const o = later.get(id) ?? since.find(x => x.id === id)!;
        later.set(id, { ...o, items: o.items.map((l, i) => (i === at ? moved : l)) });
      }
    }

    const stock = Math.max(0, r3(p.stock + more));
    // The price follows while it is still the one these purchases gave the item. Goods that came back since
    // moved it a little: it follows in proportion. One that was typed by hand since stays what it is.
    const near = Math.abs(p.buyPrice - was) < was * 0.05 && !data.ledger.some(e => e.at >= at && e.ref === String(p.id) && e.note?.startsWith(PRICE_TYPED));
    const buyPrice = samePrice(p.buyPrice, was) ? is : near ? (p.buyPrice * is) / was : p.buyPrice;
    const cost = right?.[right.length - 1].cost ?? 0;
    // Nothing to say about a cost that was already like this, or that a later purchase has settled since
    if (cost > 0 && !next.length && buyPrice !== p.buyPrice && !samePrice(cost, mine?.[mine.length - 1].cost ?? 0)) {
      const oldCost = lastCost(p, found.buyPrice, older);
      if (Math.abs(cost - oldCost) >= 0.01) changes.push({ productId: p.id, name: p.name, oldCost, newCost: cost, sellPrice: p.sellPrice });
    }
    value += stock * buyPrice - Math.max(0, p.stock) * p.buyPrice;
    return { ...p, stock, buyPrice, status: stockStatus(stock, p.min, p.type) };
  });
  post("capital_kind", gift, { note: "Stock whose cost was not known" });
  // Units that were sold at the wrong cost since: the profit on them comes right
  post("stock_adjust", value - stocked - gift);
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
    const held = batches.find(x => x.productId === b.id && x.no === b.no && x.expiry === b.expiry);
    if (b.qty > 0) batches = intoBatch(batches, b.id, b.qty, b.no, b.expiry);
    else if (b.qty < 0 && held) batches = moveBatches(batches, [{ id: held.id, qty: -b.qty }]);
  }
  // Never more in the batches than there is on the shelf
  for (const id of new Set([...before.keys(), ...then.keys()])) {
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

  const rest = { products, batches, suppliers, accounts, posts, money, changes, later: [...later.values()] };
  if (!after) return rest;
  const ownerPaid = (order.ownerPaid || 0) - ownerBack + ownerMore;
  const day = new Date(after.date);
  const record: Purchase = {
    ...order,
    supplier: after.supplier,
    date: after.date || order.date,
    items: lines.map(l => {
      const item = itemOf(l, data.products);
      return item ? kept.get(item.id)!.shift()! : l;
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
  return { record, ...rest };
}
