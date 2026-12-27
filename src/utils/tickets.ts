/** Small papers for an 80 mm printer besides the receipt: a kitchen ticket, a shift report. */

import { formatCedi, paymentLabel, type DrawerCount, type KitchenTicket, type ShopSettings } from "../context/AppContext";
import { fontsReady } from "./labels";
import { printPages } from "./printPages";
import { drawRows, type PaperRow } from "./receiptPdf";
import type { ShiftReport } from "./shiftReport";

const WIDTH_MM = 80;

async function printRows(rows: PaperRow[]) {
  await fontsReady();
  const page = drawRows(rows);
  await printPages([page], WIDTH_MM, Math.ceil((page.height / page.width) * WIDTH_MM));
}

const stamp = (iso: string | number) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** What the kitchen has to make. No prices: those are nobody's business there. */
export const printKitchenTicket = (t: KitchenTicket) =>
  printRows([
    { kind: "center", text: t.label, size: 40, bold: true },
    { kind: "pair", left: `#${t.ticketNo}`, right: stamp(t.createdAt), size: 24 },
    { kind: "rule" },
    ...t.items.flatMap<PaperRow>(i => [
      { kind: "text", text: `${i.qty} × ${i.name}`, size: 34 },
      ...(i.note ? [{ kind: "text" as const, text: `     ${i.note}`, size: 28 }] : []),
      { kind: "gap", h: 8 },
    ]),
  ]);

/** One count of the drawer, with what was sold since the count before it. */
export const printShiftReport = (count: DrawerCount, report: ShiftReport, settings: ShopSettings) => {
  const off = Math.round((count.counted - count.expected) * 100) / 100;
  const line = (left: string, right: string, bold = false): PaperRow => ({ kind: "pair", left, right, size: bold ? 26 : 22, bold });
  return printRows([
    { kind: "center", text: settings.shopName, size: 30, bold: true },
    { kind: "center", text: "Shift report", size: 24 },
    { kind: "rule" },
    line("From", stamp(report.from)),
    line("To", stamp(report.to)),
    ...(count.by ? [line("Counted by", count.by)] : []),
    { kind: "rule" },
    line("Sales", String(report.count)),
    ...report.paid.map(p => line(p.id === "due" ? "On credit" : paymentLabel(p.id), formatCedi(p.amount))),
    ...(report.discounts ? [line("Discounts", formatCedi(report.discounts))] : []),
    ...(report.returns ? [line("Returned", formatCedi(report.returns))] : []),
    line("TOTAL", formatCedi(report.total), true),
    { kind: "rule" },
    ...(report.drawerIn === undefined ? [] : [line("Into the drawer", formatCedi(report.drawerIn))]),
    ...(report.drawerOut === undefined ? [] : [line("Out of the drawer", formatCedi(report.drawerOut))]),
    line("Should be", formatCedi(count.expected)),
    line("Counted", formatCedi(count.counted)),
    line(off < 0 ? "Short" : off > 0 ? "Over" : "Difference", formatCedi(Math.abs(off)), true),
  ]);
};
