/**
 * The cart on Sell. It stays as it was left when another page is opened or the app
 * is closed, until the sale is made.
 */

import type { CartItem, Customer, Product, Sale } from "../context/AppContext";
import { shopStore } from "./shopStore.ts";
import { wholeLeft } from "./stock.ts";

const KEY = "dukan_cart";

/** Buys without a name. Most customers do, so every sale starts with this one. */
export const WALK_IN = "Walk-in Customer";

export interface OpenCart {
  lines: CartItem[];
  customer: string;
  customerPhone: string;
  discount: number;
  paymentMethod: Sale["paymentMethod"];
  cashGiven: string;
}

/** The lines as they can be sold now. The stock list may have changed since they were put in. */
export function linesNow(lines: CartItem[], products: Product[]): CartItem[] {
  return lines.flatMap(line => {
    const p = products.find(x => x.id === line.id);
    const room = p ? wholeLeft(p) : 0;
    const qty = Math.min(line.qty, room);
    if (!p || qty <= 0) return [];
    // A price agreed with the customer stays; the list price is today's
    const price = line.price === (line.originalPrice ?? line.price) ? p.sellPrice : line.price;
    return [
      {
        ...line,
        qty,
        freeQty: Math.max(0, Math.min(line.freeQty || 0, room - qty)),
        price,
        originalPrice: p.sellPrice,
        buyPrice: p.buyPrice,
        discount: Math.max(0, p.sellPrice - price) * qty,
        freeItemValue: p.sellPrice,
      },
    ];
  });
}

/** A cart that was kept, as it can go on now. */
export function cartNow(kept: OpenCart, products: Product[], customers: Customer[]): OpenCart | null {
  const lines = linesNow(kept.lines || [], products);
  if (lines.length === 0) return null;
  // Found by number as well: the name may have been corrected
  const who = customers.find(c => c.name === kept.customer) || customers.find(c => !!kept.customerPhone && c.phone === kept.customerPhone);
  const total = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
  return {
    lines,
    customer: who?.name || WALK_IN,
    customerPhone: who?.phone || "",
    discount: Math.min(kept.discount || 0, total),
    paymentMethod: kept.paymentMethod || "cash",
    cashGiven: kept.cashGiven || "",
  };
}

export function readCart(products: Product[], customers: Customer[]): OpenCart | null {
  try {
    const kept = JSON.parse(shopStore.getItem(KEY) || "null");
    return kept ? cartNow(kept, products, customers) : null;
  } catch {
    return null;
  }
}

export function keepCart(cart: OpenCart) {
  if (cart.lines.length) shopStore.setItem(KEY, JSON.stringify(cart));
  else dropCart();
}

export const dropCart = () => shopStore.removeItem(KEY);
