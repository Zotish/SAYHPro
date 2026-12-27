/**
 * The cart on Sell. It stays as it was left when another page is opened or the app
 * is closed, until the sale is made.
 */

import type { CartItem, Customer, Product, Sale } from "../context/AppContext";
import { addOnsKey, addOnsPrice } from "./addOns.ts";
import { shopStore } from "./shopStore.ts";
import { leftToSell, r3 } from "./stock.ts";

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

/** Which line this is. The same item with other add-ons is a line of its own. */
export const lineKey = (line: Pick<CartItem, "id" | "addOns">) => addOnsKey(line.id, line.addOns);

/** How many of an item are in the cart, the free ones too. `but`: a line that is being changed. */
export const inCart = (lines: CartItem[], id: number, but?: string) =>
  r3(lines.reduce((sum, l) => sum + (l.id === id && lineKey(l) !== but ? l.qty + (l.freeQty || 0) : 0), 0));

/** The lines as they can be sold now. The stock list may have changed since they were put in. */
export function linesNow(lines: CartItem[], products: Product[]): CartItem[] {
  /** What is left of an item for the next line of it. */
  const left = new Map<number, number>();
  return lines.flatMap(line => {
    const p = products.find(x => x.id === line.id);
    const room = p ? left.get(p.id) ?? leftToSell(p) : 0;
    const qty = Math.min(line.qty, room);
    if (!p || qty <= 0) return [];
    const freeQty = Math.max(0, Math.min(line.freeQty || 0, r3(room - qty)));
    left.set(p.id, r3(room - qty - freeQty));
    const list = Math.round((p.sellPrice + addOnsPrice(line.addOns)) * 100) / 100;
    // A price agreed with the customer stays; the list price is today's
    const price = line.price === (line.originalPrice ?? line.price) ? list : line.price;
    return [
      {
        ...line,
        qty,
        freeQty,
        price,
        originalPrice: list,
        buyPrice: p.buyPrice,
        discount: Math.max(0, list - price) * qty,
        freeItemValue: list,
        image: p.image,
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

// ---------- Carts put aside ----------

/** A cart that waits while other people are served. It takes nothing off the shelf. */
export interface HeldCart {
  id: string;
  /** ISO */
  at: string;
  cart: OpenCart;
  by?: string;
}

/** The cart the way it is put aside: photos come from the stock list again when it is opened. */
export const asHeld = (cart: OpenCart): OpenCart => ({ ...cart, lines: cart.lines.map(({ image: _, ...line }) => line) });

export const cartTotal = (cart: Pick<OpenCart, "lines" | "discount">) =>
  Math.max(0, Math.round((cart.lines.reduce((sum, l) => sum + l.price * l.qty, 0) - (cart.discount || 0)) * 100) / 100);
