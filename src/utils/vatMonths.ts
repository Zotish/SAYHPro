import { monthKey, monthRange, inRange, recordTime, saleVat, startOfDay, type CostedSale } from "./erpCalculations.ts";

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
  /** What of it is still to be paid. */
  left: number;
  status: "paid" | "due";
  /** The month is not over yet: nothing to pay for it so far. */
  running?: boolean;
  challanNo?: string;
  paidDate?: string;
  paymentMethod?: string;
}

type TaxedSale = Pick<CostedSale, "tax"> & { grandTotal: number; createdAt?: string; date?: string };
interface VatEntry {
  kind: string;
  amount: number;
  ref?: string;
}

const cents = (n: number) => Math.round(n * 100) / 100;
const monthBack = (now: Date, n: number) => new Date(now.getFullYear(), now.getMonth() - n, 1);
const booked = (ledger: ReadonlyArray<VatEntry>, kind: string, ref: string) => cents(ledger.reduce((sum, e) => sum + (e.kind === kind && e.ref === ref ? e.amount : 0), 0));
const firstSale = (sales: ReadonlyArray<TaxedSale>, now: Date) => sales.reduce((t, s) => Math.min(t, recordTime(s) || t), now.getTime());

/** One month with the VAT inside its sales. */
function monthOf(day: Date, sales: ReadonlyArray<TaxedSale>, now: Date): TaxMonthRecord {
  const range = monthRange(day);
  const mine = sales.filter(s => inRange(recordTime(s), range));
  const vat = cents(mine.reduce((sum, s) => sum + saleVat(s), 0));
  const month = day.toLocaleDateString("en-US", { month: "long" });
  const net = Math.max(0, vat);
  return {
    id: `VAT-${monthKey(day)}`,
    month,
    monthBn: month,
    year: day.getFullYear(),
    turnover: cents(mine.reduce((sum, s) => sum + s.grandTotal, 0)),
    outputVat: vat,
    inputRebate: 0,
    netPayable: net,
    left: net,
    status: "due",
    ...(monthKey(day) === monthKey(now) ? { running: true } : {}),
  };
}

/**
 * What is still to be paid of each month. A payment made here says which month
 * it was for; one made on the balance sheet does not, and pays the oldest first.
 */
function withPayments(months: TaxMonthRecord[], ledger: ReadonlyArray<VatEntry>): TaxMonthRecord[] {
  const known = new Set(months.map(m => m.id));
  let loose = ledger.reduce((sum, e) => sum + (e.kind === "vat_paid" && !known.has(e.ref || "") ? e.amount : 0), 0);
  return [...months]
    .reverse()
    .map((m): TaxMonthRecord => {
      if (m.status === "paid") return m;
      // More came back than was sold: that VAT is taken off another month
      loose += Math.max(0, m.inputRebate - m.outputVat);
      const open = m.netPayable - booked(ledger, "vat_paid", m.id);
      const left = Math.max(0, cents(open - loose));
      loose = Math.max(0, loose - open);
      return { ...m, left, status: m.running || left > 0.004 || !(m.netPayable > 0) ? "due" : "paid" };
    })
    .reverse();
}

/** The VAT returns of a shop, newest first: every month since its first sale. */
export function vatMonths(sales: ReadonlyArray<TaxedSale>, ledger: ReadonlyArray<VatEntry> = [], now = new Date()): TaxMonthRecord[] {
  const first = firstSale(sales, now);
  const months: TaxMonthRecord[] = [];
  for (let n = 0; monthRange(monthBack(now, n)).end > first; n++) months.push(monthOf(monthBack(now, n), sales, now));
  return withPayments(months, ledger);
}

// ---------- The demo shop ----------

/** Months of VAT the demo can look back on. */
const DEMO_MONTHS = 4;
/** VAT the demo paid on what it bought, as a share of the VAT in its sales. */
const DEMO_CREDIT = 0.78;
const DEMO_WAYS = ["GRA Taxpayers Portal (GCB Bank)", "MTN MoMo GRA e-Payment", "Bank of Ghana / Ecobank GRA Gateway"];

/** A finished month of the demo without VAT on its receipts: paid, unless the books say it is still owed. */
function demoMonth(n: number, sales: ReadonlyArray<TaxedSale>, ledger: ReadonlyArray<VatEntry>, now: Date): TaxMonthRecord {
  const day = monthBack(now, n);
  const month = monthOf(day, sales, now);
  if (month.outputVat) return month;
  const first = startOfDay(new Date(firstSale(sales, now))).getTime();
  const { start, end } = monthRange(day);
  let turnover = month.turnover;
  if (first > start) {
    // From before the demo's records: what its first eight weeks sold, with the ups and downs of a real shop
    const weeks = { start: first, end: first + 56 * 86_400_000 };
    const perDay = sales.reduce((sum, s) => sum + (inRange(recordTime(s), weeks) ? s.grandTotal : 0), 0) / 56;
    turnover = perDay * Math.round((end - start) / 86_400_000) * [1, 0.97, 1.05, 0.94][n % 4];
  }
  turnover = Math.round(turnover);
  const outputVat = Math.round(turnover / 6);
  const owed = booked(ledger, "vat_due", month.id);
  const net = owed > 0 ? owed : outputVat - Math.round(outputVat * DEMO_CREDIT);
  const paidOn = Math.min(now.getTime(), new Date(day.getFullYear(), day.getMonth() + 1, 11 + (day.getMonth() % 4)).getTime());
  return {
    ...month,
    turnover,
    outputVat,
    inputRebate: cents(outputVat - net),
    netPayable: net,
    left: owed > 0 ? net : 0,
    ...(owed > 0
      ? {}
      : {
          status: "paid",
          challanNo: `GRA-CHL-${6610382 + (day.getFullYear() % 100) * 12011 + day.getMonth() * 110873}`,
          paidDate: new Date(paidOn).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
          paymentMethod: DEMO_WAYS[day.getMonth() % DEMO_WAYS.length],
        }),
  };
}

/** The demo's returns, newest first. This month is one of them once VAT is on. */
export function demoVatMonths(sales: ReadonlyArray<TaxedSale>, ledger: ReadonlyArray<VatEntry>, vatOn: boolean, now = new Date()): TaxMonthRecord[] {
  const running = monthOf(now, sales, now);
  const months = vatOn || running.outputVat ? [running] : [];
  for (let n = 1; n <= DEMO_MONTHS || booked(ledger, "vat_due", `VAT-${monthKey(monthBack(now, n))}`) > 0; n++) months.push(demoMonth(n, sales, ledger, now));
  return withPayments(months, ledger);
}

/**
 * What to book in the demo when its VAT is switched on or off. Last month is to
 * be paid once it is on, so that paying VAT can be tried; off, nothing is owed.
 */
export function demoVatSwitch(on: boolean, sales: ReadonlyArray<TaxedSale>, ledger: ReadonlyArray<VatEntry>, now = new Date()): Array<{ id: string; month: string; amount: number }> {
  if (on) {
    const last = demoMonth(1, sales, ledger, now);
    return last.status === "paid" ? [{ id: last.id, month: last.month, amount: last.netPayable }] : [];
  }
  return demoVatMonths(sales, ledger, true, now)
    .filter(m => m.left > 0 && booked(ledger, "vat_due", m.id) > 0)
    .map(m => ({ id: m.id, month: m.month, amount: -m.left }));
}
