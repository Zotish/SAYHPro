/**
 * The stock counted by hand, item by item, against what the records say should be
 * there. A count can take a day: it goes on where it was left, and nothing moves
 * until it is finished.
 */

import type { Product, UserId } from "../context/AppContext";
import { r3 } from "./stock.ts";

export interface CountLine {
  productId: number;
  name: string;
  /** What the records said at the moment it was counted, and what was really there. */
  expected: number;
  counted: number;
  /** What one of them costs the shop. */
  cost: number;
}

export interface StockCount {
  id: string;
  /** ISO: when it was begun. */
  at: string;
  /** ISO. Missing while the count goes on. */
  doneAt?: string;
  /** Only this category. Missing: everything. */
  category?: string;
  lines: CountLine[];
  by?: string;
  byId?: UserId;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export const offBy = (l: Pick<CountLine, "expected" | "counted">) => r3(l.counted - l.expected);

/** What the count found: the lines that are off, the costliest first, and what they are worth. */
export function countResult(lines: CountLine[]) {
  const off = lines.filter(l => offBy(l) !== 0).sort((a, b) => Math.abs(offBy(b) * b.cost) - Math.abs(offBy(a) * a.cost));
  const worth = (pick: (n: number) => number) => r2(off.reduce((sum, l) => sum + pick(offBy(l)) * (l.cost || 0), 0));
  return { off, short: worth(n => Math.max(0, -n)), over: worth(n => Math.max(0, n)), net: worth(n => n) };
}

/** The items a count is about. */
export const toCount = <P extends Pick<Product, "type" | "category">>(products: P[], category?: string): P[] =>
  products.filter(p => p.type !== "service" && (!category || p.category === category));

/**
 * The stock of each item once the count counts. What was sold after an item was
 * counted stays taken off: only what the count found is added or taken away.
 */
export function stockAfterCount(products: Array<Pick<Product, "id" | "stock">>, lines: CountLine[]): Map<number, number> {
  const after = new Map<number, number>();
  for (const l of lines) {
    const p = products.find(x => x.id === l.productId);
    if (p && offBy(l) !== 0) after.set(p.id, Math.max(0, r3(p.stock + offBy(l))));
  }
  return after;
}
