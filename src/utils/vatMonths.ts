import { monthKey, monthRange, inRange, recordTime, saleVat, type CostedSale } from "./erpCalculations.ts";

/** One month's VAT return, as the Tax page shows it. */
export interface TaxMonthRecord {
  id: string;
  month: string;
  monthBn: string;
  year: number;
  turnover: number;
  outputVat: number;
  inputRebate: number;
  netPayable: number;
  status: "paid" | "due";
  /** The month is not over yet: nothing to pay for it so far. */
  running?: boolean;
  challanNo?: string;
  paidDate?: string;
  paymentMethod?: string;
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** The VAT returns of a shop, newest first: every month since its first sale, with the VAT inside its sales. */
export function vatMonths(sales: ReadonlyArray<Pick<CostedSale, "tax"> & { grandTotal: number; createdAt?: string; date?: string }>, now = new Date()): TaxMonthRecord[] {
  const first = sales.reduce((t, s) => Math.min(t, recordTime(s) || t), now.getTime());
  const months: TaxMonthRecord[] = [];
  for (let day = new Date(now.getFullYear(), now.getMonth(), 1); monthRange(day).end > first; day = new Date(day.getFullYear(), day.getMonth() - 1, 1)) {
    const range = monthRange(day);
    const mine = sales.filter(s => inRange(recordTime(s), range));
    const vat = cents(mine.reduce((sum, s) => sum + saleVat(s), 0));
    const month = day.toLocaleDateString("en-US", { month: "long" });
    months.push({
      id: `VAT-${monthKey(day)}`,
      month,
      monthBn: month,
      year: day.getFullYear(),
      turnover: cents(mine.reduce((sum, s) => sum + s.grandTotal, 0)),
      outputVat: vat,
      inputRebate: 0,
      netPayable: Math.max(0, vat),
      status: "due",
      ...(months.length ? {} : { running: true }),
    });
  }
  return months;
}
