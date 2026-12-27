/**
 * Goods that come back.
 *
 * A return is a sale the other way round: the same lines, with every amount
 * below zero. Reports, statements and VAT add it up like any other sale and come
 * out right. This module works out those amounts; it changes nothing itself.
 */

import type { Customer, Product, Sale, SaleItem } from "../context/AppContext";
import { mixIn } from "./averageCost.ts";
import { itemMatchesProduct } from "./erpCalculations.ts";
import { r3, stockStatus, type BatchPart } from "./stock.ts";

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
/** Below zero, but never "-0". */
const minus = (n: number) => (n ? -n : 0);

export const returnsOf = (sale: Pick<Sale, "id">, sales: Sale[]) => sales.filter(s => s.returnOf === sale.id);

export interface LineLeft {
  line: number;
  item: SaleItem;
  /** Sold and not returned yet. */
  qty: number;
  free: number;
}

/** What of a sale can still come back, line by line. */
export function linesLeft(sale: Sale, sales: Sale[]): LineLeft[] {
  const back = returnsOf(sale, sales).flatMap(s => s.items);
  return sale.items.map((item, line) => {
    const mine = back.filter(i => i.line === line);
    return {
      line,
      item,
      qty: r3(item.qty + mine.reduce((sum, i) => sum + i.qty, 0)),
      free: r3((item.freeQty || 0) + mine.reduce((sum, i) => sum + (i.freeQty || 0), 0)),
    };
  });
}

/** How far a sale has come back: not at all, in part, or in full (the sale is cancelled). */
export function returnState(sale: Sale, sales: Sale[]): "none" | "part" | "all" {
  if (!sales.some(s => s.returnOf === sale.id)) return "none";
  return linesLeft(sale, sales).every(l => l.qty <= 0) ? "all" : "part";
}

/** The sales that came back, in part or in full, for lists that mark them. */
export function returnMarks(sales: Sale[]): Map<string, "part" | "all"> {
  const back = new Map<string, Sale[]>();
  for (const s of sales) if (s.returnOf) back.set(s.returnOf, [...(back.get(s.returnOf) || []), s]);
  const marks = new Map<string, "part" | "all">();
  if (back.size) {
    for (const s of sales) {
      const mine = back.get(s.id);
      if (mine) marks.set(s.id, returnState(s, mine) === "all" ? "all" : "part");
    }
  }
  return marks;
}

/** The word behind a line of a list: a return, or a sale that came back in part or in full. */
export const returnWord = (mark: "part" | "all" | undefined, isBn: boolean) =>
  mark === "all" ? (isBn ? "Wɔagyae" : "Cancelled") : mark === "part" ? (isBn ? "Ebi asan aba" : "Part returned") : isBn ? "Asan aba" : "Return";

export interface ReturnPlan {
  items: SaleItem[];
  subtotal: number;
  cashDiscount: number;
  nonCashDiscount: number;
  priceReduction: number;
  serviceCharge: number;
  vat: number;
  tax?: Sale["tax"];
  /** Given back in all: `offDue` off what the customer owes, and the rest in money. */
  total: number;
  offDue: number;
  money: number;
  /** Points the customer gets back, and those they had been given for these goods. */
  pointsUsed: number;
  pointsEarned: number;
  /** Units that go back on the shelf, and what they are worth there. */
  shelf: Map<number, { units: number; value: number }>;
  batches: BatchPart[];
  /** What these goods had cost, taken back out of the cost of goods sold. */
  cost: number;
  /** What they are worth on the shelf, which is what they had cost. */
  worth: number;
  /** The part of `worth` that was sold when nobody knew what it had cost. */
  gift: number;
  /** Nothing of the sale is left after this. */
  last: boolean;
}

/**
 * Works out a return of `qty[line]` units of each line. The part of the sale that
 * was never paid for comes off the customer's due first. The last return of a sale
 * takes exactly what is left of every amount, so a sale returned in parts ends at zero.
 */
