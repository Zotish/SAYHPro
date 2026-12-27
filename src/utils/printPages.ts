/**
 * Pages drawn by the app itself (labels, kitchen tickets), sent to the printer
 * one by one at their real size. Everything else on the screen stays out of it.
 */

import { useEffect } from "react";

/** Printers round the paper down a little. A page of its full height would run over onto an empty one. */
const TRIM_MM = 1;

let clean: (() => void) | null = null;

/** Takes the last pages away, so that what is printed next does not find them in its way. */
const dropPages = () => {
  clean?.();
  clean = null;
};

/**
 * For the page or popup that prints: its pages go when it closes. Not before: a
 * phone draws them long after print() is over, and again for another paper.
 */
export const usePrintedPages = () => useEffect(() => dropPages, []);

export async function printPages(pages: HTMLCanvasElement[], widthMm: number, heightMm: number): Promise<void> {
  dropPages();
  const style = document.createElement("style");
  style.textContent = `
    .own-pages { display: none; }
    @media print {
      @page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }
      body > *:not(.own-pages) { display: none !important; }
      html, body { background: #fff !important; }
      .own-pages { display: block; }
      body .own-pages.own-pages, body .own-pages.own-pages * { visibility: visible !important; }
      .own-pages img { display: block; width: ${widthMm}mm; height: ${heightMm - TRIM_MM}mm; object-fit: cover; object-position: top; break-after: page; }
      .own-pages img:last-child { break-after: auto; }
    }`;
  const box = document.createElement("div");
  box.className = "own-pages";
  const images = pages.map(page => {
    const img = document.createElement("img");
    img.alt = "";
    img.src = page.toDataURL("image/png");
    box.append(img);
    return img;
  });
  document.head.append(style);
  document.body.append(box);
  clean = () => {
    style.remove();
    box.remove();
  };
  await Promise.all(images.map(img => img.decode().catch(() => {})));
  window.print();
}
