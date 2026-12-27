/**
 * Points for the customers a shop knows by name. Every sale gives a part of its
 * total back in points, and one point pays one cedi of a later sale.
 */

import type { Customer } from "../context/AppContext";

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** What a sale of this total gives. `pct` is the shop's own share, 0 when it gives no points. */
export const pointsEarned = (total: number, pct = 0): number => (pct > 0 && total > 0 ? r2((total * pct) / 100) : 0);

/** How many of their points can go on a bill: no more than they have, and no more than there is to pay. */
export const pointsToUse = (customer: Pick<Customer, "points"> | undefined, toPay: number): number =>
  Math.max(0, r2(Math.min(customer?.points || 0, toPay)));

/**
 * What is on a customer's card: one that was scanned, or their own number. The end
 * of a long id is enough, and gives stripes a plain phone can read.
 */
export const cardOf = (c: Pick<Customer, "id" | "card">): string => c.card || `HC${String(c.id).slice(-10).padStart(6, "0")}`;

const plain = (code: string) => code.trim().toUpperCase();

/** The customer whose card this is. */
export const customerByCard = <C extends Pick<Customer, "id" | "card">>(code: string, customers: C[]): C | undefined => {
  const text = plain(code);
  return text ? customers.find(c => c.card && plain(c.card) === text) || customers.find(c => !c.card && cardOf(c) === text) : undefined;
};
