/**
 * Who a sale belongs to, and what is still owed for it. A customer's record
 * keeps one figure: what they owe in all. A payment clears their oldest debt
 * first, so whatever is still owed belongs to the newest things they took.
 */

import { recordTime } from "./erpCalculations.ts";

export interface DebtSale {
  id: string;
  customer: string;
  customerPhone?: string;
  due: number;
  paid: number;
  createdAt?: string;
  date?: string;
  returnOf?: string;
}
interface Person {
  id: number;
  name: string;
  phone: string;
  due: number;
  dueSince?: string;
}
interface Noted {
  kind: string;
  amount: number;
  at: string;
  ref?: string;
  note?: string;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** The note of a debt from before the records. The same kind of entry is used for suppliers. */
export const OLD_DEBT = "Old customer debt";

/** Is a sale kept on a customer's record? A sale on credit always is: someone owes it. */
export const isNamed = (s: Pick<DebtSale, "customer" | "due">) => !["", "Walk-in", "Walk-in Customer"].includes((s.customer || "").trim()) || s.due > 0;

const nameOn = (s: Pick<DebtSale, "customer">) => ((s.customer || "").trim() || "Walk-in Customer").toLowerCase();

/** Where that customer is in the list, by name or number. */
export const customerAt = <C extends { name: string; phone: string }>(list: C[], s: Pick<DebtSale, "customer" | "customerPhone">) => {
  const name = nameOn(s);
  return list.findIndex(c => c.name.toLowerCase() === name || (!!s.customerPhone && c.phone === s.customerPhone));
};

/** The customer whose record a sale is on, if it is on one. */
export const customerOf = <C extends { name: string; phone: string }>(list: C[], s: Pick<DebtSale, "customer" | "customerPhone" | "due">): C | undefined =>
  isNamed(s) ? list[customerAt(list, s)] : undefined;

/** Something taken on credit, and how much of it is still to be paid. */
interface Debt {
  at: number;
  saleId?: string;
  amount: number;
  left: number;
}

/** Every customer's debts, newest first, with what is left of each. `older`: owed from before anything on record. */
export function debtsByCustomer(customers: Person[], sales: DebtSale[], ledger: Noted[]): Map<number, { debts: Debt[]; older: number }> {
  const back = new Map<string, number>();
  for (const s of sales) if (s.returnOf && s.due) back.set(s.returnOf, (back.get(s.returnOf) || 0) + s.due);
  const all = new Map<number, Debt[]>(customers.map(c => [c.id, []]));
  for (const s of sales) {
    if (s.returnOf || !(s.due > 0)) continue;
    const holder = customerOf(customers, s);
    const amount = r2(s.due + (back.get(s.id) || 0));
    if (holder && amount > 0) all.get(holder.id)!.push({ at: recordTime(s), saleId: s.id, amount, left: 0 });
  }
  for (const e of ledger) {
    if (!(e.amount > 0) || !(e.kind === "credit_given" || (e.kind === "opening_adjust" && e.note === OLD_DEBT))) continue;
    all.get(Number(e.ref))?.push({ at: Date.parse(e.at), amount: e.amount, left: 0 });
  }
  return new Map(
    customers.map(c => {
      let owed = Math.max(0, c.due);
      const debts = all.get(c.id)!.sort((a, b) => b.at - a.at);
      for (const d of debts) {
        d.left = r2(Math.min(d.amount, owed));
        owed = r2(owed - d.left);
      }
      return [c.id, { debts, older: owed }];
    })
  );
}

/** What was paid for each sale after the day it was made (sale id → amount). */
export function paidLater(customers: Person[], sales: DebtSale[], ledger: Noted[]): Map<string, number> {
  const later = new Map<string, number>();
  for (const { debts } of debtsByCustomer(customers, sales, ledger).values())
    for (const d of debts) if (d.saleId && d.amount - d.left > 0.004) later.set(d.saleId, r2(d.amount - d.left));
  return later;
}

/** When a customer was last in the shop: the newest sale to them. 0 when there is none on record. */
export const lastSaleTo = (customer: Person, sales: DebtSale[]): number =>
  sales.reduce((t, s) => (!s.returnOf && customerOf([customer], s) ? Math.max(t, recordTime(s) || 0) : t), 0);

/** When they last paid off some of what they owe. 0 when that is not on record. */
export const lastPaymentOf = (customer: Pick<Person, "id">, ledger: Noted[]): number =>
  ledger.reduce((t, e) => (e.kind === "due_collected" && e.amount > 0 && e.ref === String(customer.id) ? Math.max(t, Date.parse(e.at) || 0) : t), 0);

/** A sale as it stands today: with what was paid for it since. */
export const asPaid = <S extends DebtSale>(sale: S, later: Map<string, number>): S => {
  const more = later.get(sale.id);
  return more ? { ...sale, paid: r2(sale.paid + more), due: r2(sale.due - more) } : sale;
};

/** Gives any sale as it stands today. It starts from the record, so a sale it gave before stays the same. */
export const standing = <S extends DebtSale>(customers: Person[], sales: S[], ledger: Noted[]): ((sale: S) => S) => {
  const later = paidLater(customers, sales, ledger);
  const onRecord = new Map(sales.map(s => [s.id, s]));
  return sale => asPaid(onRecord.get(sale.id) ?? sale, later);
};

/**
 * The day the oldest unpaid part of a customer's debt was taken, or undefined
 * when they owe nothing. NaN: from before the records, so nobody can tell from them.
 */
export function owesSince(customer: Person, sales: DebtSale[], ledger: Noted[]): number | undefined {
  if (!(customer.due > 0.004)) return undefined;
  const { debts, older } = debtsByCustomer([customer], sales, ledger).get(customer.id)!;
  if (older > 0.004) return NaN;
  return debts.filter(d => d.left > 0).at(-1)?.at;
}
