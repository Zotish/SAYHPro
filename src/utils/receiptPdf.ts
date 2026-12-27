import { Sale, ShopSettings, formatCedi, paymentLabel, GHANA_TAX_RATES } from "../context/AppContext";
import { canvasPagesToPdf, mmToPt } from "./pdf";
import { returnState, returnsOf } from "./returns";

export type ReceiptFormat = "thermal" | "a4";

const SANS = "'Inter', 'Cedi', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, Menlo, Consolas, 'Courier New', 'Cedi', monospace";
const INK = "#000000";
const MUTED = "#475569";
const LINE = "#cbd5e1";

/**
 * Everything a receipt shows, derived once so the screen and the PDF agree.
 * `sales` tells which goods came back later. A return itself is printed with
 * plain amounts under its own heading.
 */
export function receiptLines(sale: Sale, sales: Sale[] = []) {
  const back = !!sale.returnOf;
  const plain = (n: number | undefined) => (back ? Math.abs(n || 0) : n || 0);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const returns = back ? [] : returnsOf(sale, sales);
  const sum = (pick: (s: Sale) => number) => r2(returns.reduce((n, s) => n + pick(s), 0));
  const pointsUsed = plain(sale.pointsUsed);
  const haggle = sale.priceReduction ?? sale.items.reduce((s, i) => s + Math.max(0, ((i.originalPrice ?? i.price) - i.price) * i.qty), 0);
  const freeValue = sale.items.reduce((s, i) => s + (i.freeQty || 0) * (i.freeItemValue || i.price), 0);
  return {
    /** This is a return, not a sale. */
    back,
    forNo: sale.returnOfNo,
    by: sale.by,
    /** Every line of this sale came back. */
    cancelled: returns.length > 0 && returnState(sale, sales) === "all",
    returned: -sum(s => s.grandTotal) || 0,
    moneyBack: -sum(s => s.paid) || 0,
    items: sale.items.map(i => ({
      name: i.name,
      note: i.note,
      qty: plain(i.qty),
      price: i.price,
      listPrice: i.originalPrice && i.originalPrice > i.price ? i.originalPrice : undefined,
      total: r2(i.price * plain(i.qty)),
      freeQty: plain(i.freeQty),
    })),
    subtotal: plain(sale.subtotal),
    serviceCharge: plain(sale.serviceCharge),
    // Points that paid a part of it are a line of their own
    discount: r2(Math.max(0, plain(sale.cashDiscount ?? sale.discount) - pointsUsed)),
    pointsUsed,
    pointsEarned: plain(sale.pointsEarned),
    haggle: back ? 0 : haggle,
    freeValue: back ? 0 : freeValue,
    grandTotal: plain(sale.grandTotal),
    /** On a return: the money given back. */
    paid: plain(sale.paid),
    /** Still owed for this sale. On a return: what came off the customer's due. */
    due: back ? plain(sale.due) : Math.max(0, r2(sale.due + sum(s => s.due))),
    change: sale.change || 0,
    payment: back && !sale.paid ? "Off their due" : paymentLabel(sale.paymentMethod),
    tax: sale.tax && { vat: plain(sale.tax.vat), nhil: plain(sale.tax.nhil), getfund: plain(sale.tax.getfund) },
  };
}

export function receiptFileName(sale: Sale, format: ReceiptFormat) {
  return `${sale.invoiceNo}-${sale.returnOf ? "return" : format === "a4" ? "invoice" : "receipt"}.pdf`;
}