export function planReturn(
  sale: Sale,
  qty: number[],
  data: { sales: Sale[]; products: Product[]; customer?: Pick<Customer, "due"> },
  damaged = false
): ReturnPlan | null {
  const left = linesLeft(sale, data.sales);
  const back = left.map(l => ({ ...l, take: r3(Math.min(Math.max(0, qty[l.line] || 0), l.qty)) }));
  if (!back.some(l => l.take > 0)) return null;
  const last = back.every(l => l.take >= l.qty);

  const earlier = returnsOf(sale, data.sales);
  const sum = (pick: (s: Sale) => number | undefined) => r2(earlier.reduce((n, s) => n + (pick(s) || 0), 0));
  const goodsValue = back.reduce((n, l) => n + l.take * l.item.price, 0);
  const share = sale.subtotal > 0 ? goodsValue / sale.subtotal : 0;
  /** This return's part of an amount of the sale. */
  const part = (pick: (s: Sale) => number | undefined) => {
    const all = pick(sale) || 0;
    const rest = r2(all + sum(pick));
    return last ? rest : Math.min(rest, r2(all * share));
  };

  const shelf: ReturnPlan["shelf"] = new Map();
  const batches: BatchPart[] = [];
  let cost = 0;
  let worth = 0;
  let gift = 0;
  const items = back
    .filter(l => l.take > 0)
    .map(({ item, line, take, qty: open, free }): SaleItem => {
      // Free extras come back with the last of the units they were given for
      const freeBack = take >= open ? free : 0;
      const units = r3(take + freeBack);
      const product = item.menuItemId === undefined ? data.products.find(p => itemMatchesProduct(item, p)) : undefined;
      const fromBatches: BatchPart[] = [];
      if (product && product.type !== "service" && !damaged) {
        const today = product.buyPrice || 0;
        const paid = item.buyPrice ?? today;
        // A cost far from today's was a mistake that has been put right since, or was not known yet
        const each = today > 0 && (paid < today / 2 || paid > today * 2) ? today : paid;
        const there = shelf.get(product.id) || { units: 0, value: 0 };
        shelf.set(product.id, { units: r3(there.units + units), value: there.value + units * each });
        cost += units * paid;
        worth += units * each;
        if (!(paid > 0)) gift += units * each;
        // Back to the batches they came from, the last one taken first
        const done = earlier.flatMap(s => s.items).filter(i => i.line === line).flatMap(i => i.batches || []);
        let rest = units;
        for (const b of [...(item.batches || [])].reverse()) {
          const n = Math.min(rest, r3(b.qty + done.filter(d => d.id === b.id).reduce((x, d) => x + d.qty, 0)));
          if (n <= 0) continue;
          fromBatches.push({ id: b.id, qty: -n });
          rest = r3(rest - n);
        }
        batches.push(...fromBatches);
      }
      return {
        ...item,
        line,
        qty: -take,
        discount: minus(r2(((item.discount || 0) * take) / (item.qty || 1))),
        freeQty: freeBack ? -freeBack : undefined,
        freeItemValue: freeBack ? item.freeItemValue : undefined,
        batches: fromBatches.length ? fromBatches : undefined,
      };
    });

  const total = part(s => s.grandTotal);
  const unpaid = Math.max(0, r2(sale.due + sum(s => s.due)));
  const offDue = Math.min(total, unpaid, Math.max(0, r2(data.customer?.due || 0)));
  return {
    items,
    subtotal: r2(goodsValue),
    cashDiscount: part(s => s.cashDiscount ?? s.discount),
    nonCashDiscount: r2(items.reduce((n, i) => n - (i.freeQty || 0) * (i.freeItemValue || 0), 0)),
    priceReduction: part(s => s.priceReduction),
    serviceCharge: part(s => s.serviceCharge),
    vat: part(s => s.vat),
    tax: sale.tax && {
      vat: part(s => s.tax?.vat),
      nhil: part(s => s.tax?.nhil),
      getfund: part(s => s.tax?.getfund),
      total: part(s => s.tax?.total),
    },
    total,
    offDue,
    money: r2(total - offDue),
    pointsUsed: part(s => s.pointsUsed),
    pointsEarned: part(s => s.pointsEarned),
    shelf,
    batches,
    // Never more than the sale had booked: it can have sold units that were not on record
    cost: Math.min(cost, Math.max(0, (sale.cogs || 0) + earlier.reduce((n, s) => n + (s.cogs || 0), 0))),
    worth,
    gift,
    last,
  };
}

/** The stock list once the goods are back, mixed with what is on the shelf. */
export const putBack = (products: Product[], plan: Pick<ReturnPlan, "shelf">): Product[] =>
  products.map(p => {
    const back = plan.shelf.get(p.id);
    if (!back || !(back.units > 0)) return p;
    const { stock, buyPrice } = mixIn(p, back.units, back.value / back.units);
    return { ...p, stock, buyPrice, status: stockStatus(stock, p.min, p.type) };
  });

/** The return as it is written down: every amount of the plan, below zero. */
export function returnRecord(plan: ReturnPlan, offDue = plan.offDue) {
  const money = r2(plan.total - offDue);
  return {
    items: plan.items,
    subtotal: minus(plan.subtotal),
    discount: minus(plan.cashDiscount),
    cashDiscount: minus(plan.cashDiscount),
    nonCashDiscount: minus(plan.nonCashDiscount),
    priceReduction: minus(plan.priceReduction),
    serviceCharge: plan.serviceCharge ? -plan.serviceCharge : undefined,
    vat: minus(plan.vat),
    tax: plan.tax && {
      vat: minus(plan.tax.vat),
      nhil: minus(plan.tax.nhil),
      getfund: minus(plan.tax.getfund),
      total: minus(plan.tax.total),
    },
    pointsUsed: plan.pointsUsed ? -plan.pointsUsed : undefined,
    pointsEarned: plan.pointsEarned ? -plan.pointsEarned : undefined,
    grandTotal: minus(plan.total),
    paid: minus(money),
    due: minus(offDue),
    cogs: minus(plan.cost),
    costMissing: 0,
  } satisfies Partial<Sale>;
}
