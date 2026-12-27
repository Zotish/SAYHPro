/** Small rules about stock that more than one part of the app needs. */

import { isMeasured } from "./barcodes.ts";
import { newId } from "./ids.ts";

export type StockStatus = "in-stock" | "low-stock" | "out-of-stock";

export function stockStatus(stock: number, min: number, type?: "goods" | "service"): StockStatus {
  if (type === "service") return "in-stock";
  if (stock <= 0) return "out-of-stock";
  if (stock <= min) return "low-stock";
  return "in-stock";
}

/**
 * How many whole ones can be sold. The kitchen takes a hundredth of a bottle:
 * 23.99 is shown as 24 left, so 24 can be sold.
 */
export const wholeLeft = (p: { stock: number; type?: "goods" | "service" }): number =>
  p.type === "service" ? Infinity : Math.max(0, Math.floor(Math.round(p.stock * 10) / 10));

export const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** How much can be sold: whole ones, or any part of what is weighed or measured. */
export const leftToSell = (p: { stock: number; type?: "goods" | "service"; unit?: string }): number =>
  p.type !== "service" && isMeasured(p.unit) ? Math.max(0, r3(p.stock)) : wholeLeft(p);

/** Goods that came in together, with a number and a date after which they cannot be sold. */
export interface Batch {
  id: string;
  productId: number;
  no: string;
  /** YYYY-MM-DD */
  expiry?: string;
  /** How many are left. */
  qty: number;
  /** ISO: when it came in. */
  at: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The end of a batch's last good day. */
export function expiryTime(expiry?: string): number {
  if (!expiry) return Infinity;
  const [y, m, d] = expiry.split("-").map(Number);
  return new Date(y, m - 1, d + 1).getTime();
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * A date as it is printed on a pack: 06/27 or 06/2027 is the end of that month,
 * 15/06/27 that day. Also 2027-06-15. Empty when it is not a date.
 */
export function readExpiry(text: string): string {
  const parts = text.trim().split(/[^0-9]+/).filter(Boolean).map(Number);
  let y: number, m: number, d: number;
  if (parts.length === 3 && parts[0] > 31) [y, m, d] = parts;
  else if (parts.length === 3) [d, m, y] = parts;
  else if (parts.length === 2) {
    [m, y] = parts[0] > 31 ? [parts[1], parts[0]] : parts;
    d = new Date(y < 100 ? 2000 + y : y, m, 0).getDate();
  } else return "";
  if (y < 100) y += 2000;
  const good = m >= 1 && m <= 12 && y >= 2000 && y < 2100 && d >= 1 && d <= new Date(y, m, 0).getDate();
  return good ? `${y}-${pad(m)}-${pad(d)}` : "";
}

/** A saved date the way it is typed: "06/27" for the end of a month, "15/06/27" for any other day. */
export function typedExpiry(expiry?: string): string {
  if (!expiry) return "";
  const [y, m, d] = expiry.split("-").map(Number);
  const month = `${pad(m)}/${pad(y % 100)}`;
  return d === new Date(y, m, 0).getDate() ? month : `${pad(d)}/${month}`;
}

/** Puts the strokes in while a date is typed with digits only: "0627" → "06/27", "15062027" → "15/06/2027". */
export function typeExpiry(text: string): string {
  if (/^\d\/$|^\d\d\/\d\/$/.test(text)) return text.replace(/(\d)\/$/, "0$1");
  const d = text.replace(/\D/g, "").slice(0, 8);
  // "062027": no month is called 20, so this is a month and a whole year
  const cut = d.length > 4 && d.length < 7 && d.slice(2, 4) === "20" ? [d.slice(0, 2), d.slice(2)] : [d.slice(0, 2), d.slice(2, 4), d.slice(4)];
  return cut.filter(Boolean).join("/");
}

/** "Jun 2027" for the end of a month, "15 Jun 2027" for any other day. */
export function expiryText(expiry: string): string {
  const [y, m, d] = expiry.split("-").map(Number);
  const month = new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
  return d === new Date(y, m, 0).getDate() ? month : `${d} ${month}`;
}

/** Whole days until a batch can no longer be sold: 0 on its last day, below 0 after it. */
export const daysToExpiry = (expiry: string | undefined, now: number): number =>
  expiry ? Math.floor((expiryTime(expiry) - 1 - now) / DAY_MS) : Infinity;

/** Batches in the order they are sold: the first to expire goes first. What has expired is not sold, so it comes last. */
export const inSellingOrder = (batches: Batch[], now: number) => {
  const turn = (b: Batch) => {
    const t = expiryTime(b.expiry);
    return t <= now ? Number.MAX_SAFE_INTEGER : Math.min(t, 1e15);
  };
  return [...batches].sort((a, b) => turn(a) - turn(b) || a.at.localeCompare(b.at));
};

export interface BatchPart {
  id: string;
  qty: number;
}

/**
 * Which batches `qty` units come from. Units that belong to no batch are older
 * than the batches, so they go first: a batch near its date stays on the list
 * until its own units are gone.
 */
export function takeFromBatches(batches: Batch[], productId: number, qty: number, stock: number, now: number): BatchPart[] {
  const mine = batches.filter(b => b.productId === productId && b.qty > 0);
  let left = r3(qty - Math.max(0, stock - mine.reduce((sum, b) => sum + b.qty, 0)));
  const taken: BatchPart[] = [];
  for (const b of inSellingOrder(mine, now)) {
    if (left <= 0) break;
    const part = Math.min(b.qty, left);
    taken.push({ id: b.id, qty: r3(part) });
    left = r3(left - part);
  }
  return taken;
}

/** The batches with these units taken out (or put back, when the numbers are below zero). */
export function moveBatches(batches: Batch[], parts: BatchPart[]): Batch[] {
  if (!parts.length) return batches;
  const out = new Map<string, number>();
  parts.forEach(p => out.set(p.id, (out.get(p.id) || 0) + p.qty));
  return batches.map(b => (out.has(b.id) ? { ...b, qty: r3(Math.max(0, b.qty - out.get(b.id)!)) } : b));
}

/** The batches with units that came in added. Without a number or a date there is no batch. */
export function intoBatch(batches: Batch[], productId: number, qty: number, no = "", expiry?: string): Batch[] {
  if (!(qty > 0) || (!no && !expiry)) return batches;
  const same = batches.find(b => b.productId === productId && b.no === no && b.expiry === expiry);
  if (same) return moveBatches(batches, [{ id: same.id, qty: -qty }]);
  return [{ id: `BT-${newId()}`, productId, no, expiry, qty, at: new Date().toISOString() }, ...batches];
}
