/** What was sold between one count of the drawer and the next. */

import type { DrawerCount, Sale } from "../context/AppContext";
import { recordTime, startOfDay } from "./erpCalculations.ts";

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface ShiftReport {
  /** ms: the count before this one, or the start of the day. */
  from: number;
  to: number;
  /** How many sales, and what they came to with the returns taken off. */
  count: number;
  total: number;
  returns: number;
  discounts: number;
  /** What came in by each way of paying. "due" is what was not paid. */
  paid: Array<{ id: Sale["paymentMethod"]; amount: number }>;
  /** Everything that went into and out of the drawer. Missing for counts of older versions. */
  drawerIn?: number;
  drawerOut?: number;
}

const ORDER: Array<Sale["paymentMethod"]> = ["cash", "bkash", "nagad", "rocket", "card", "due"];

/** `counts`: all of them, the newest first. */
export function shiftReport(count: DrawerCount, counts: DrawerCount[], sales: Sale[]): ShiftReport {
  const to = Date.parse(count.at);
  const before = counts.find(c => Date.parse(c.at) < to);
  const from = before ? Date.parse(before.at) : startOfDay(new Date(to)).getTime();
  const mine = sales.filter(s => {
    const t = recordTime(s);
    return t > from && t <= to;
  });
  const sum = (list: Sale[], pick: (s: Sale) => number | undefined) => r2(list.reduce((n, s) => n + (pick(s) || 0), 0));
  const sold = mine.filter(s => !s.returnOf);
  const ways = new Map<Sale["paymentMethod"], number>();
  mine.forEach(s => {
    const way = s.paymentMethod === "due" ? "cash" : s.paymentMethod;
    if (s.paid) ways.set(way, r2((ways.get(way) || 0) + s.paid));
    if (s.due) ways.set("due", r2((ways.get("due") || 0) + s.due));
  });
  // What counting itself put right is not money that moved
  const off = r2(count.counted - count.expected);
  const moved = (now: number | undefined, was: number | undefined, own: number) => (now === undefined || was === undefined ? undefined : Math.max(0, r2(now - was - own)));
  return {
    from,
    to,
    count: sold.length,
    total: sum(mine, s => s.grandTotal),
    returns: Math.abs(sum(mine.filter(s => s.returnOf), s => s.grandTotal)),
    discounts: sum(sold, s => (s.cashDiscount ?? s.discount ?? 0) + (s.priceReduction || 0)),
    paid: ORDER.flatMap(id => (ways.get(id) ? [{ id, amount: ways.get(id)! }] : [])),
    drawerIn: moved(count.in, before?.in, Math.max(0, off)),
    drawerOut: moved(count.out, before?.out, Math.max(0, -off)),
  };
}
