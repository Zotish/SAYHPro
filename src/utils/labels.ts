/** Labels for the shelf and for goods without a code of their own: name, price and a barcode the till can scan. */

import type { Product } from "../context/AppContext";
import { barsOf } from "./barcodes.ts";

export interface Label {
  name: string;
  price: string;
  /** What is in the stripes, and under them. */
  code: string;
}

/** Labels on one page, side by side and under each other. All in mm. */
export interface Paper {
  width: number;
  height: number;
  across: number;
  down: number;
  /** Dots for one mm. */
  dots: number;
  /** Blank mm above and below the words. */
  edge: number;
}

export const PAPERS = {
  /** The common sheet of 24 labels, each 70 × 37 mm. */
  a4: { width: 210, height: 297, across: 3, down: 8, dots: 8, edge: 4.5 },
  /** One after the other, 50 × 30 mm, for a label printer. */
  roll: { width: 50, height: 30, across: 1, down: 1, dots: 12, edge: 2 },
} satisfies Record<string, Paper>;
export type PaperId = keyof typeof PAPERS;

/** What a scan of the label has to give: the code on the pack, or the shop's own item number. */
export const labelCode = (p: Pick<Product, "barcode" | "sku">): string => {
  const own = (p.barcode || "").trim();
  return own && barsOf(own) ? own : barsOf(p.sku) ? p.sku.trim() : "";
};

/** Light on both sides of the stripes, so a scanner sees where they begin. */
const QUIET = 10;

/** How wide one stripe can be on a label: whole dots, so that all are equally sharp. 0 when the code is too long. */
export const stripeDots = (bars: string, room: number): number => {
  const dots = Math.floor(room / (bars.length + QUIET * 2));
  return bars && dots >= 2 ? Math.min(dots, 6) : 0;
};

const FONT = "'Inter', 'Cedi', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** The name on one line or two. */
function linesOf(ctx: CanvasRenderingContext2D, text: string, room: number): string[] {
  const lines: string[] = [""];
  for (const word of text.split(/\s+/)) {
    const next = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
    if (ctx.measureText(next).width <= room || !lines[lines.length - 1]) lines[lines.length - 1] = next;
    else lines.push(word);
  }
  const shown = lines.slice(0, 2).map(line => {
    let t = line;
    while (t.length > 1 && ctx.measureText(t).width > room) t = t.slice(0, -1);
    return t;
  });
  if (lines.length > 2) shown[1] = `${shown[1].slice(0, -1).trimEnd()}…`;
  return shown;
}

/** One label, drawn into its place. Sizes are in mm, times `dots`. */
function drawLabel(ctx: CanvasRenderingContext2D, label: Label, x: number, y: number, w: number, h: number, { dots, edge }: Paper) {
  const pad = Math.max(3, edge) * dots;
  const room = w - pad * 2;
  const middle = x + w / 2;
  ctx.fillStyle = "#000";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  ctx.font = `500 ${Math.round(3.1 * dots)}px ${FONT}`;
  const name = linesOf(ctx, label.name, room);
  const lineHeight = Math.round(3.7 * dots);
  const top = y + Math.round(edge * dots);
  name.forEach((line, i) => ctx.fillText(line, middle, top + i * lineHeight));

  ctx.font = `600 ${Math.round(4.8 * dots)}px ${FONT}`;
  const priceTop = top + name.length * lineHeight + Math.round(0.6 * dots);
  ctx.fillText(label.price, middle, priceTop);

  const bars = barsOf(label.code);
  const stripe = stripeDots(bars, w - 2 * dots);
  ctx.font = `400 ${Math.round(2.7 * dots)}px ${FONT}`;
  const codeTop = y + h - Math.round((edge + 2.6) * dots);
  if (label.code) ctx.fillText(label.code, middle, codeTop, room);
  if (stripe) {
    const barTop = priceTop + Math.round(6 * dots);
    const left = Math.round(middle - (bars.length * stripe) / 2);
    for (let i = 0; i < bars.length; i++) if (bars[i] === "1") ctx.fillRect(left + i * stripe, barTop, stripe, codeTop - barTop - Math.round(0.6 * dots));
  }
}

const sheet = (paper: Paper) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(paper.width * paper.dots);
  canvas.height = Math.round(paper.height * paper.dots);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
};

/** The labels on their pages, from the top left. */
export function drawLabels(labels: Label[], paper: Paper): HTMLCanvasElement[] {
  const each = paper.across * paper.down;
  const w = (paper.width * paper.dots) / paper.across;
  const h = (paper.height * paper.dots) / paper.down;
  const pages: HTMLCanvasElement[] = [];
  for (let at = 0; at < labels.length; at += each) {
    const { canvas, ctx } = sheet(paper);
    labels.slice(at, at + each).forEach((label, i) => drawLabel(ctx, label, Math.round((i % paper.across) * w), Math.round(Math.floor(i / paper.across) * h), w, h, paper));
    pages.push(canvas);
  }
  return pages;
}

/** Fonts first: a canvas draws with whatever is there. */
export async function fontsReady() {
  try {
    await Promise.all([document.fonts.load("16px Cedi", "₵"), document.fonts.load("600 16px Inter"), document.fonts.ready]);
  } catch {
    /* the phone's own fonts will do */
  }
}
