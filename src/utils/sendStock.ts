/** Goods that go from one of the owner's shops to another. */

import type { LedgerEntry, NotificationItem, Product } from "../context/AppContext";
import type { Records } from "../sync/ops.ts";
import type { RecordName } from "../sync/records.ts";
import { mixIn } from "./averageCost.ts";
import { newId } from "./ids.ts";
import type { StockMove } from "./itemHistory.ts";
import { intoBatch, moveBatches, r3, stockStatus, takeFromBatches, type Batch } from "./stock.ts";

export interface Sent {
  item: Product;
  qty: number;
  /** The batches these units belong to. */
  batches: Array<Pick<Batch, "no" | "expiry" | "qty">>;
}

/** What changes in the shop it arrives at. */
export const ARRIVES: RecordName[] = ["products", "batches", "ledger", "notifications", "stockMoves"];

const withStock = (p: Product, stock: number): Product => ({ ...p, stock, status: stockStatus(stock, p.min, p.type) });

/** The goods on their way, and what is left here. No more goes than there is. */
export function sendOut(products: Product[], batches: Batch[], lines: Array<{ id: number; qty: number }>, now: number) {
  const sent: Sent[] = [];
  let left = batches;
  const stock = new Map<number, number>();
  for (const { id, qty: asked } of lines) {
    const item = products.find(p => p.id === id && p.type !== "service");
    const qty = item ? r3(Math.min(asked, item.stock)) : 0;
    if (!item || !(qty > 0) || stock.has(id)) continue;
    const parts = takeFromBatches(left, id, qty, item.stock, now);
    sent.push({ item, qty, batches: parts.map(({ id: batch, qty: n }) => ({ no: left.find(b => b.id === batch)!.no, expiry: left.find(b => b.id === batch)!.expiry, qty: n })) });
    left = moveBatches(left, parts);
    stock.set(id, r3(item.stock - qty));
  }
  return { sent, products: products.map(p => (stock.has(p.id) ? withStock(p, stock.get(p.id)!) : p)), batches: left };
}

export const worthOf = (sent: Sent[]) => sent.reduce((sum, s) => sum + s.qty * (s.item.buyPrice || 0), 0);

const plainName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
const sameItem = (item: Product, there: Product[]) =>
  there.find(p => p.type !== "service" && plainName(p.name) === plainName(item.name)) ||
  (item.barcode ? there.find(p => p.type !== "service" && p.barcode === item.barcode) : undefined);

/** The other shop once the goods are there. An item it does not have yet comes along with its price and photo. */
export function takeIn(records: Records, sent: Sent[], from: string, now = new Date()): Records {
  let products = (records.products as Product[] | undefined) || [];
  let batches = (records.batches as Batch[] | undefined) || [];
  let value = 0;
  const moves: StockMove[] = [];
  for (const { item, qty, batches: parts } of sent) {
    const known = sameItem(item, products);
    const id = known?.id ?? newId();
    // They cost here what they cost there, mixed with the ones on the shelf
    const mixed = known && mixIn(known, qty, item.buyPrice);
    const after = known && mixed ? withStock({ ...known, buyPrice: mixed.buyPrice }, mixed.stock) : withStock({ ...item, id }, qty);
    value += after.stock * (after.buyPrice || 0) - (known ? known.stock * (known.buyPrice || 0) : 0);
    products = known ? products.map(p => (p.id === id ? after : p)) : [after, ...products];
    for (const b of parts) batches = intoBatch(batches, id, b.qty, b.no, b.expiry);
    moves.push({ id: `SM-${newId()}`, at: now.toISOString(), productId: id, qty, kind: "came", note: from });
  }
  const what = sent.length === 1 ? `${sent[0].qty} × ${sent[0].item.name}` : `${sent.length} items`;
  const entry: LedgerEntry = { id: `LG-${newId()}`, at: now.toISOString(), kind: "capital_kind", amount: value, note: `Stock from ${from}: ${what}` };
  const news: NotificationItem = {
    id: newId(), type: "stock", title: `Stock from ${from}`, titleBn: `Akorae firi ${from}`, body: what, bodyBn: what, at: now.toISOString(), read: false,
    color: "bg-em-50 text-ink", badge: "bg-em-100 text-ink",
  };
  return {
    products,
    batches,
    ledger: value ? [entry, ...((records.ledger as LedgerEntry[] | undefined) || [])] : records.ledger,
    notifications: [news, ...((records.notifications as NotificationItem[] | undefined) || [])],
    stockMoves: [...moves, ...((records.stockMoves as StockMove[] | undefined) || [])],
  };
}
