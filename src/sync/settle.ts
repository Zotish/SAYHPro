/**
 * Two phones can each be right and still not add up: both sold the last three
 * tins, or one took a delivery at a new price while the other was selling. The
 * server looks at every change that comes in and sends out what is needed to put
 * it right, so stock and money never go below nothing and the books agree.
 */

import type { LedgerEntry } from "../utils/financialStatements.ts";
import { buildBalanceSheet } from "../utils/financialStatements.ts";
import { newId } from "../utils/ids.ts";
import { applyOps, type Op, type Records } from "./ops.ts";
import type { Row } from "./records.ts";

const num = (n: unknown) => (typeof n === "number" && isFinite(n) ? n : 0);
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const rowsOf = (records: Records, name: keyof Records) => (records[name] as Row[] | undefined) || [];

/** What the stock of an item is worth at its buying price. The same rule as in the app. */
const worth = (stock: number, buyPrice: number, type: unknown) => (type === "service" ? 0 : Math.max(0, stock) * buyPrice);

/** How far the two sides of the balance sheet are apart. */
export function booksOff(records: Records, now = Date.now()): number {
  const books = (records.books || {}) as { openingCapital?: number; openedAt?: string };
  const list = (name: keyof Records) => rowsOf(records, name) as never;
  return buildBalanceSheet(
    {
      sales: list("sales"), expenses: list("expenses"), purchases: list("purchases"), products: list("products"), customers: list("customers"),
      suppliers: list("suppliers"), accounts: list("accounts"), ledger: list("ledger"), fixedAssets: list("fixedAssets"),
      openingCapital: num(books.openingCapital), openedAt: books.openedAt || "",
    },
    now
  ).difference;
}

/**
 * The changes that put `after` right. `ops` turned `before` into `after`.
 * `offBefore`: how far the books were apart before that, which is not for us to change.
 */
export function settle(before: Records, after: Records, ops: Op[], offBefore: number): Op[] {
  const fixes: Op[] = [];
  const at = new Date().toISOString();
  const post = (entry: Omit<LedgerEntry, "id" | "at">) => {
    const id = `LG-${newId()}`;
    fixes.push({ c: "ledger", id, v: { id, at, ...entry, amount: r6(entry.amount) } });
  };

  // ---------- Stock: its value moved by something else than the phone thought ----------
  const thought = new Map<string, number>();
  for (const op of ops) {
    if (op.c !== "products" || !op.id) continue;
    let moved = 0;
    if (op.v) moved = worth(num(op.v.stock), num(op.v.buyPrice), op.v.type);
    else if (op.saw) {
      const { stock: hadStock, buyPrice: hadPrice, type: wasType } = op.saw;
      const stock = op.set && "stock" in op.set ? num(op.set.stock) : hadStock + num(op.add?.stock);
      const price = op.set && "buyPrice" in op.set ? num(op.set.buyPrice) : hadPrice;
      const type = op.set && "type" in op.set ? op.set.type : op.unset?.includes("type") ? undefined : wasType;
      moved = (op.del ? 0 : worth(stock, price, type)) - worth(hadStock, hadPrice, wasType);
    } else continue;
    thought.set(op.id, (thought.get(op.id) || 0) + moved);
  }
  if (thought.size) {
    const was = new Map(rowsOf(before, "products").map(p => [String(p.id), p]));
    const is = new Map(rowsOf(after, "products").map(p => [String(p.id), p]));
    const value = (p?: Row) => (p ? worth(num(p.stock), num(p.buyPrice), p.type) : 0);
    for (const [id, moved] of thought) {
      const gap = value(is.get(id)) - value(was.get(id)) - moved;
      const name = String((is.get(id) || was.get(id))?.name || "");
      if (Math.abs(gap) > 0.005) post({ kind: "stock_adjust", amount: gap, ref: id, note: `Two phones changed it: ${name}`.trim() });
      const stock = num(is.get(id)?.stock);
      if (stock < 0) fixes.push({ c: "products", id, add: { stock: r6(-stock) } });
    }
  }

  // ---------- Nothing goes below zero ----------
  const touched = (name: string) => new Set(ops.filter(op => op.c === name && op.id).map(op => op.id));
  const batches = touched("batches");
  for (const b of batches.size ? rowsOf(after, "batches") : []) {
    if (batches.has(String(b.id)) && num(b.qty) < 0) fixes.push({ c: "batches", id: String(b.id), add: { qty: r6(-num(b.qty)) } });
  }
  const accounts = touched("accounts");
  for (const a of accounts.size ? rowsOf(after, "accounts") : []) {
    const short = -num(a.balance);
    if (!accounts.has(String(a.id)) || short < 0.005) continue;
    // The same as when one phone spends more than an account holds: the rest came from the owner
    fixes.push({ c: "accounts", id: String(a.id), add: { balance: r6(short), out: r6(-short) } });
    post({ kind: "capital_in", amount: short, accountId: String(a.id), note: "Owner covered: two phones paid from it" });
  }

  // ---------- Whatever is left, such as one bill paid on two phones ----------
  const off = booksOff(applyOps(after, fixes)) - offBefore;
  if (Math.abs(off) > 0.05) post({ kind: "opening_adjust", amount: off, note: "Two phones changed the same record" });
  return fixes;
}
