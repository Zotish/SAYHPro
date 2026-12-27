/**
 * Everything that moved the stock of one item. Sales, returns and purchases are
 * read from their own records, so a corrected purchase shows as it is now. What
 * else happened to it is in the stock log.
 */

import type { MenuItem, Product, Purchase, Sale } from "../context/AppContext";
import { itemOf } from "./averageCost.ts";
import { itemMatchesProduct, recordTime } from "./erpCalculations.ts";
import { r3 } from "./stock.ts";

export type MoveKind =
  /** Put in or taken out by hand, with a reason. */
  | "adjust"
  /** Found by a count of the whole stock. */
  | "count"
  /** The number was typed over. */
  | "typed"
  /** The stock it had when it was put on the list. */
  | "new"
  /** Made from its parts, or used to make something else. */
  | "made"
  | "used"
  /** Gone to another shop of the owner, or come from one. */
  | "sent"
  | "came";

export interface StockMove {
  id: string;
  /** ISO */
  at: string;
  productId: number;
  /** How many more there were after it. Below zero: fewer. */
  qty: number;
  kind: MoveKind;
  /** The reason, what it was used for, or the other shop. */
  note?: string;
  by?: string;
}

/** Older moves than this many are dropped: a phone has only so much room. */
export const KEEP_MOVES = 4000;

export interface HistoryLine {
  key: string;
  at: number;
  kind: MoveKind | "sale" | "return" | "purchase";
  qty: number;
  /** What was left after it. Missing once the records do not go back far enough to know. */
  after?: number;
  /** The customer, the supplier or the reason. */
  text: string;
  /** The receipt it was sold on. */
  sale?: Sale;
  by?: string;
}

export function itemHistory(
  item: Product,
  data: { sales: Sale[]; purchases: Purchase[]; moves: StockMove[]; menuItems: MenuItem[] }
): HistoryLine[] {
  const inDish = new Map(
    data.menuItems.flatMap(d => {
      const qty = d.recipe.filter(r => r.productId === item.id).reduce((sum, r) => sum + r.qty, 0);
      return qty > 0 ? [[d.id, qty] as const] : [];
    })
  );
  const lines: Array<Omit<HistoryLine, "after">> = [];
  for (const sale of data.sales) {
    // Damaged goods that came back never reached the shelf
    if (sale.damaged) continue;
    let units = 0;
    for (const i of sale.items) {
      if (i.menuItemId !== undefined) units += (inDish.get(i.menuItemId) || 0) * i.qty;
      else if (itemMatchesProduct(i, item)) units += i.qty + (i.freeQty || 0);
    }
    if (units) lines.push({ key: sale.id, at: recordTime(sale), kind: sale.returnOf ? "return" : "sale", qty: r3(-units), text: sale.customer, sale, by: sale.by });
  }
  for (const order of data.purchases) {
    const units = order.items.reduce((sum, i) => sum + (itemOf(i, [item]) ? i.qty : 0), 0);
    if (units) lines.push({ key: order.id, at: recordTime(order), kind: "purchase", qty: r3(units), text: order.supplier, by: order.by });
  }
  for (const m of data.moves) {
    if (m.productId === item.id) lines.push({ key: m.id, at: Date.parse(m.at), kind: m.kind, qty: m.qty, text: m.note || "", by: m.by });
  }
  lines.sort((a, b) => b.at - a.at);

  // Back from what is there today
  let after: number | undefined = item.stock;
  return lines.map(line => {
    const now = after;
    if (after !== undefined) after = r3(after - line.qty);
    // It cannot have been below nothing: before this the records are not complete
    if (after !== undefined && after < 0) after = undefined;
    return { ...line, after: now };
  });
}