/** Short message to go with a shared receipt (WhatsApp / SMS). */
export function receiptShareText(sale: Sale, settings: ShopSettings, sales: Sale[] = []) {
  const d = receiptLines(sale, sales);
  const lines = [
    `${settings.shopName}`,
    d.back ? `Return ${sale.invoiceNo} for ${d.forNo} · ${sale.date} ${sale.time}` : `Receipt ${sale.invoiceNo} · ${sale.date} ${sale.time}`,
    ...d.items.map(i => `• ${i.name} × ${i.qty}${i.freeQty ? ` (+${i.freeQty} free)` : ""} — ${formatCedi(i.total)}`),
  ];
  if (d.back) {
    if (d.paid > 0) lines.push(`Given back: ${formatCedi(d.paid)} (${d.payment})`);
    if (d.due > 0) lines.push(`Off your due: ${formatCedi(d.due)}`);
  } else {
    lines.push(`Total: ${formatCedi(d.grandTotal)} (${d.payment})`);
    if (d.returned > 0) lines.push(d.cancelled ? "This sale was cancelled" : `Returned: -${formatCedi(d.returned)}`);
    if (d.due > 0) lines.push(`Balance due: ${formatCedi(d.due)}`);
  }
  lines.push("Medaase! Thank you.");
  return lines.join("\n");
}

/** Ghana numbers like "024 412 3456" → "233244123456" for wa.me links. */
export function toWhatsAppNumber(phone?: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("233")) return digits;
  if (digits.startsWith("0")) return `233${digits.slice(1)}`;
  return digits.length === 9 ? `233${digits}` : digits;
}

// ---------------------------------------------------------------------------
// Canvas helpers
// ---------------------------------------------------------------------------

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  words.forEach(w => {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = test;
  });
  if (line) lines.push(line);
  return lines;
}

// ---------------------------------------------------------------------------
// 80mm thermal receipt — one tall page
// ---------------------------------------------------------------------------

export type PaperRow =
  | { kind: "center"; text: string; size: number; bold?: boolean; color?: string }
  | { kind: "pair"; left: string; right: string; size: number; bold?: boolean; color?: string }
  | { kind: "text"; text: string; size: number; color?: string }
  | { kind: "rule" }
  | { kind: "gap"; h: number };

