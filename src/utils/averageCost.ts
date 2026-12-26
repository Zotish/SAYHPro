/**
 * What the units of an item cost the shop once it was bought at more than one
 * price. New units are mixed with the ones on the shelf, and every unit then
 * counts at the average. Buying alone never makes a profit or a loss that way.
 *
 * The average is kept exactly; screens show it with two decimals.
 */

import type { Product, Purchase, PurchaseItem } from "../context/AppContext";
import { r3 } from "./stock.ts";

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Two prices are the same when they are written the same. */
export const samePrice = (a: number, b: number) => Math.abs(a - b) < 0.005;
/** What the books say when the owner types another buying price on an item. */
export const PRICE_TYPED = "Buying price changed";
/** A price as it is typed: 30.18, not 30.181818. */
export const typedPrice = (n: number) => String(Math.round(((n || 0) + Number.EPSILON) * 100) / 100);

export interface Shelf {
  stock: number;
  buyPrice: number;
}

/** The item on the stock list a line is about: by its number, or by name for a line that has none. */
export const itemOf = (line: Pick<PurchaseItem, "product" | "productId">, products: Product[]): Product | undefined =>
  products.find(p => p.type !== "service" && (line.productId === undefined ? sameName(p.name, line.product) : p.id === line.productId));

/**
 * The shelf after `qty` units came in at `cost` each. `gift` is what the shelf is
 * worth more without anyone having paid for it: units whose cost nobody knew
 * until now, and goods that cost nothing.
 */
export function mixIn(shelf: Shelf, qty: number, cost: number): Shelf & { gift: number } {
  const had = Math.max(0, shelf.stock || 0);
  const was = shelf.buyPrice || 0;
  const stock = r3((shelf.stock || 0) + qty);
  if (!(cost > 0)) return { stock, buyPrice: was, gift: qty * was };
  if (!(was > 0)) return { stock, buyPrice: cost, gift: had * cost };
  if (!(had > 0) || Math.abs(cost - was) < 1e-9) return { stock, buyPrice: had > 0 ? was : cost, gift: 0 };
  return { stock, buyPrice: (had * was + qty * cost) / (had + qty), gift: 0 };
}

/** The buying price a purchase line left behind. Older records took the new price for every unit. */
export function priceAfter(line: PurchaseItem): number {
  if (line.had === undefined) return line.cost > 0 ? line.cost : line.was || 0;
  return mixIn({ stock: line.had, buyPrice: line.was || 0 }, line.qty, line.cost).buyPrice;
}

export interface Delivery {
  /** The lines as they are kept: each knows its item, and how the shelf was before it. */
  lines: PurchaseItem[];
  /** The items after it, by id. */
  shelf: Map<number, Shelf>;
  /** What the lines on the stock list cost. */
  stocked: number;
  /** How much more the stock is worth without having been paid for. */
  gift: number;
  /** Anything else that moved the value of the stock. */
  adjust: number;
}

/** Goods that come in, line after line. `earlier`: what the same tap already brought in. */
export function takeDelivery(items: PurchaseItem[], products: Product[], earlier: ReadonlyMap<number, Shelf> = new Map()): Delivery {
  const shelf = new Map<number, Shelf>();
  let stocked = 0;
  let gift = 0;
  let adjust = 0;
  const lines = items.map(line => {
    const item = itemOf(line, products);
    if (!item) return line;
    const before = shelf.get(item.id) ?? earlier.get(item.id) ?? { stock: item.stock, buyPrice: item.buyPrice };
    const after = mixIn(before, line.qty, line.cost);
    shelf.set(item.id, { stock: after.stock, buyPrice: after.buyPrice });
    stocked += line.qty * line.cost;
    gift += after.gift;
    adjust += Math.max(0, after.stock) * after.buyPrice - Math.max(0, before.stock) * before.buyPrice - line.qty * line.cost - after.gift;
    return { ...line, productId: item.id, had: Math.max(0, before.stock), was: before.buyPrice };
  });
  return { lines, shelf, stocked, gift, adjust };
}

/**
 * What an item cost the last time it was bought, which is what the next one will
 * cost. `price` is its average cost: when that is no longer what the purchase
 * left behind, the owner has typed another one since, and that one counts.
 * `orders`: the newest first.
 */
export function lastCost(item: Pick<Product, "id" | "name">, price: number, orders: Array<Pick<Purchase, "items">>): number {
  for (const order of orders) {
    for (let i = order.items.length - 1; i >= 0; i--) {
      const line = order.items[i];
      if (!(line.cost > 0) || !(line.productId === undefined ? sameName(line.product, item.name) : line.productId === item.id)) continue;
      return samePrice(priceAfter(line), price) ? line.cost : price;
    }
  }
  return price;
}
