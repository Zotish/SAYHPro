/**
 * Goods the shop makes itself from other goods: a hamper, a loaf, a bottle filled
 * from a drum. Making them takes the parts off the shelf and puts the new goods
 * there at what the parts had cost.
 */

import type { Product, RecipeLine } from "../context/AppContext";
import { mixIn } from "./averageCost.ts";
import { moveBatches, r3, stockStatus, takeFromBatches, type Batch } from "./stock.ts";

const partOf = (products: Product[], line: RecipeLine) => products.find(p => p.id === line.productId && p.type !== "service");

/** What the parts of one cost. */
export const partsCost = (parts: RecipeLine[], products: Product[]): number =>
  Math.round(parts.reduce((sum, r) => sum + r.qty * (partOf(products, r)?.buyPrice || 0), 0) * 100) / 100;

/** How many whole ones the shelf has parts for. */
export function canMake(parts: RecipeLine[], products: Product[]): number {
  const lines = parts.filter(r => r.qty > 0);
  if (!lines.length) return 0;
  // A thousandth is forgiven: 0.3 kg in tenths is not quite 0.3
  return Math.max(0, Math.min(...lines.map(r => Math.floor(((partOf(products, r)?.stock || 0) + 0.0005) / r.qty))));
}

export interface Made {
  products: Product[];
  batches: Batch[];
  /** What was taken: the part, and how many. */
  used: Array<{ item: Product; qty: number }>;
  /** What the stock is worth more (or less) afterwards. Only when the item had no price yet is that not nothing. */
  gift: number;
}

/** The shelf once `n` of an item have been made. No more than there are parts for. */
export function make(item: Product, n: number, products: Product[], batches: Batch[], now: number): Made | null {
  const parts = (item.parts || []).filter(r => r.qty > 0 && r.productId !== item.id);
  const count = Math.min(Math.floor(n), canMake(parts, products));
  if (!(count > 0)) return null;
  const used = parts.map(r => ({ item: partOf(products, r)!, qty: r3(r.qty * count) }));
  const cost = used.reduce((sum, u) => sum + u.qty * (u.item.buyPrice || 0), 0);
  const { stock, buyPrice, gift } = mixIn(item, count, cost / count);
  const left = new Map(used.map(u => [u.item.id, Math.max(0, r3(u.item.stock - u.qty))]));
  return {
    products: products.map(p =>
      p.id === item.id
        ? { ...p, stock, buyPrice, status: stockStatus(stock, p.min, p.type) }
        : left.has(p.id)
          ? { ...p, stock: left.get(p.id)!, status: stockStatus(left.get(p.id)!, p.min, p.type) }
          : p
    ),
    batches: used.reduce((all, u) => moveBatches(all, takeFromBatches(all, u.item.id, u.qty, u.item.stock, now)), batches),
    used,
    gift,
  };
}