function thermalRows(sale: Sale, settings: ShopSettings, sales: Sale[]): PaperRow[] {
  const d = receiptLines(sale, sales);
  const rows: PaperRow[] = [];
  rows.push({ kind: "center", text: settings.shopName, size: 30, bold: true });
  if (settings.address) rows.push({ kind: "center", text: settings.address, size: 20, color: MUTED });
  if (settings.phone) rows.push({ kind: "center", text: `Tel: ${settings.phone}`, size: 20, color: MUTED });
  if (settings.vatRegistered && settings.tin) rows.push({ kind: "center", text: `TIN: ${settings.tin}`, size: 20, color: MUTED });
  rows.push({ kind: "rule" });
  if (d.cancelled) rows.push({ kind: "center", text: "CANCELLED", size: 26, bold: true });
  rows.push({ kind: "pair", left: d.back ? "Return" : "Receipt", right: sale.invoiceNo, size: 22, bold: true });
  if (d.forNo) rows.push({ kind: "pair", left: "For", right: d.forNo, size: 22 });
  rows.push({ kind: "pair", left: "Date", right: `${sale.date} ${sale.time}`, size: 22 });
  rows.push({ kind: "pair", left: "Customer", right: sale.customer, size: 22 });
  if (sale.tableName || (sale.orderType && sale.orderType !== "retail")) {
    rows.push({ kind: "pair", left: "Order", right: sale.tableName || sale.orderType!.replace("-", " "), size: 22 });
  }
  if (d.by) rows.push({ kind: "pair", left: "Served by", right: d.by, size: 22 });
  rows.push({ kind: "pair", left: d.back ? "Given back" : "Payment", right: d.payment, size: 22 });
  rows.push({ kind: "rule" });
  d.items.forEach(i => {
    rows.push({ kind: "text", text: i.name, size: 23 });
    if (i.note) rows.push({ kind: "text", text: `  ${i.note}`, size: 19, color: MUTED });
    const unit = i.listPrice ? `${formatCedi(i.price)} (was ${formatCedi(i.listPrice)})` : formatCedi(i.price);
    rows.push({ kind: "pair", left: `  ${i.qty} × ${unit}`, right: formatCedi(i.total), size: 21 });
    if (i.freeQty > 0) rows.push({ kind: "pair", left: `  + ${i.freeQty} free`, right: formatCedi(0), size: 20, color: MUTED });
  });
  rows.push({ kind: "rule" });
  rows.push({ kind: "pair", left: "Subtotal", right: formatCedi(d.subtotal), size: 22 });
  if (d.serviceCharge > 0) rows.push({ kind: "pair", left: "Service charge", right: formatCedi(d.serviceCharge), size: 22 });
  if (d.discount > 0) rows.push({ kind: "pair", left: "Discount", right: `-${formatCedi(d.discount)}`, size: 22 });
  if (d.pointsUsed > 0) rows.push({ kind: "pair", left: "Points", right: `-${formatCedi(d.pointsUsed)}`, size: 22 });
  rows.push({ kind: "gap", h: 6 });
  rows.push({ kind: "pair", left: "TOTAL", right: formatCedi(d.grandTotal), size: 30, bold: true });
  if (d.tax) {
    rows.push({ kind: "pair", left: `  incl. VAT ${GHANA_TAX_RATES.vat}%`, right: formatCedi(d.tax.vat), size: 19, color: MUTED });
    rows.push({ kind: "pair", left: `  incl. NHIL ${GHANA_TAX_RATES.nhil}%`, right: formatCedi(d.tax.nhil), size: 19, color: MUTED });
    rows.push({ kind: "pair", left: `  incl. GETFund ${GHANA_TAX_RATES.getfund}%`, right: formatCedi(d.tax.getfund), size: 19, color: MUTED });
  }
  if (d.returned > 0) rows.push({ kind: "pair", left: "Returned", right: `-${formatCedi(d.returned)}`, size: 22 });
  if (!d.back || d.paid > 0) rows.push({ kind: "pair", left: d.back ? "Given back" : "Paid", right: formatCedi(d.paid), size: 22 });
  if (d.moneyBack > 0) rows.push({ kind: "pair", left: "Given back", right: `-${formatCedi(d.moneyBack)}`, size: 22 });
  if (d.due > 0) rows.push({ kind: "pair", left: d.back ? "Off your due" : "Balance due", right: formatCedi(d.due), size: 22, bold: true });
  if (d.change > 0) rows.push({ kind: "pair", left: "Change", right: formatCedi(d.change), size: 22 });
  if (d.pointsEarned > 0) rows.push({ kind: "pair", left: d.back ? "Points taken back" : "Points earned", right: String(d.pointsEarned), size: 22 });
  if (d.haggle > 0 || d.freeValue > 0) {
    rows.push({ kind: "gap", h: 4 });
    if (d.haggle > 0) rows.push({ kind: "pair", left: "You saved (price)", right: formatCedi(d.haggle), size: 19, color: MUTED });
    if (d.freeValue > 0) rows.push({ kind: "pair", left: "Free items worth", right: formatCedi(d.freeValue), size: 19, color: MUTED });
  }
  rows.push({ kind: "rule" });
  rows.push({ kind: "center", text: settings.receiptFooter || "Thank you for shopping with us! Medaase!", size: 20 });
  return rows;
}

