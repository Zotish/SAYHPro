/**
 * The demo shop keeps trading.
 *
 * The demo's sales are written once and then stay in the browser. A day later
 * "Today" is empty, a week later the whole Home is. This module continues the
 * demo's history up to the present (when the app opens, and every minute while
 * it is open): sales through the day, the small costs of running a shop, the
 * monthly bills, and the stock bought to replace what was sold.
 *
 * Everything it adds is booked the way a real entry is, so the three financial
 * statements still agree with each other:
 *
 *   sale      money goes into the account it was paid to; its cost is the goods' buying price
 *   restock   the same goods are bought back the same day and paid for, so stock levels do not move
 *   expense   paid from an account that holds the money
 *
 * Only a shop that still holds demo sales is touched. A shop with records of
 * its own and none of the demo's is left alone. Set DEMO_TRADING to false to
 * switch it off (do this before real shops use the app).
 */

import type { Sale, SaleItem, Expense, Purchase, PurchaseItem, Product, CashAccount, Customer, Supplier } from "../context/AppContext";
import { customerAt, isNamed } from "./debts.ts";
import { recordTime } from "./erpCalculations.ts";

/** Switch for the whole module. */
export const DEMO_TRADING = true;

/**
 * Raise this when the rules below change. Each browser then takes the demo's
 * own entries since its last other sale back out (removeDemoTail) and trades
 * those days again under the new rules.
 */
export const DEMO_BUILD = 3;

/** The demo's books are opened this many days before the day it starts on. */
export const BOOKS_BEFORE_DEMO = 62;

/** The wholesaler the shop buys its daily replacements from. */
export const DEMO_SUPPLIER = "Makola Market Wholesale";

const SEED_SALE_ID = /^sale-\d{4}$/;
const DEMO_SALE_ID = /^sale-d\d{8}-\d+$/;
const DEMO_COST_ID = /^EXP-D\d{8}-\d+$/;
const RESTOCK_INVOICE = /^MKL-\d{6}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
/** A shop that was not opened for longer than this gets the last two months, not everything. */
const MAX_CATCH_UP_DAYS = 60;
/** Stop adding before the browser's storage fills up. "Reset demo data" in Settings starts over. */
const MAX_SALES = 2400;

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const fmtDate = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const fmtTime = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const dayKey = (d: Date) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
const startOfDay = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
const minutesInto = (day: Date, minutes: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes).getTime();

/**
 * Small repeatable random stream: the same day always trades the same way.
 * The seed is scrambled first, so days and sales that sit next to each other
 * do not come out alike.
 */
