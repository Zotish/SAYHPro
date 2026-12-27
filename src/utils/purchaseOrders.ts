/**
 * What was ordered from a supplier and has not come yet. Goods that come are a
 * purchase like any other, which says which order it belongs to: how much of an
 * order has come is counted from those, so it is right again when one is corrected.
 */

import type { Purchase, PurchaseItem } from "../context/AppContext";
import { sameName } from "./averageCost.ts";
import { r3 } from "./stock.ts";

export type OrderedItem = Pick<PurchaseItem, "product" | "productId" | "qty" | "cost">;

export interface PurchaseOrder {
  id: string;
  supplier: string;
  /** ISO */
  at: string;
  /** YYYY-MM-DD: the day it should come. */
  expected?: string;
  items: OrderedItem[];
  /** ISO: closed by hand, though not all of it came. */
  closedAt?: string;
  by?: string;
}

const about = (a: Pick<OrderedItem, "product" | "productId">, b: Pick<OrderedItem, "product" | "productId">) =>
  a.productId !== undefined && b.productId !== undefined ? a.productId === b.productId : sameName(a.product, b.product);

/** How many of each line have come. */
export function cameOf(order: PurchaseOrder, purchases: Array<Pick<Purchase, "orderId" | "items">>): number[] {
  const came = purchases.filter(p => p.orderId === order.id).flatMap(p => p.items);
  return order.items.map(line => r3(came.filter(i => about(line, i)).reduce((sum, i) => sum + i.qty, 0)));
}

/** What is still to come. */
export function restOf(order: PurchaseOrder, purchases: Array<Pick<Purchase, "orderId" | "items">>): OrderedItem[] {
  const came = cameOf(order, purchases);
  return order.items.map((line, i) => ({ ...line, qty: r3(line.qty - came[i]) })).filter(line => line.qty > 0);
}

/** The day an order should come, as it is kept, and back. */
export const dayKey = (day: number): string => {
  const d = new Date(day);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const keyDay = (key: string): number => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
};

export type OrderState = "open" | "part" | "done" | "closed";

export function orderState(order: PurchaseOrder, purchases: Array<Pick<Purchase, "orderId" | "items">>): OrderState {
  if (!restOf(order, purchases).length) return "done";
  if (order.closedAt) return "closed";
  return cameOf(order, purchases).some(n => n > 0) ? "part" : "open";
}

export const orderTotal = (items: Array<Pick<OrderedItem, "qty" | "cost">>) => Math.round(items.reduce((sum, i) => sum + i.qty * i.cost, 0) * 100) / 100;

/** The order as it is sent to the supplier. Prices stay out of it: those are the supplier's to say. */
export function orderText(order: Pick<PurchaseOrder, "id" | "items" | "expected">, shop: { shopName: string; phone?: string }, day?: string): string {
  return [
    `Order ${order.id} from ${shop.shopName}`,
    ...order.items.map(i => `• ${i.product}: ${i.qty}`),
    ...(day ? [`Needed by ${day}`] : []),
    ...(shop.phone ? [`Tel ${shop.phone}`] : []),
  ].join("\n");
}