/** Draws a paper for an 80 mm printer. */
export function drawRows(rows: PaperRow[]): HTMLCanvasElement {
  const WIDTH = 640; // 80mm at 8 px/mm (~203 dpi)
  const PAD = 34;
  const rowHeight = (r: PaperRow) =>
    r.kind === "rule" ? 26 : r.kind === "gap" ? r.h : Math.round(("size" in r ? r.size : 20) * 1.45);

  // Measure first — wrapped centred lines add height
  const measure = document.createElement("canvas").getContext("2d")!;
  let height = PAD * 2;
  rows.forEach(r => {
    if (r.kind === "center") {
      measure.font = `${r.bold ? "700" : "400"} ${r.size}px ${SANS}`;
      height += wrapText(measure, r.text, WIDTH - PAD * 2).length * rowHeight(r);
    } else height += rowHeight(r);
  });

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = Math.ceil(height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = "middle";

  let y = PAD;
  rows.forEach(r => {
    const h = rowHeight(r);
    if (r.kind === "gap") {
      y += h;
      return;
    }
    if (r.kind === "rule") {
      ctx.strokeStyle = LINE;
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(PAD, y + h / 2);
      ctx.lineTo(WIDTH - PAD, y + h / 2);
      ctx.stroke();
      ctx.setLineDash([]);
      y += h;
      return;
    }
    ctx.fillStyle = r.color || INK;
    if (r.kind === "center") {
      ctx.font = `${r.bold ? "700" : "400"} ${r.size}px ${SANS}`;
      ctx.textAlign = "center";
      wrapText(ctx, r.text, WIDTH - PAD * 2).forEach(line => {
        ctx.fillText(line, WIDTH / 2, y + h / 2);
        y += h;
      });
      return;
    }
    if (r.kind === "text") {
      ctx.font = `600 ${r.size}px ${SANS}`;
      ctx.textAlign = "left";
      ctx.fillText(fitText(ctx, r.text, WIDTH - PAD * 2), PAD, y + h / 2);
      y += h;
      return;
    }
    // pair
    ctx.font = `${r.bold ? "700" : "400"} ${r.size}px ${MONO}`;
    ctx.textAlign = "right";
    ctx.fillText(r.right, WIDTH - PAD, y + h / 2);
    const rightW = ctx.measureText(r.right).width;
    ctx.font = `${r.bold ? "700" : "400"} ${r.size}px ${SANS}`;
    ctx.textAlign = "left";
    ctx.fillText(fitText(ctx, r.left, WIDTH - PAD * 2 - rightW - 16), PAD, y + h / 2);
    y += h;
  });
  return canvas;
}

// ---------------------------------------------------------------------------
// A4 invoice — paginated
// ---------------------------------------------------------------------------

function renderA4Canvases(sale: Sale, settings: ShopSettings, sales: Sale[]): HTMLCanvasElement[] {
  const W = 1240; // 210mm at ~150 dpi
  const H = 1754; // 297mm
  const M = 90;
  const d = receiptLines(sale, sales);
  const pages: HTMLCanvasElement[] = [];

  const newPage = () => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = "alphabetic";
    pages.push(c);
    return ctx;
  };

  const col = { item: M, qty: 760, unit: 930, total: W - M };
  const tableHeader = (ctx: CanvasRenderingContext2D, y: number) => {
    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(M, y, W - 2 * M, 48);
    ctx.fillStyle = INK;
    ctx.font = `700 22px ${SANS}`;
    ctx.textAlign = "left";
    ctx.fillText("Item", col.item + 14, y + 32);
    ctx.textAlign = "right";
    ctx.fillText("Qty", col.qty, y + 32);
    ctx.fillText("Unit price", col.unit + 60, y + 32);
    ctx.fillText("Amount", col.total - 14, y + 32);
    return y + 48;
  };

  // ---- Page 1 header
  let ctx = newPage();
  let y = M + 20;
  ctx.fillStyle = INK;
  ctx.textAlign = "left";
  ctx.font = `700 44px ${SANS}`;
  ctx.fillText(fitText(ctx, settings.shopName, 640), M, y + 24);
  ctx.font = `400 22px ${SANS}`;
  ctx.fillStyle = MUTED;
  const shopLines = [settings.businessType, settings.address, `Tel: ${settings.phone}`];
  if (settings.vatRegistered && settings.tin) shopLines.push(`TIN: ${settings.tin}`);
  shopLines.filter(Boolean).forEach((l, i) => ctx.fillText(fitText(ctx, l, 640), M, y + 70 + i * 32));

  ctx.textAlign = "right";
  ctx.fillStyle = INK;
  ctx.font = `700 52px ${SANS}`;
  ctx.fillText(d.back ? "CREDIT NOTE" : settings.vatRegistered ? "TAX INVOICE" : "INVOICE", W - M, y + 30);
  ctx.font = `600 24px ${MONO}`;
  ctx.fillText(sale.invoiceNo, W - M, y + 74);
  ctx.font = `400 22px ${SANS}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(`${sale.date} · ${sale.time}`, W - M, y + 108);
  if (d.forNo || d.cancelled) {
    ctx.fillStyle = INK;
    ctx.font = `700 22px ${SANS}`;
    ctx.fillText(d.cancelled ? "CANCELLED" : `For ${d.forNo}`, W - M, y + 142);
  }

  y += 70 + shopLines.length * 32 + 40;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(M, y);
  ctx.lineTo(W - M, y);
  ctx.stroke();

  // Bill to / payment
  y += 50;
  ctx.textAlign = "left";
  ctx.fillStyle = MUTED;
  ctx.font = `700 18px ${SANS}`;
  ctx.fillText(d.back ? "CUSTOMER" : "BILL TO", M, y);
  ctx.fillStyle = INK;
  ctx.font = `700 26px ${SANS}`;
  ctx.fillText(fitText(ctx, sale.customer, 600), M, y + 36);
  ctx.font = `400 22px ${SANS}`;
  ctx.fillStyle = MUTED;
  if (sale.customerPhone) ctx.fillText(sale.customerPhone, M, y + 68);
  if (sale.tableName) ctx.fillText(sale.tableName, M, y + (sale.customerPhone ? 100 : 68));

  ctx.textAlign = "right";
  ctx.fillStyle = MUTED;
  ctx.font = `700 18px ${SANS}`;
  ctx.fillText(d.back ? "GIVEN BACK" : "PAYMENT", W - M, y);
  ctx.fillStyle = INK;
  ctx.font = `700 26px ${SANS}`;
  ctx.fillText(d.payment, W - M, y + 36);
  ctx.font = `400 22px ${SANS}`;
  if (!d.back && !d.cancelled) {
    ctx.fillStyle = d.due > 0 ? "#000000" : "#15803d";
    ctx.fillText(d.due > 0 ? `Balance due ${formatCedi(d.due)}` : "Paid in full", W - M, y + 68);
  }
  if (d.by) {
    ctx.fillStyle = MUTED;
    ctx.fillText(`Served by ${d.by}`, W - M, y + (d.back || d.cancelled ? 68 : 100));
  }

  y += 140;
  y = tableHeader(ctx, y);

  // ---- Items (paginate)
  const ROW = 56;
  const bottomLimit = H - M - 60;
  d.items.forEach(i => {
    const extra = (i.note ? 26 : 0) + (i.freeQty > 0 ? 26 : 0);
    if (y + ROW + extra > bottomLimit) {
      ctx = newPage();
      y = tableHeader(ctx, M);
    }
    ctx.fillStyle = INK;
    ctx.textAlign = "left";
    ctx.font = `600 23px ${SANS}`;
    ctx.fillText(fitText(ctx, i.name, col.qty - col.item - 80), col.item + 14, y + 36);
    ctx.textAlign = "right";
    ctx.font = `400 23px ${MONO}`;
    ctx.fillText(String(i.qty), col.qty, y + 36);
    ctx.fillText(formatCedi(i.price), col.unit + 60, y + 36);
    ctx.font = `700 23px ${MONO}`;
    ctx.fillText(formatCedi(i.total), col.total - 14, y + 36);
    let yy = y + 36;
    ctx.font = `400 19px ${SANS}`;
    ctx.fillStyle = MUTED;
    ctx.textAlign = "left";
    if (i.listPrice) {
      ctx.textAlign = "right";
      ctx.fillText(`list ${formatCedi(i.listPrice)}`, col.unit + 60, y + 58);
      ctx.textAlign = "left";
    }
    if (i.note) {
      yy += 26;
      ctx.fillText(fitText(ctx, i.note, 600), col.item + 30, yy);
    }
    if (i.freeQty > 0) {
      yy += 26;
      ctx.fillText(`+ ${i.freeQty} free`, col.item + 30, yy);
    }
    y += ROW + extra;
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(M, y);
    ctx.lineTo(W - M, y);
    ctx.stroke();
  });

  // ---- Totals
  const totals: Array<[string, string, boolean?]> = [["Subtotal", formatCedi(d.subtotal)]];
  if (d.serviceCharge > 0) totals.push(["Service charge", formatCedi(d.serviceCharge)]);
  if (d.discount > 0) totals.push(["Discount", `-${formatCedi(d.discount)}`]);
  if (d.pointsUsed > 0) totals.push(["Points", `-${formatCedi(d.pointsUsed)}`]);
  totals.push(["Total", formatCedi(d.grandTotal), true]);
  if (d.tax) {
    totals.push([`incl. VAT ${GHANA_TAX_RATES.vat}%`, formatCedi(d.tax.vat)]);
    totals.push([`incl. NHIL ${GHANA_TAX_RATES.nhil}%`, formatCedi(d.tax.nhil)]);
    totals.push([`incl. GETFund ${GHANA_TAX_RATES.getfund}%`, formatCedi(d.tax.getfund)]);
  }
  if (d.returned > 0) totals.push(["Returned", `-${formatCedi(d.returned)}`]);
  if (!d.back || d.paid > 0) totals.push([d.back ? "Given back" : "Paid", formatCedi(d.paid)]);
  if (d.moneyBack > 0) totals.push(["Given back", `-${formatCedi(d.moneyBack)}`]);
  if (d.due > 0) totals.push([d.back ? "Off your due" : "Balance due", formatCedi(d.due), true]);
  if (d.change > 0) totals.push(["Change", formatCedi(d.change)]);
  if (d.pointsEarned > 0) totals.push([d.back ? "Points taken back" : "Points earned", String(d.pointsEarned)]);

  const needed = 40 + totals.length * 42 + 120;
  if (y + needed > H - M) {
    ctx = newPage();
    y = M;
  }
  y += 40;
  totals.forEach(([label, value, strong]) => {
    if (strong) {
      ctx.fillStyle = "#f1f5f9";
      ctx.fillRect(W - M - 460, y - 2, 460, 46);
    }
    ctx.fillStyle = strong ? INK : MUTED;
    ctx.font = `${strong ? 700 : 400} ${strong ? 26 : 22}px ${SANS}`;
    ctx.textAlign = "left";
    ctx.fillText(label, W - M - 440, y + 30);
    ctx.textAlign = "right";
    ctx.fillStyle = INK;
    ctx.font = `${strong ? 700 : 400} ${strong ? 26 : 22}px ${MONO}`;
    ctx.fillText(value, W - M - 20, y + 30);
    y += 42;
  });

  // ---- Footer on every page
  pages.forEach((page, idx) => {
    const c = page.getContext("2d")!;
    c.fillStyle = MUTED;
    c.font = `400 19px ${SANS}`;
    c.textAlign = "left";
    c.fillText(fitText(c, settings.receiptFooter || "Thank you for your business. Medaase!", 800), M, H - M + 30);
    c.textAlign = "right";
    c.fillText(`Page ${idx + 1} of ${pages.length}`, W - M, H - M + 30);
  });

  return pages;
}

/** Builds the receipt / invoice as a real PDF file. */
export async function buildReceiptPdf(sale: Sale, settings: ShopSettings, format: ReceiptFormat, sales: Sale[] = []): Promise<Blob> {
  // Make sure web fonts are ready so the canvas uses them
  try {
    const { fonts } = document as Document & { fonts?: FontFaceSet };
    await Promise.all([fonts?.load("16px Cedi", "₵"), fonts?.ready]);
  } catch {
    /* fonts API not available — system fonts are fine */
  }
  if (format === "thermal") {
    const canvas = drawRows(thermalRows(sale, settings, sales));
    const widthPt = mmToPt(80);
    return canvasPagesToPdf([{ canvas, widthPt, heightPt: widthPt * (canvas.height / canvas.width) }]);
  }
  const canvases = renderA4Canvases(sale, settings, sales);
  return canvasPagesToPdf(canvases.map(canvas => ({ canvas, widthPt: mmToPt(210), heightPt: mmToPt(297) })));
}