const stream = (seed: number) => {
  let a = seed | 0;
  a = Math.imul(a ^ (a >>> 16), 0x85ebca6b);
  a = Math.imul(a ^ (a >>> 13), 0xc2b2ae35);
  a = (a ^ (a >>> 16)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// ==========================================
// A DAY IN THE SHOP
// ==========================================

/**
 * When the day's sales happen. The shop is on a busy street: it opens at 6:30
 * in the morning, takes its last buyers before it shuts at a quarter past
 * eleven, and sells nothing while it is closed.
 */
function saleTimes(day: Date): number[] {
  const rand = stream(dayKey(day) * 31 + 7);
  const open = 6 * 60 + 30;
  const close = 23 * 60 + 15;
  // two early buyers on the way to work
  const times = [minutesInto(day, open + Math.floor(rand() * 20)), minutesInto(day, open + 25 + Math.floor(rand() * 45))];
  const count = 6 + Math.floor(rand() * 5); // with the three outside the run: 9–13 a day, like the demo's first sixty days
  const step = (close - open) / count;
  for (let k = 0; k < count; k++) times.push(minutesInto(day, Math.floor(open + k * step + rand() * (step - 4))));
  // one last buyer before the shutters come down
  times.push(minutesInto(day, close - 45 + Math.floor(rand() * 40)));
  return times;
}

const PAID_BY: Sale["paymentMethod"][] = ["cash", "cash", "cash", "cash", "bkash", "bkash", "bkash", "nagad", "card"];

/** One sale: one to three items off the shelf, now and then a haggled price, a small discount or a free extra. */
function buildSale(day: Date, slot: number, when: number, goods: Product[], customers: Customer[]): Sale | null {
  const rand = stream(dayKey(day) * 131 + slot * 7919 + 13);
  const items: SaleItem[] = [];
  const lines = 1 + Math.floor(rand() * 3);
  for (let l = 0; l < lines; l++) {
    const p = goods[Math.floor(rand() * goods.length)];
    const wanted = 1 + Math.floor(rand() * 3);
    const haggle = rand();
    const cut = rand();
    const extra = rand();
    if (items.some(i => i.productId === p.id)) continue;
    const onShelf = Math.floor(p.stock);
    const qty = Math.min(wanted, onShelf);
    if (qty < 1) continue;
    const haggled = haggle < 0.12 && p.sellPrice - p.buyPrice > 1.5;
    const price = haggled ? Math.max(p.buyPrice + 0.5, p.sellPrice - (1 + Math.floor(cut * 2))) : p.sellPrice;
    const freeQty = extra < 0.03 && p.sellPrice <= 30 && onShelf > qty ? 1 : 0;
    items.push({
      productId: p.id,
      name: p.name,
      nameBn: p.nameBn,
      qty,
      price,
      originalPrice: p.sellPrice,
      buyPrice: p.buyPrice,
      discount: r2(Math.max(0, (p.sellPrice - price) * qty)),
      freeQty: freeQty || undefined,
      freeItemValue: freeQty ? p.sellPrice : undefined,
    });
  }
  if (items.length === 0) return null;

  const subtotal = r2(items.reduce((sum, i) => sum + i.price * i.qty, 0));
  const atTill = rand() < 0.22 ? Math.min(Math.floor(subtotal * 0.08), 1 + Math.floor(rand() * 5)) : 0;
  const grandTotal = r2(subtotal - atTill);
  const method = PAID_BY[Math.floor(rand() * PAID_BY.length)];
  const known = customers.length > 0 && rand() < 0.35 ? customers[Math.floor(rand() * customers.length)] : null;
  const at = new Date(when);
  const tendered = Math.ceil(grandTotal / 10) * 10;

  return {
    id: `sale-d${dayKey(day)}-${at.getHours() * 60 + at.getMinutes()}`,
    invoiceNo: "",
    customer: known ? known.name : "Walk-in Customer",
    customerPhone: known ? known.phone : undefined,
    items,
    subtotal,
    discount: atTill,
    cashDiscount: atTill,
    nonCashDiscount: r2(items.reduce((sum, i) => sum + (i.freeQty || 0) * (i.freeItemValue || 0), 0)),
    priceReduction: r2(items.reduce((sum, i) => sum + i.discount, 0)),
    vat: 0,
    grandTotal,
    paid: grandTotal,
    due: 0,
    paymentMethod: method,
    cashGiven: method === "cash" ? tendered : undefined,
    change: method === "cash" ? r2(tendered - grandTotal) : undefined,
    date: fmtDate(at),
    time: fmtTime(at),
    createdAt: at.toISOString(),
    orderType: "retail",
    status: "completed",
    cogs: r2(items.reduce((sum, i) => sum + (i.buyPrice || 0) * (i.qty + (i.freeQty || 0)), 0)),
    costMissing: 0,
  };
}

export interface DemoCost {
  /** When it was paid (epoch ms). */
  at: number;
  category: string;
  categoryBn: string;
  amount: number;
  paidFrom: string;
  note: string;
}

/** Id of a demo expense: its day and the minute it was paid, so the same cost is never booked twice. */
export function demoCostId(cost: DemoCost): string {
  const at = new Date(cost.at);
  return `EXP-D${dayKey(at)}-${at.getHours() * 60 + at.getMinutes()}`;
}

/**
 * The small costs of an ordinary trading day: the data bundle for the shop
 * phone, the morning trip to the market, sometimes lunch or shop supplies.
 */
export function runningCosts(day: Date): DemoCost[] {
  const rand = stream(dayKey(day) * 17 + 3);
  const costs: DemoCost[] = [
    {
      at: minutesInto(day, 6 * 60 + 20 + Math.floor(rand() * 15)),
      category: "Miscellaneous",
      categoryBn: "Nketewa",
      amount: 5,
      paidFrom: "MTN MoMo",
      note: "Data bundle for the shop phone",
    },
    {
      at: minutesInto(day, 8 * 60 + 30 + Math.floor(rand() * 60)),
      category: "Transport",
      categoryBn: "Akwantuo / Transport",
      amount: 10 + 5 * Math.floor(rand() * 5),
      paidFrom: "Cash Drawer",
      note: "Trotro to the market for stock",
    },
  ];
  const lunch = rand();
  const lunchAt = rand();
  const lunchCost = rand();
  if (lunch < 0.25) {
    costs.push({
      at: minutesInto(day, 12 * 60 + 30 + Math.floor(lunchAt * 60)),
      category: "Food",
      categoryBn: "Aduane",
      amount: 20 + 5 * Math.floor(lunchCost * 5),
      paidFrom: "Cash Drawer",
      note: "Lunch for staff",
    });
  }
  const supplies = rand();
  const suppliesAt = rand();
  const suppliesCost = rand();
  if (supplies < 0.1) {
    costs.push({
      at: minutesInto(day, 15 * 60 + Math.floor(suppliesAt * 120)),
      category: "Miscellaneous",
      categoryBn: "Nketewa",
      amount: 20 + 10 * Math.floor(suppliesCost * 4),
      paidFrom: "Cash Drawer",
      note: "Carrier bags & receipt rolls",
    });
  }
  return costs;
}

/** Bills that come once a month, on their day: rent on the 1st, electricity, marketing, and salaries on the 28th. */
function monthlyBills(day: Date): DemoCost[] {
  const rand = stream(dayKey(day) * 23 + 11);
  const at = (hour: number) => minutesInto(day, hour * 60);
  switch (day.getDate()) {
    case 1:
      return [{ at: at(11), category: "Shop Rent", categoryBn: "Ofie Ka / Rent", amount: 2500, paidFrom: "MTN MoMo", note: "Monthly shop rent" }];
    case 3:
      return [
        {
          at: at(10),
          category: "Electricity",
          categoryBn: "Anyinam Ahooden / ECG",
          amount: 520 + 10 * Math.floor(rand() * 7),
          paidFrom: "MTN MoMo",
          note: "ECG prepaid meter recharge",
        },
      ];
    case 5:
      return [
        { at: at(10), category: "Marketing", categoryBn: "Dawubɔ / Marketing", amount: 350, paidFrom: "MTN MoMo", note: "Instagram & WhatsApp local promo" },
      ];
    case 28:
      return [{ at: at(10), category: "Salary", categoryBn: "Akatua / Salary", amount: 4800, paidFrom: "Cash Drawer", note: "Staff salary" }];
    default:
      return [];
  }
}

// ==========================================
// CONTINUE THE HISTORY
// ==========================================

export interface DemoRecords {
  sales: Sale[];
  expenses: Expense[];
  purchases: Purchase[];
  products: Product[];
  accounts: CashAccount[];
  customers: Customer[];
}

export interface DemoRun {
  /** New sales, newest first. */
  sales: Sale[];
  /** New expenses, newest first. */
  expenses: Expense[];
  /** New restock purchases, newest first. A day that already had one comes back under the same id with more on it. */
  purchases: Purchase[];
  /** Money received and paid, per cash account id. */
  money: Record<string, { in: number; out: number }>;
  /** History is complete up to here (epoch ms). */
  until: number;
}

/** True when the shop still holds demo sales, so its history may be continued. */
export function isDemoShop(sales: Array<{ id: string }>): boolean {
  return sales.some(s => SEED_SALE_ID.test(s.id) || DEMO_SALE_ID.test(s.id));
}

const accountIdFor = (method: Sale["paymentMethod"]) => (method === "card" ? "bank" : method === "due" ? "cash" : method);
const restockInvoice = (day: Date) => `MKL-${String(dayKey(day)).slice(2)}`;
/** A restock the demo booked by itself. One that somebody has put right is theirs from then on. */
export const isDemoRestock = (p: Purchase) => p.supplier === DEMO_SUPPLIER && RESTOCK_INVOICE.test(p.invoiceNo || "") && !p.correctedAt;

/**
 * Everything the demo shop did between `since` (or its last sale, whichever is
 * later) and `now`. Returns null when there is nothing to add. Pure: the caller
 * adds the result to the records.
 */
export function continueDemo(data: DemoRecords, since: number | null, now: number): DemoRun | null {
  if (!DEMO_TRADING || !isDemoShop(data.sales)) return null;
  if (data.sales.length >= MAX_SALES || data.accounts.length === 0) return null;
  const goods = data.products.filter(p => p.type !== "service" && p.stock >= 1 && p.sellPrice > 0 && p.buyPrice >= 0);
  if (goods.length === 0) return null;

  let lastSale = -Infinity;
  for (const s of data.sales) {
    const t = recordTime(s);
    if (!isNaN(t) && t > lastSale) lastSale = t;
  }
  const cursor = Math.max(since !== null && since <= now ? since : -Infinity, lastSale);
  if (!isFinite(cursor) || cursor >= now) return null;
  const from = Math.max(cursor, now - MAX_CATCH_UP_DAYS * DAY_MS);

  // Money is followed on a copy of the accounts, so nothing is ever paid from an empty one
  const purse = new Map(data.accounts.map(a => [a.id, { name: a.name, balance: a.balance || 0, in: 0, out: 0 }]));
  const fallbackId = purse.has("cash") ? "cash" : data.accounts[0].id;
  const receive = (id: string, amount: number) => {
    const acc = purse.get(id) || purse.get(fallbackId)!;
    acc.balance = r2(acc.balance + amount);
    acc.in = r2(acc.in + amount);
  };
  const take = (id: string, amount: number) => {
    const acc = purse.get(id)!;
    acc.balance = r2(acc.balance - amount);
    acc.out = r2(acc.out + amount);
  };
  /** Pays from one account, then from the fullest others. False when the shop does not hold the money. */
  const pay = (preferred: string, amount: number): boolean => {
    const first = purse.has(preferred) ? preferred : fallbackId;
    const held = [...purse.values()].reduce((sum, a) => sum + Math.max(0, a.balance), 0);
    if (held + 0.005 < amount) return false;
    const rest = [...purse.keys()].filter(id => id !== first).sort((a, b) => purse.get(b)!.balance - purse.get(a)!.balance);
    let left = amount;
    for (const id of [first, ...rest]) {
      const part = Math.min(left, Math.max(0, purse.get(id)!.balance));
      if (part <= 0) continue;
      take(id, part);
      left = r2(left - part);
      if (left <= 0) break;
    }
    return true;
  };

  const newSales: Sale[] = [];
  const newExpenses: Expense[] = [];
  // An entry is named after its day and minute: one that is already on record is never added again
  const taken = new Set([...data.sales.map(s => s.id), ...data.expenses.map(e => e.id)]);
  const restocks = new Map<string, Purchase>();
  let purchaseNo = data.purchases.reduce((max, p) => {
    const n = parseInt(p.id.replace(/\D/g, ""), 10);
    return isNaN(n) ? max : Math.max(max, n);
  }, 1000);
  /** Has a bill of this kind been booked in this calendar month already (by the demo or by hand)? */
  const billed = (category: string, day: Date) =>
    [...data.expenses, ...newExpenses].some(e => {
      const t = new Date(recordTime(e));
      return e.category === category && t.getFullYear() === day.getFullYear() && t.getMonth() === day.getMonth();
    });

  const lastDay = startOfDay(now).getTime();
  for (let day = startOfDay(from); day.getTime() <= lastDay; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) {
    // 1. The day's sales
    const daySales: Sale[] = [];
    saleTimes(day).forEach((when, slot) => {
      if (when <= from || when > now) return;
      const sale = buildSale(day, slot, when, goods, data.customers);
      if (sale && !taken.has(sale.id)) {
        taken.add(sale.id);
        daySales.push(sale);
      }
    });

    // 2. Money in, and the same goods bought back so the shelf stays as it was
    const costByAccount = new Map<string, number>();
    const bought = new Map<string, PurchaseItem>();
    for (const sale of daySales) {
      const accountId = purse.has(accountIdFor(sale.paymentMethod)) ? accountIdFor(sale.paymentMethod) : fallbackId;
      receive(accountId, sale.paid);
      costByAccount.set(accountId, (costByAccount.get(accountId) || 0) + (sale.cogs || 0));
      for (const i of sale.items) {
        const key = `${i.name}@${i.buyPrice}`;
        const line = bought.get(key) || { product: i.name, qty: 0, cost: i.buyPrice || 0 };
        line.qty += i.qty + (i.freeQty || 0);
        bought.set(key, line);
      }
    }
    for (const [accountId, cost] of costByAccount) {
      if (cost > 0 && !pay(accountId, r2(cost))) return null;
    }
    const dayCost = r2(daySales.reduce((sum, s) => sum + (s.cogs || 0), 0));
    if (dayCost > 0) {
      const invoiceNo = restockInvoice(day);
      const earlier = data.purchases.find(p => isDemoRestock(p) && p.invoiceNo === invoiceNo);
      const items = earlier ? earlier.items.map(i => ({ ...i })) : [];
      for (const line of bought.values()) {
        const same = items.find(i => i.product === line.product && i.cost === line.cost);
        if (same) same.qty += line.qty;
        else items.push(line);
      }
      const total = r2((earlier?.total || 0) + dayCost);
      const boughtAt = new Date(Math.min(minutesInto(day, 19 * 60 + 30), now));
      restocks.set(invoiceNo, {
        id: earlier ? earlier.id : `PUR-${++purchaseNo}`,
        supplier: DEMO_SUPPLIER,
        date: fmtDate(day),
        items,
        itemCount: items.length,
        total,
        paid: total,
        due: 0,
        status: "paid",
        invoiceNo,
        paidUpfront: total,
        createdAt: earlier?.createdAt || boughtAt.toISOString(),
      });
    }
    newSales.push(...daySales);

    // 3. The day's costs, each from an account that can cover it
    for (const cost of [...runningCosts(day), ...monthlyBills(day).filter(b => !billed(b.category, day))]) {
      if (cost.at <= from || cost.at > now) continue;
      const wanted = [...purse.entries()].find(([, a]) => a.name.toLowerCase() === cost.paidFrom.toLowerCase());
      const payer =
        wanted && wanted[1].balance >= cost.amount
          ? wanted
          : [...purse.entries()].filter(([, a]) => a.balance >= cost.amount).sort((a, b) => b[1].balance - a[1].balance)[0];
      if (!payer || taken.has(demoCostId(cost))) continue;
      taken.add(demoCostId(cost));
      take(payer[0], cost.amount);
      const at = new Date(cost.at);
      newExpenses.push({
        id: demoCostId(cost),
        category: cost.category,
        categoryBn: cost.categoryBn,
        amount: cost.amount,
        date: fmtDate(at),
        createdAt: at.toISOString(),
        paidFrom: payer[1].name,
        note: cost.note,
        type: "operational",
      });
    }
  }

  if (newSales.length === 0 && newExpenses.length === 0) return null;

  // Invoice numbers follow on from the last one, oldest sale first
  let invoice = data.sales.reduce((max, s) => {
    const n = parseInt((s.invoiceNo || "").replace(/\D/g, ""), 10);
    return isNaN(n) ? max : Math.max(max, n);
  }, 1000);
  newSales.sort((a, b) => recordTime(a) - recordTime(b));
  for (const sale of newSales) sale.invoiceNo = `INV-${++invoice}`;

  const money: DemoRun["money"] = {};
  for (const [id, acc] of purse) if (acc.in > 0 || acc.out > 0) money[id] = { in: acc.in, out: acc.out };

  return {
    sales: newSales.reverse(),
    expenses: newExpenses.sort((a, b) => recordTime(b) - recordTime(a)),
    purchases: [...restocks.values()].reverse(),
    money,
    until: now,
  };
}

// ==========================================
// TAKE IT BACK OUT
// ==========================================

/**
 * The records without what the demo added since the shop's last other sale:
 * its sales, its costs, the restocks for those sales, and the money they moved.
 * History before that sale is never rewritten. Returns null when there is
 * nothing to take out. Used when DEMO_BUILD changes, before trading those days again.
 */
export function removeDemoTail(data: DemoRecords): Pick<DemoRecords, "sales" | "expenses" | "purchases" | "accounts"> | null {
  let cut = -Infinity;
  // Once its restock was corrected or deleted, a day's sales can no longer be taken out with it
  const restocks = new Set(data.purchases.filter(isDemoRestock).map(p => p.invoiceNo));
  for (const s of data.sales) {
    if (DEMO_SALE_ID.test(s.id) && (!s.cogs || restocks.has(restockInvoice(new Date(recordTime(s)))))) continue;
    const t = recordTime(s);
    if (!isNaN(t) && t > cut) cut = t;
  }
  const gone = (id: string, pattern: RegExp, record: { createdAt?: string; date?: string }) => pattern.test(id) && recordTime(record) > cut;
  const sales = data.sales.filter(s => !gone(s.id, DEMO_SALE_ID, s));
  const expenses = data.expenses.filter(e => !gone(e.id, DEMO_COST_ID, e));
  const outSales = data.sales.filter(s => gone(s.id, DEMO_SALE_ID, s));
  const outExpenses = data.expenses.filter(e => gone(e.id, DEMO_COST_ID, e));
  if (outSales.length === 0 && outExpenses.length === 0) return null;

  // Money back to where it was: a sale's takings leave its account and the cost of its restock returns; a cost returns
  const purse = new Map(data.accounts.map(a => [a.id, { ...a }]));
  const fallbackId = purse.has("cash") ? "cash" : data.accounts[0]?.id;
  const move = (id: string | undefined, amount: number, undo: "in" | "out") => {
    const acc = purse.get(id && purse.has(id) ? id : fallbackId || "");
    if (!acc) return;
    acc.balance = r2(acc.balance + (undo === "in" ? -amount : amount));
    acc[undo] = Math.max(0, r2(acc[undo] - amount));
  };
  for (const sale of outSales) {
    move(accountIdFor(sale.paymentMethod), sale.paid, "in");
    move(accountIdFor(sale.paymentMethod), sale.cogs || 0, "out");
  }
  for (const cost of outExpenses) {
    const payer = data.accounts.find(a => a.name.toLowerCase() === (cost.paidFrom || "").toLowerCase());
    move(payer?.id, cost.amount, "out");
  }
  // An account that paid for another one's restock at the time is topped up from the fullest
  for (const acc of purse.values()) {
    while (acc.balance < -0.005) {
      const donor = [...purse.values()].filter(a => a !== acc && a.balance > 0.005).sort((a, b) => b.balance - a.balance)[0];
      if (!donor) break;
      const part = Math.min(-acc.balance, donor.balance);
      donor.balance = r2(donor.balance - part);
      acc.balance = r2(acc.balance + part);
    }
  }

  // Each day's restock loses exactly what the removed sales of that day cost
  const lost = new Map<string, { cost: number; lines: Map<string, number> }>();
  for (const sale of outSales) {
    const key = restockInvoice(new Date(recordTime(sale)));
    const day = lost.get(key) || { cost: 0, lines: new Map<string, number>() };
    day.cost += sale.cogs || 0;
    for (const i of sale.items) {
      const line = `${i.name}@${i.buyPrice || 0}`;
      day.lines.set(line, (day.lines.get(line) || 0) + i.qty + (i.freeQty || 0));
    }
    lost.set(key, day);
  }
  const purchases: Purchase[] = [];
  for (const p of data.purchases) {
    const day = isDemoRestock(p) ? lost.get(p.invoiceNo || "") : undefined;
    if (!day) {
      purchases.push(p);
      continue;
    }
    const total = r2(p.total - day.cost);
    if (total <= 0.005) continue;
    const items = p.items
      .map(i => ({ ...i, qty: r2(i.qty - (day.lines.get(`${i.product}@${i.cost}`) || 0)) }))
      .filter(i => i.qty > 0);
    purchases.push({ ...p, items, itemCount: items.length, total, paid: total, paidUpfront: total });
  }

  return { sales, expenses, purchases, accounts: data.accounts.map(a => purse.get(a.id) || a) };
}

/** The records with a run added: new entries on top, the day's restock replaced, account balances moved. */
export function applyDemoRun<T extends Pick<DemoRecords, "sales" | "expenses" | "purchases" | "accounts">>(data: T, run: DemoRun): T {
  return {
    ...data,
    sales: [...run.sales, ...data.sales],
    expenses: [...run.expenses, ...data.expenses],
    purchases: addRestocks(data.purchases, run),
    accounts: moveMoney(data.accounts, run),
  };
}

export function addRestocks(purchases: Purchase[], run: DemoRun): Purchase[] {
  const ids = new Set(run.purchases.map(p => p.id));
  return [...run.purchases, ...purchases.filter(p => !ids.has(p.id))];
}

/** The market wholesaler is on the supplier list as well, with everything bought there. `more`: what was bought since that was last counted. */
export function withMarket(suppliers: Supplier[], purchases: Purchase[], more = 0): Supplier[] {
  if (suppliers.some(s => s.name === DEMO_SUPPLIER))
    return more ? suppliers.map(s => (s.name === DEMO_SUPPLIER ? { ...s, totalPurchases: r2(s.totalPurchases + more), paid: r2(s.paid + more) } : s)) : suppliers;
  const orders = purchases.filter(p => p.supplier === DEMO_SUPPLIER);
  if (!orders.length) return suppliers;
  const sum = (of: (p: Purchase) => number) => r2(orders.reduce((n, p) => n + of(p), 0));
  return [
    ...suppliers,
    {
      id: 6, name: DEMO_SUPPLIER, nameBn: DEMO_SUPPLIER, contact: "030 266 1180", nextPayment: "—", avatar: "M", category: "Wholesale Market",
      totalPurchases: sum(p => p.total), paid: sum(p => p.paid), due: sum(p => p.due),
    },
  ];
}
/** What a customer has bought and how often they came is never less than the sales to them on record. */
export function withBought(customers: Customer[], sales: Sale[]): Customer[] {
  const on = customers.map(() => ({ bought: 0, visits: 0 }));
  for (const s of sales) {
    const mine = isNamed(s) ? on[customerAt(customers, s)] : undefined;
    if (!mine) continue;
    mine.bought += s.grandTotal;
    if (!s.returnOf) mine.visits++;
  }
  return customers.map((c, i) => {
    const totalPurchases = Math.max(c.totalPurchases, r2(on[i].bought));
    const visits = Math.max(c.visits, on[i].visits);
    return totalPurchases > c.totalPurchases || visits > c.visits ? { ...c, totalPurchases, visits } : c;
  });
}
/** What the demo has bought at the market by itself, in all. */
export const marketTotal = (purchases: Purchase[]) => r2(purchases.reduce((sum, p) => sum + (isDemoRestock(p) ? p.total : 0), 0));

export function moveMoney(accounts: CashAccount[], run: DemoRun): CashAccount[] {
  return accounts.map(a => {
    const moved = run.money[a.id];
    return moved ? { ...a, balance: r2(a.balance + moved.in - moved.out), in: r2(a.in + moved.in), out: r2(a.out + moved.out) } : a;
  });
}
