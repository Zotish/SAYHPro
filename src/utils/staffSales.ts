/** Who sold how much. A return comes off the person who made the sale, not the one who took it back. */

import type { Sale } from "../context/AppContext";
import { inRange, recordTime, type DateRange } from "./erpCalculations.ts";

export interface SellerTotal {
  /** Employee id, "owner", or "" for sales from before people signed in by name. */
  id: string;
  name: string;
  total: number;
  /** Sales made, returns not counted. */
  count: number;
  /** Their sales and what came back of them, newest first. */
  sales: Sale[];
}

export function salesBySeller(sales: Sale[], range: DateRange | null): SellerTotal[] {
  const byId = new Map(sales.map(s => [s.id, s]));
  const totals = new Map<string, SellerTotal>();
  for (const sale of sales) {
    if (!inRange(recordTime(sale), range)) continue;
    const made = (sale.returnOf && byId.get(sale.returnOf)) || sale;
    const id = String(made.byId ?? "");
    let one = totals.get(id);
    if (!one) totals.set(id, (one = { id, name: made.by || "", total: 0, count: 0, sales: [] }));
    one.total += sale.grandTotal;
    if (!sale.returnOf) one.count += 1;
    one.sales.push(sale);
  }
  return [...totals.values()].sort((a, b) => b.total - a.total);
}
