/**
 * Recognise which of the shop's own products is in a camera photo.
 *
 * Two on-device detectors, no server needed:
 *  1. Barcode — the browser's BarcodeDetector (Chrome on Android, Edge…). Exact.
 *  2. Label text — OCR (tesseract.js, loaded only when first used), then the
 *     words on the pack are matched against product names and brands.
 *
 * Matching only ever proposes products the shop already has; the user
 * confirms the match before any stock changes.
 */

export interface RecognisableProduct {
  id: number;
  name: string;
  nameBn?: string;
  brand?: string;
  sku: string;
  barcode?: string;
  category?: string;
}

export interface ProductMatch<P extends RecognisableProduct = RecognisableProduct> {
  product: P;
  /** 0–100 */
  confidence: number;
  /** Words from the label that matched this product. */
  matchedWords: string[];
  via: "barcode" | "label";
}

const normalizeCode = (v?: string) => (v || "").toLowerCase().replace(/[^a-z0-9]/g, "");

// Words that appear on many packs and say nothing about which product it is.
const STOP_WORDS = new Set([
  "the", "and", "with", "for", "new", "pack", "packs", "bulk", "regular", "original", "classic", "fresh",
  "net", "wt", "weight", "pcs", "piece", "pieces", "bag", "bags", "box", "tin", "jar", "bottle", "sachet",
  "refill", "carton", "family", "size", "value", "best", "quality", "premium", "pure", "natural", "made",
  "ghana", "product", "products", "ltd", "limited", "plc", "company",
]);

const isUnitToken = (w: string) => /^\d+([.,]\d+)?(g|kg|ml|l|ltr|cl|pcs|x)?$/.test(w);

export function tokenize(text: string): string[] {
  return (text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(w => w.length >= 3 && !STOP_WORDS.has(w) && !isUnitToken(w));
}

/** Levenshtein distance with an early exit once it passes `max`. */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** OCR misreads a letter or two — allow 1 edit for 5–7 letter words, 2 for longer. */
function wordMatches(keyword: string, labelWords: string[]): boolean {
  const tolerance = keyword.length >= 8 ? 2 : keyword.length >= 5 ? 1 : 0;
  return labelWords.some(w => w === keyword || (tolerance > 0 && editDistance(w, keyword, tolerance) <= tolerance));
}

/** Match a barcode / SKU scanned from a pack. */
export function matchBarcode<P extends RecognisableProduct>(code: string, products: P[]): ProductMatch<P> | null {
  const c = normalizeCode(code);
  if (!c) return null;
  const hit = products.find(p => normalizeCode(p.barcode) === c || normalizeCode(p.sku) === c);
  return hit ? { product: hit, confidence: 100, matchedWords: [code], via: "barcode" } : null;
}

/**
 * Rank the shop's products by how well their name / brand words appear in
 * the text read from a label. The first word of the name and the brand are
 * usually the most distinctive ("Frytol", "Indomie", "Milo"), so they count double.
 */
export function matchProductsFromText<P extends RecognisableProduct>(text: string, products: P[], limit = 3): ProductMatch<P>[] {
  const labelWords = tokenize(text);
  if (labelWords.length === 0) return [];

  const scored = products.map(p => {
    const nameWords = tokenize(p.name);
    const keywords = new Map<string, number>();
    nameWords.forEach((w, i) => keywords.set(w, Math.max(keywords.get(w) || 0, i === 0 ? 2 : 1)));
    tokenize(p.brand || "").forEach(w => keywords.set(w, Math.max(keywords.get(w) || 0, 2)));
    tokenize(p.nameBn || "").forEach(w => keywords.set(w, Math.max(keywords.get(w) || 0, 0.5)));

    let total = 0;
    let hit = 0;
    const matchedWords: string[] = [];
    keywords.forEach((weight, word) => {
      total += weight;
      if (wordMatches(word, labelWords)) {
        hit += weight;
        matchedWords.push(word);
      }
    });
    // A distinctive word (weight ≥ 2) must match; otherwise generic words like "oil" or "milk" would.
    const strongHit = matchedWords.some(w => (keywords.get(w) || 0) >= 2);
    const confidence = total > 0 && strongHit ? Math.round(Math.min(99, (hit / total) * 100 + 25)) : 0;
    return { product: p, confidence, matchedWords, via: "label" as const };
  });

  return scored
    .filter(m => m.confidence > 0)
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// Browser detectors
// ---------------------------------------------------------------------------

type BarcodeDetectorLike = { detect: (src: ImageBitmapSource) => Promise<Array<{ rawValue: string }>> };
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

export function barcodeDetectorAvailable(): boolean {
  return typeof window !== "undefined" && "BarcodeDetector" in window;
}

let barcodeDetector: BarcodeDetectorLike | null = null;
export async function detectBarcode(source: ImageBitmapSource): Promise<string | null> {
  if (!barcodeDetectorAvailable()) return null;
  if (!barcodeDetector) {
    const Ctor = (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector;
    barcodeDetector = new Ctor({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"] });
  }
  try {
    const codes = await barcodeDetector.detect(source);
    return codes[0]?.rawValue || null;
  } catch {
    return null;
  }
}

type OcrWorker = { recognize: (image: HTMLCanvasElement | Blob | string) => Promise<{ data: { text: string } }> };
let workerPromise: Promise<OcrWorker> | null = null;
let progressListener: ((pct: number) => void) | null = null;

function loadWorker(): Promise<OcrWorker> {
  if (!workerPromise) {
    workerPromise = import("tesseract.js").then(({ createWorker }) =>
      createWorker("eng", 1, {
        logger: (m: { status: string; progress: number }) => {
          if (m.status === "recognizing text") progressListener?.(Math.round(m.progress * 100));
        },
      }) as unknown as Promise<OcrWorker>
    );
    workerPromise.catch(() => {
      workerPromise = null;
    });
  }
  return workerPromise;
}

/** Start downloading the OCR engine in the background so the first capture is quick. */
export function warmUpLabelReader(): void {
  loadWorker().catch(() => {});
}

/** Read the printed text on a pack. The OCR engine downloads once on first use, then stays cached. */
export async function readLabelText(image: HTMLCanvasElement | Blob, onProgress?: (pct: number) => void): Promise<string> {
  progressListener = onProgress || null;
  const worker = await loadWorker();
  const { data } = await worker.recognize(image);
  progressListener = null;
  return data.text || "";
}
