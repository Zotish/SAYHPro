import { useEffect, useMemo, useRef, useState } from "react";
import {
  X, Search, ChevronRight, ChevronDown, ArrowLeft, Minus, Plus, Camera, ImageUp,
  RotateCcw, Sparkles, ScanBarcode, CameraOff, Loader2, Check,
} from "lucide-react";
import { useApp, Product, cleanProductName } from "../context/AppContext";
import ProductThumb from "./ProductThumb";
import {
  barcodeDetectorAvailable, detectBarcode, matchBarcode, matchProductsFromText, readLabelText, warmUpLabelReader, ProductMatch,
} from "../utils/productRecognition";
import { calculateRestockAdvisory, normalizeItemName, productSalesRate } from "../utils/erpCalculations";
import { shortName } from "../utils/avatar";

interface AddStockSheetProps {
  isOpen: boolean;
  onClose: () => void;
  lang: "en" | "bn";
  /** Open straight on the quantity step for this product (e.g. from a low-stock row). */
  initialProductId?: number | null;
}

type Reason = "purchase" | "return" | "correction";
type Step = "camera" | "list";
type PayMode = "full" | "part" | "credit";
type ScanState =
  | { status: "live" }
  | { status: "reading"; photo: string; pct: number }
  | { status: "matches"; photo: string; matches: ProductMatch<Product>[] }
  | { status: "none"; photo: string; message?: string };

/** `added` names the units that come in, under the stock bar: "+96 coming". */
const REASONS: Array<{ id: Reason; label: string; labelBn: string; note: string; after: string; added: string }> = [
  { id: "purchase", label: "Delivery", labelBn: "Nneɛma foforɔ", note: "Stock received", after: "After this delivery", added: "coming" },
  { id: "return", label: "Return", labelBn: "Wɔde asan aba", note: "Customer return", after: "After the return", added: "back" },
  { id: "correction", label: "Count fix", labelBn: "Akontaa nsiesie", note: "Stock count correction", after: "After the count fix", added: "found" },
];

const PAY_MODES: Array<{ id: PayMode; label: string; labelBn: string }> = [
  { id: "full", label: "Paid in full", labelBn: "Wɔatua nyinaa" },
  { id: "part", label: "Part paid", labelBn: "Wɔatua fa" },
  { id: "credit", label: "On credit", labelBn: "Bosea" },
];

/** "carton" → "cartons", "box" → "boxes", "battery" → "batteries" */
const plural = (word: string) =>
  /(s|x|z|ch|sh)$/i.test(word) ? `${word}es` : /[^aeiou]y$/i.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`;

/** Units that are written the same for one and for many. */
const SHORT_UNITS = new Set(["pcs", "pc", "kg", "g", "l", "ml", "ltr"]);

/**
 * What the stock is counted in, for a number: "160g Tin" → "tins", "5kg Bag" → "bags".
 * Null when the unit is only a size ("1kg", "5L"): the number then says "in stock".
 */
const unitWord = (unit: string | undefined, n: number) => {
  const words = (unit || "").trim().split(/\s+/).filter(w => /^[a-z]+$/i.test(w));
  const last = words[words.length - 1]?.toLowerCase();
  if (!last) return null;
  if (SHORT_UNITS.has(last)) return last;
  return n === 1 ? last : plural(last);
};

const STATUS_DOT: Record<string, string> = {
  "in-stock": "bg-em-600",
  "low-stock": "bg-em-300",
  "out-of-stock": "bg-ink",
};

const normalize = (v?: string) => (v || "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Draw an image (photo upload or video frame) onto a canvas no wider than 1280px. */
function toCanvas(source: HTMLVideoElement | HTMLImageElement): HTMLCanvasElement {
  const w = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const h = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
  const scale = Math.min(1, 1280 / Math.max(w, h, 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext("2d")?.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Add stock to an item you already sell. Opens on the camera: a barcode is
 * picked up live, or capture/upload a photo and the label text is read (AI
 * OCR) and matched to your items. Search by name is always one tap away.
 *
 * Then the stock level comes first: one bar for what is on the shelf, what
 * comes in and the minimum, with carton picks for how many. A delivery is
 * saved as a purchase, so the cost, the supplier and how it was paid go into
 * the books; they start as the item's last purchase and change in one tap.
 * A customer return or a count fix only moves the stock.
 */
export default function AddStockSheet({ isOpen, onClose, lang, initialProductId = null }: AddStockSheetProps) {
  const { products, sales, purchases, suppliers, accounts, adjustStock, addPurchase, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [step, setStep] = useState<Step>("camera");
  const [scan, setScan] = useState<ScanState>({ status: "live" });
  const [cameraState, setCameraState] = useState<"starting" | "on" | "off">("starting");
  const [productId, setProductId] = useState<number | null>(null);
  const [foundVia, setFoundVia] = useState<"barcode" | "label" | null>(null);
  const [query, setQuery] = useState("");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState<Reason>("purchase");
  /** The exact-amount box under the carton picks is open */
  const [exact, setExact] = useState(false);
  // What a delivery cost and how it was paid
  const [cost, setCost] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [payMode, setPayMode] = useState<PayMode>("full");
  const [partAmount, setPartAmount] = useState("");
  const [accountId, setAccountId] = useState("cash");
  /** The payment details are open in place of the stock level */
  const [editingMoney, setEditingMoney] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const qtyRef = useRef<HTMLInputElement>(null);
  const liveBarcode = useMemo(() => barcodeDetectorAvailable(), []);

  const goods = useMemo(() => products.filter(p => p.type !== "service"), [products]);
  const product = goods.find(p => p.id === productId) || null;

  const defaultQty = (p: Product) => (p.packSize && p.packSize > 1 ? p.packSize : Math.max(10, p.min || 10));
  /** What the restock advice would order now (whole cartons), else one carton or ten. */
  const suggestedQty = (p: Product) => {
    const advice = calculateRestockAdvisory({ products: [p], sales })[0];
    return advice && (advice.tier === "urgent" || advice.tier === "soon") && advice.suggestedQty > 0 ? advice.suggestedQty : defaultQty(p);
  };
  /**
   * Who this item came from last time, so a delivery starts with the same supplier.
   * Names are compared the way the app shows them ("Ideal Evaporated Milk 160g" is
   * "Ideal Milk 160g"), whatever the case or punctuation.
   */
  const sameItem = (a: string, b: string) => normalizeItemName(cleanProductName(a)) === normalizeItemName(cleanProductName(b));
  const lastSupplierFor = (p: Product) => {
    let last: { supplier: string; at: number } | null = null;
    for (const order of purchases) {
      if (!order.items.some(i => sameItem(i.product, p.name))) continue;
      const at = Date.parse(order.createdAt || order.date) || 0;
      if (!last || at > last.at) last = { supplier: order.supplier, at };
    }
    return last?.supplier || "";
  };
  /** A new item on the sheet starts from its last delivery: amount, cost, supplier, paid from the cash drawer. */
  const startWith = (p: Product) => {
    setQty(String(suggestedQty(p)));
    setExact(false);
    // Money reads as money: 9.5 starts as "9.50"
    setCost(p.buyPrice > 0 ? (Number.isInteger(p.buyPrice) ? String(p.buyPrice) : p.buyPrice.toFixed(2)) : "");
    setSupplierName(lastSupplierFor(p));
    setPayMode("full");
    setPartAmount("");
    setAccountId((accounts.find(a => a.id === "cash") || accounts[0])?.id || "cash");
    setEditingMoney(false);
  };
  const choose = (p: Product, via: "barcode" | "label" | null) => {
    setProductId(p.id);
    setFoundVia(via);
    startWith(p);
  };

  // Reset every time the sheet opens
  useEffect(() => {
    if (!isOpen) return;
    setStep("camera");
    setScan({ status: "live" });
    setQuery("");
    setReason("purchase");
    setFoundVia(null);
    setProductId(initialProductId);
    if (initialProductId == null) warmUpLabelReader();
    const p = goods.find(x => x.id === initialProductId);
    if (p) startWith(p);
    else {
      setQty("");
      setExact(false);
      setEditingMoney(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialProductId]);

  // Camera runs only while its live view is on screen
  const cameraWanted = isOpen && !product && step === "camera" && scan.status === "live";
  useEffect(() => {
    if (!cameraWanted) return;
    let cancelled = false;
    let timer: number | undefined;
    setCameraState("starting");

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera api");
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        setCameraState("on");

        // Live barcode detection — instant and exact where the browser supports it
        if (liveBarcode) {
          const tick = async () => {
            if (cancelled) return;
            const v = videoRef.current;
            if (v && v.readyState >= 2) {
              const code = await detectBarcode(v);
              const hit = code ? matchBarcode(code, goods) : null;
              if (hit && !cancelled) {
                choose(hit.product, "barcode");
                return;
              }
            }
            timer = window.setTimeout(tick, 400);
          };
          tick();
        }
      } catch {
        if (!cancelled) setCameraState("off");
      }
    })();

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      streamRef.current?.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraWanted]);

  /** Barcode first (exact), then read the label text and match it to the shop's items. */
  const analyse = async (canvas: HTMLCanvasElement) => {
    const photo = canvas.toDataURL("image/jpeg", 0.85);
    setScan({ status: "reading", photo, pct: 0 });

    const code = await detectBarcode(canvas);
    const byCode = code ? matchBarcode(code, goods) : null;
    if (byCode) {
      choose(byCode.product, "barcode");
      return;
    }

    try {
      const text = await readLabelText(canvas, pct => setScan(s => (s.status === "reading" ? { ...s, pct } : s)));
      const matches = matchProductsFromText(text, goods);
      setScan(matches.length ? { status: "matches", photo, matches } : { status: "none", photo });
    } catch {
      setScan({
        status: "none",
        photo,
        message: isBn ? "Yɛantumi ankenkan krataa no. Hwɛ wo intanɛt na san bɔ mmɔden." : "Couldn't load the label reader. Check your internet and try again.",
      });
    }
  };

  const capture = () => {
    const v = videoRef.current;
    if (!v || cameraState !== "on" || !v.videoWidth) return;
    analyse(toCanvas(v));
  };

  const onUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      analyse(toCanvas(img));
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  // Item list: what needs stock first, then A→Z
  const rank: Record<string, number> = { "out-of-stock": 0, "low-stock": 1, "in-stock": 2 };
  const q = normalize(query);
  const list = goods
    .filter(p => !q || normalize(p.name).includes(q) || normalize(p.sku).includes(q) || normalize(p.barcode).includes(q))
    .sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3) || a.name.localeCompare(b.name));

  const amount = Math.max(0, Math.floor(Number(qty) || 0));
  const after = product ? product.stock + amount : 0;
  const fmt = (n: number) => tNum(Math.round(n * 10) / 10);
  const r = REASONS.find(x => x.id === reason)!;
  const isDelivery = reason === "purchase";

  // How long the shelf lasts at the item's selling rate (the same rule as the restock advice)
  const ratePerDay = useMemo(() => (product ? productSalesRate(product, sales).ratePerDay : 0), [product, sales]);
  const lastsDays = ratePerDay > 0 ? Math.round(after / ratePerDay) : null;
  const suggestion = useMemo(() => (product ? suggestedQty(product) : 0), [product, sales]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- The delivery's money ----
  const costEach = Math.max(0, Number(cost) || 0);
  const total = Math.round(amount * costEach * 100) / 100;
  const paidNow = payMode === "full" ? total : payMode === "credit" ? 0 : Math.min(total, Math.max(0, Number(partAmount) || 0));
  const owed = Math.round((total - paidNow) * 100) / 100;
  const supplier = supplierName.trim();
  const account = accounts.find(a => a.id === accountId);
  /** Everything a purchase needs is filled in */
  const moneyReady = costEach > 0 && !!supplier && (payMode !== "part" || paidNow > 0);

  const confirm = () => {
    if (!product || amount <= 0) return;
    if (!isDelivery) {
      adjustStock(product.id, amount, foundVia ? `${r.note} (scanned)` : r.note);
      onClose();
      return;
    }
    // A delivery missing its cost or supplier opens the payment details instead of saving half of it
    if (!moneyReady) {
      setEditingMoney(true);
      return;
    }
    addPurchase({
      supplier,
      date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      items: [{ product: product.name, qty: amount, cost: costEach }],
      paid: paidNow,
      paymentMethod: accountId,
    });
    onClose();
  };

  const back = () => {
    if (editingMoney) {
      setEditingMoney(false);
    } else if (product) {
      setProductId(null);
      setFoundVia(null);
      if (step === "camera") setScan({ status: "live" });
    } else if (step === "list") {
      setStep("camera");
      setScan({ status: "live" });
    }
  };

  if (!isOpen) return null;

  // Quick amounts: whole cartons (one, two or the suggested number, five), else single units
  const pack = product?.packSize && product.packSize > 1 ? product.packSize : 0;
  const packWord = (n: number) => {
    if (isBn) return product?.packLabel || "bɔkiso";
    const word = (product?.packLabel || "pack").toLowerCase();
    return n === 1 ? word : plural(word);
  };
  const packCounts = (() => {
    const suggested = pack && suggestion % pack === 0 ? suggestion / pack : 0;
    return [...new Set([1, suggested > 1 && suggested !== 5 ? suggested : 2, 5])].sort((a, b) => a - b);
  })();
  const quick = product ? (pack ? packCounts.map(n => ({ value: n * pack, label: `${tNum(n)} ${packWord(n)}` })) : [5, 10, 20, 50].map(n => ({ value: n, label: tNum(n) }))) : [];
  const onQuick = !exact && quick.some(c => c.value === amount);
  /** "2 cartons" when the amount is whole cartons, else the number */
  const amountText = pack && amount > 0 && amount % pack === 0 ? `${tNum(amount / pack)} ${packWord(amount / pack)}` : tNum(amount);

  const showBack = editingMoney || (product && !initialProductId) || (!product && step === "list");

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/50 backdrop-blur-xs" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isBn ? "San fa ka ho" : "Restock"}
        onClick={e => e.stopPropagation()}
        className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[94vh] sm:max-h-[88vh] pb-[env(safe-area-inset-bottom)]"
      >
        {/* Grabber (phone) */}
        <div className="sm:hidden flex justify-center pt-2.5">
          <span className="w-10 h-1 rounded-full bg-nv-200" />
        </div>

        {/* Header */}
        <div className="flex items-center gap-2 px-4 sm:px-5 pt-3 sm:pt-4 pb-3 border-b border-nv-100">
          {showBack && (
            <button
              onClick={back}
              aria-label={isBn ? "San kɔ" : "Back"}
              className="w-9 h-9 -ml-1.5 rounded-full flex items-center justify-center text-ink hover:bg-nv-100 cursor-pointer flex-shrink-0"
            >
              <ArrowLeft size={18} />
            </button>
          )}
          <div className="flex-1 min-w-0">
            <h2 className="font-display font-bold text-base text-ink">
              {editingMoney ? (isBn ? "Akatua" : "Payment") : isBn ? "San fa ka ho" : "Restock"}
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label={isBn ? "To mu" : "Close"}
            className="w-9 h-9 rounded-full bg-nv-100 hover:bg-nv-200 flex items-center justify-center text-ink cursor-pointer flex-shrink-0"
          >
            <X size={17} />
          </button>
        </div>

        <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onUpload} className="hidden" />

        {!product && step === "camera" ? (
          /* ---------- Camera + AI detection ---------- */
          <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
            {/* Viewfinder / photo */}
            <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-ink">
              {scan.status === "live" ? (
                <>
                  <video ref={videoRef} playsInline muted className={`w-full h-full object-cover ${cameraState === "on" ? "" : "invisible"}`} />
                  {cameraState === "on" && (
                    <>
                      <div className="absolute inset-x-[12%] inset-y-[18%] pointer-events-none">
                        <span className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-white rounded-tl-xl" />
                        <span className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-white rounded-tr-xl" />
                        <span className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-white rounded-bl-xl" />
                        <span className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-white rounded-br-xl" />
                      </div>
                      {liveBarcode && (
                        <span className="absolute top-3 left-3 flex items-center gap-1.5 text-[11px] font-semibold text-white bg-black/45 backdrop-blur-sm px-2.5 py-1 rounded-full">
                          <span className="w-1.5 h-1.5 rounded-full bg-em-400" />
                          {isBn ? "Barcode rehwehwɛ" : "Looking for barcode"}
                        </span>
                      )}
                      <span className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-medium text-white bg-black/45 backdrop-blur-sm px-3 py-1 rounded-full">
                        {isBn ? "Kyerɛ barcode anaa din a ɛwɔ so" : "Point at the barcode or the brand name"}
                      </span>
                    </>
                  )}
                  {cameraState === "starting" && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/70">
                      <Loader2 size={22} className="animate-spin" />
                      <span className="text-xs">{isBn ? "Kamera rebue…" : "Starting camera…"}</span>
                    </div>
                  )}
                  {cameraState === "off" && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-8 gap-2">
                      <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center text-white/80">
                        <CameraOff size={22} />
                      </div>
                      <div className="text-sm font-semibold text-white">{isBn ? "Kamera nni hɔ" : "Camera not available"}</div>
                      <p className="text-xs text-white/60 leading-relaxed">
                        {isBn ? "Ma kamera ho kwan, anaa fa mfoni bi to so." : "Allow camera access, or upload a photo of the item instead."}
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <img src={scan.photo} alt="" className="w-full h-full object-cover" />
                  {scan.status === "reading" && (
                    <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center gap-3 text-white">
                      <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center">
                        <Sparkles size={22} className="animate-pulse" />
                      </div>
                      <div className="text-sm font-semibold">{isBn ? "AI rekenkan krataa no…" : "AI is reading the label…"}</div>
                      <div className="w-40 h-1.5 rounded-full bg-white/20 overflow-hidden">
                        <div className="h-full bg-white rounded-full transition-all" style={{ width: `${Math.max(6, scan.pct)}%` }} />
                      </div>
                      <span className="text-[11px] text-white/60">
                        {scan.pct === 0 ? (isBn ? "Ɛresiesie (mfiase nko ara)…" : "Preparing (first time only)…") : `${scan.pct}%`}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>

            {scan.status === "live" && (
              /* Camera controls */
              <div className="grid grid-cols-3 items-center">
                <button
                  onClick={() => fileRef.current?.click()}
                  className="justify-self-start flex flex-col items-center gap-1 text-ink cursor-pointer"
                >
                  <span className="w-12 h-12 rounded-full bg-nv-100 hover:bg-nv-200 flex items-center justify-center">
                    <ImageUp size={20} />
                  </span>
                  <span className="text-[11px] font-medium text-ink/70">{isBn ? "Mfoni" : "Upload"}</span>
                </button>
                <button
                  onClick={capture}
                  disabled={cameraState !== "on"}
                  aria-label={isBn ? "Twa mfoni" : "Capture"}
                  className="justify-self-center w-[72px] h-[72px] rounded-full border-4 border-em-200 bg-em-700 hover:bg-em-800 active:scale-95 disabled:bg-nv-300 disabled:border-nv-200 text-white flex items-center justify-center shadow-lg shadow-em-700/25 transition-transform cursor-pointer disabled:cursor-not-allowed"
                >
                  <Camera size={26} />
                </button>
                <button onClick={() => setStep("list")} className="justify-self-end flex flex-col items-center gap-1 text-ink cursor-pointer">
                  <span className="w-12 h-12 rounded-full bg-nv-100 hover:bg-nv-200 flex items-center justify-center">
                    <Search size={20} />
                  </span>
                  <span className="text-[11px] font-medium text-ink/70">{isBn ? "Hwehwɛ" : "Search"}</span>
                </button>
              </div>
            )}

            {scan.status === "matches" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-ink">{isBn ? "Eyi ne adeɛ no?" : "Is this the item?"}</span>
                  <span className="flex items-center gap-1 text-[11px] font-semibold text-em-800">
                    <Sparkles size={12} /> {isBn ? "AI hunuiɛ" : "AI match"}
                  </span>
                </div>
                {scan.matches.map((m, i) => (
                  <button
                    key={m.product.id}
                    onClick={() => choose(m.product, "label")}
                    className={`w-full flex items-center gap-3 p-3 rounded-2xl border text-left cursor-pointer transition-fast ${
                      i === 0 ? "border-em-500 bg-em-50/60 ring-2 ring-em-500/10" : "border-nv-200 hover:bg-nv-50"
                    }`}
                  >
                    <ProductThumb
                      src={m.product.image}
                      alt={m.product.name}
                      className="w-12 h-12 rounded-xl object-contain bg-white p-1 border border-nv-200/70 flex-shrink-0"
                      sizeClass="text-2xl"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{isBn ? m.product.nameBn : m.product.name}</div>
                      <div className="text-xs text-ink/55 truncate">
                        {isBn ? "Akenkan" : "Read"}: {m.matchedWords.map(w => w.toUpperCase()).join(", ")}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 flex-shrink-0">
                      <span className={`num text-xs font-bold ${i === 0 ? "text-em-800" : "text-ink/60"}`}>{m.confidence}%</span>
                      {i === 0 ? <Check size={16} className="text-em-700" /> : <ChevronRight size={16} className="text-ink/40" />}
                    </div>
                  </button>
                ))}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    onClick={() => setScan({ status: "live" })}
                    className="h-11 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw size={15} /> {isBn ? "San twa" : "Retake"}
                  </button>
                  <button
                    onClick={() => setStep("list")}
                    className="h-11 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Search size={15} /> {isBn ? "Ɛnyɛ yei" : "Not listed"}
                  </button>
                </div>
              </div>
            )}

            {scan.status === "none" && (
              <div className="space-y-3">
                <div className="text-center px-2">
                  <div className="text-sm font-bold text-ink">{isBn ? "Yɛanhunu adeɛ no" : "Couldn't recognise this item"}</div>
                  <p className="text-xs text-ink/60 mt-1 leading-relaxed">
                    {scan.message ||
                      (isBn
                        ? "Ma ne din no nna hɔ pefee wɔ hann mu, anaa hwehwɛ ne din."
                        : "Keep the brand name clear and well lit, or find it by name. Items you haven't added yet need “New Product” first.")}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setScan({ status: "live" })}
                    className="h-11 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw size={15} /> {isBn ? "San twa" : "Retake"}
                  </button>
                  <button
                    onClick={() => setStep("list")}
                    className="h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Search size={15} /> {isBn ? "Hwehwɛ din" : "Search by name"}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : !product ? (
          /* ---------- Search / pick from the list ---------- */
          <>
            <div className="px-4 sm:px-5 pt-3 pb-2">
              <div className="relative">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/45" />
                <input
                  autoFocus
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder={isBn ? "Hwehwɛ din, SKU anaa barcode" : "Search name, SKU or barcode"}
                  className="w-full h-11 pl-10 pr-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-2 sm:px-3 pb-3">
              {list.length === 0 ? (
                <div className="py-12 text-center text-sm text-ink/55">{isBn ? "Biribiara nni hɔ." : "No items match your search."}</div>
              ) : (
                list.map(p => (
                  <button
                    key={p.id}
                    onClick={() => choose(p, null)}
                    className="w-full flex items-center gap-3 px-2.5 py-2.5 rounded-xl hover:bg-nv-50 active:bg-nv-100 text-left cursor-pointer"
                  >
                    <ProductThumb
                      src={p.image}
                      alt={p.name}
                      className="w-11 h-11 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                      sizeClass="text-2xl"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{isBn ? p.nameBn : p.name}</div>
                      <div className="flex items-center gap-1.5 text-xs text-ink/55 mt-0.5">
                        <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT[p.status] || "bg-nv-300"}`} />
                        <span className="num">
                          {fmt(p.stock)} {isBn ? "aka" : "left"}
                        </span>
                        <span>·</span>
                        <span className="truncate">{p.category}</span>
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-ink/40 flex-shrink-0" />
                  </button>
                ))
              )}
            </div>
          </>
        ) : editingMoney ? (
          /* ---------- What the delivery cost, who from, and how it was paid ---------- */
          <>
            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
              <div className="flex items-center gap-3">
                <ProductThumb
                  src={product.image}
                  alt={product.name}
                  className="w-10 h-10 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                  sizeClass="text-xl"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-[15px] font-medium text-ink truncate">{isBn ? product.nameBn : product.name}</div>
                  <div className="num text-[13px] text-ink/55 truncate">
                    {amountText}
                    {pack && amount % pack === 0 ? ` · ${tNum(amount)}` : ""}
                  </div>
                </div>
              </div>

              {/* Cost each, and what the delivery comes to */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="restock-cost" className="text-[15px] text-ink">
                    {isBn ? "Boɔ baako" : "Cost each"}
                  </label>
                  <div className="relative w-32 flex-shrink-0">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink/45">₵</span>
                    <input
                      id="restock-cost"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={cost}
                      onChange={e => setCost(e.target.value)}
                      placeholder="0"
                      className={`num w-full h-11 pl-7 pr-3 bg-nv-50 border rounded-xl text-right font-medium text-ink focus:bg-white focus:border-em-600 focus:outline-hidden ${
                        costEach > 0 ? "border-nv-200" : "border-em-600"
                      }`}
                    />
                  </div>
                </div>
                {costEach > 0 && product.buyPrice > 0 && Math.abs(costEach - product.buyPrice) >= 0.01 && (
                  <div className="text-right text-[13px] text-ink/55">
                    {isBn ? "Kane" : "Was"} <span className="num">{formatTaka(product.buyPrice)}</span> {isBn ? "baako" : "each"}
                  </div>
                )}
                <div className="flex items-baseline justify-between gap-3 border-t-2 border-ink pt-2.5">
                  <span className="text-sm text-ink">{isBn ? "Ne nyinaa" : "Total"}</span>
                  <span className="num text-xl font-medium text-ink">{formatTaka(total)}</span>
                </div>
              </div>

              {/* Who it came from: last time's supplier, or any name (a new one is added to Suppliers) */}
              <div>
                <label htmlFor="restock-supplier" className="block text-[13px] text-ink/55 mb-1.5">
                  {isBn ? "Agorɔfoɔ" : "Supplier"}
                </label>
                <input
                  id="restock-supplier"
                  list="restock-suppliers"
                  value={supplierName}
                  onChange={e => setSupplierName(e.target.value)}
                  placeholder={isBn ? "Agorɔfoɔ din" : "Who you bought from"}
                  className={`w-full h-11 px-3 bg-nv-50 border rounded-xl text-[15px] text-ink focus:bg-white focus:border-em-600 focus:outline-hidden ${
                    supplier ? "border-nv-200" : "border-em-600"
                  }`}
                />
                <datalist id="restock-suppliers">
                  {suppliers.map(s => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>

              {/* How it was paid, the same three ways as a new purchase */}
              <div className="space-y-3">
                <div className="border-t border-nv-100" role="radiogroup" aria-label={isBn ? "Akatua" : "Payment"}>
                  {PAY_MODES.map(o => {
                    const on = payMode === o.id;
                    return (
                      <div
                        key={o.id}
                        role="radio"
                        aria-checked={on}
                        tabIndex={0}
                        onClick={() => setPayMode(o.id)}
                        onKeyDown={e => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setPayMode(o.id);
                          }
                        }}
                        className="flex items-center gap-2.5 py-2.5 border-b border-nv-100 text-sm cursor-pointer"
                      >
                        <span
                          className={`w-[18px] h-[18px] rounded-full flex-shrink-0 ${on ? "border-[5px] border-em-700" : "border-[1.5px] border-nv-300"}`}
                          aria-hidden
                        />
                        <span className="flex-1 min-w-0 truncate text-ink">{isBn ? o.labelBn : o.label}</span>
                        {o.id === "part" && on ? (
                          <div className="relative flex-shrink-0" onClick={e => e.stopPropagation()}>
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] text-ink/45">₵</span>
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="any"
                              value={partAmount}
                              onChange={e => setPartAmount(e.target.value)}
                              placeholder="0"
                              aria-label={isBn ? "Sika a wotua seesei" : "Amount paid now"}
                              className="num h-9 w-[108px] rounded-[10px] border border-em-600 bg-white pl-6 pr-2.5 text-right font-medium text-ink focus:outline-hidden"
                            />
                          </div>
                        ) : (
                          <span className={`num flex-shrink-0 text-[13px] ${on ? "text-ink font-medium" : "text-ink/55"}`}>
                            {o.id === "full"
                              ? formatTaka(total)
                              : o.id === "credit"
                                ? `${formatTaka(total)} ${isBn ? "aka" : "owed"}`
                                : partAmount
                                  ? formatTaka(Math.max(0, Number(partAmount) || 0))
                                  : ""}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {payMode !== "credit" && (
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-ink/55">{isBn ? "Tua fi" : "From"}</span>
                    <div className="relative flex min-w-0 items-center">
                      <select
                        value={accountId}
                        onChange={e => setAccountId(e.target.value)}
                        aria-label={isBn ? "Tua fi" : "Paid from"}
                        className="max-w-full truncate appearance-none bg-transparent pr-5 text-right font-medium text-ink focus:outline-hidden cursor-pointer"
                      >
                        {accounts.map(a => (
                          <option key={a.id} value={a.id}>
                            {a.name} · {formatTaka(a.balance)}
                          </option>
                        ))}
                      </select>
                      <ChevronDown size={14} className="pointer-events-none absolute right-0 text-ink/40" />
                    </div>
                  </div>
                )}

                {total > 0 && payMode !== "full" && (
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate text-ink/55">
                      {isBn ? "Wobɛka" : "You'll owe"} {supplier ? shortName(supplier) : isBn ? "agorɔfoɔ no" : "the supplier"}
                    </span>
                    <span className="num flex-shrink-0 font-medium text-ink">{formatTaka(owed)}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-nv-100 bg-white rounded-b-2xl space-y-2">
              {!moneyReady && (
                <p className="text-center text-[13px] text-ink/55">
                  {costEach <= 0
                    ? isBn
                      ? "Ka ne boɔ"
                      : "Add what each one cost"
                    : !supplier
                      ? isBn
                        ? "Paw agorɔfoɔ"
                        : "Add who you bought from"
                      : isBn
                        ? "Ka sika a wotua seesei"
                        : "Add what you paid now"}
                </p>
              )}
              <button
                onClick={confirm}
                disabled={amount <= 0}
                className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-[15px] font-medium cursor-pointer disabled:cursor-not-allowed"
              >
                {isBn ? `Fa ${amountText} ka ho` : `Add ${amountText}`} · <span className="num">{formatTaka(total)}</span>
              </button>
            </div>
          </>
        ) : (
          /* ---------- The stock level first, then how many came and the money ---------- */
          <>
            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
              <div className="flex items-center gap-3">
                <ProductThumb
                  src={product.image}
                  alt={product.name}
                  className="w-11 h-11 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                  sizeClass="text-2xl"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-[15px] font-medium text-ink truncate">{isBn ? product.nameBn : product.name}</div>
                  <div className="text-[13px] text-ink/55 truncate">
                    {foundVia ? (
                      <span className="inline-flex items-center gap-1 text-em-800 font-medium">
                        {foundVia === "barcode" ? <ScanBarcode size={12} /> : <Sparkles size={12} />}
                        {foundVia === "barcode" ? (isBn ? "Barcode so" : "Found by barcode") : isBn ? "AI hunuiɛ" : "Found by AI"}
                        <span className="text-ink/40 font-normal">·</span>
                      </span>
                    ) : null}{" "}
                    {product.category}
                    {pack ? (isBn ? ` · ${tNum(pack)} wɔ ${packWord(1)} mu` : ` · ${tNum(pack)} in a ${packWord(1)}`) : ""}
                  </div>
                </div>
                {!initialProductId && (
                  <button onClick={back} className="text-[13px] font-medium text-em-700 hover:text-em-800 px-2 py-1 cursor-pointer flex-shrink-0">
                    {isBn ? "Sesa" : "Change"}
                  </button>
                )}
              </div>

              {/* One bar: on the shelf now, what comes in, and the minimum */}
              {(() => {
                const scale = Math.max(after, product.min || 0, 1);
                return (
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-3 text-[13px] text-ink/55">
                      <span className="truncate">{isBn ? "Akyire yi" : r.after}</span>
                      {amount > 0 && after < product.min ? (
                        <span className="flex-shrink-0">{isBn ? "ɛda so ara sua" : "still below min"}</span>
                      ) : lastsDays !== null ? (
                        <span className="flex-shrink-0">
                          {isBn ? `~${tNum(lastsDays)} nna` : `lasts ${tNum(lastsDays)} ${lastsDays === 1 ? "day" : "days"}`}
                        </span>
                      ) : null}
                    </div>
                    <div className="num text-[22px] leading-7 font-medium text-ink">
                      {fmt(after)}
                      {isBn ? "" : ` ${unitWord(product.unit, after) ?? "in stock"}`}
                    </div>
                    <div
                      className="relative flex h-3 gap-0.5"
                      role="img"
                      aria-label={
                        isBn
                          ? `Seesei ${fmt(product.stock)}, +${fmt(amount)}, min ${fmt(product.min)}`
                          : `${fmt(product.stock)} now, ${fmt(amount)} ${r.added}, minimum ${fmt(product.min)}`
                      }
                    >
                      {product.stock > 0 && <span className="h-full rounded-[3px] bg-em-700" style={{ flex: `${product.stock} 1 0%` }} />}
                      {amount > 0 && <span className="h-full rounded-[3px] bg-em-300" style={{ flex: `${amount} 1 0%` }} />}
                      {scale > after && <span className="h-full rounded-[3px] bg-nv-100" style={{ flex: `${scale - after} 1 0%` }} />}
                      {product.min > 0 && (
                        <span
                          className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-ink"
                          style={{ left: `calc(${(product.min / scale) * 100}% - 1px)` }}
                        />
                      )}
                    </div>
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs text-ink/55">
                      <span className="truncate">{isBn ? `Seesei ${fmt(product.stock)}` : `${fmt(product.stock)} now`}</span>
                      {product.min > 0 ? (
                        <span className="flex items-center gap-1.5 whitespace-nowrap">
                          <span className="w-0.5 h-3 rounded-full bg-ink" aria-hidden />
                          min {fmt(product.min)}
                        </span>
                      ) : (
                        <span />
                      )}
                      <span className="truncate text-right">
                        +{fmt(amount)}
                        {isBn ? "" : ` ${r.added}`}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* How many came: whole cartons in one tap, any other number below */}
              <div className="space-y-2.5">
                {/* Each pick is as wide as its words, never cut short; a narrow phone wraps them */}
                <div className="flex flex-wrap gap-2">
                  {quick.map(c => {
                    const on = !exact && amount === c.value;
                    return (
                      <button
                        key={c.value}
                        onClick={() => {
                          setQty(String(c.value));
                          setExact(false);
                        }}
                        aria-pressed={on}
                        className={`flex-1 min-w-fit h-9 rounded-full border text-[13px] whitespace-nowrap px-3 cursor-pointer ${
                          on ? "border-ink text-ink font-medium" : "border-nv-200 text-ink/80 hover:bg-nv-50"
                        }`}
                      >
                        {c.label}
                      </button>
                    );
                  })}
                  <button
                    onClick={() => {
                      setExact(true);
                      window.setTimeout(() => qtyRef.current?.select(), 0);
                    }}
                    aria-pressed={!onQuick}
                    className={`flex-1 min-w-fit h-9 rounded-full border text-[13px] whitespace-nowrap px-3 cursor-pointer ${
                      !onQuick ? "border-ink text-ink font-medium" : "border-nv-200 text-ink/80 hover:bg-nv-50"
                    }`}
                  >
                    {isBn ? "Foforɔ" : "Other"}
                  </button>
                </div>
                {!onQuick && (
                  <div className="flex items-center h-12 border border-nv-200 rounded-xl overflow-hidden focus-within:border-em-600">
                    <button
                      onClick={() => setQty(String(Math.max(0, amount - 1)))}
                      aria-label={isBn ? "Te so" : "Less"}
                      className="w-12 h-full flex items-center justify-center text-ink active:bg-nv-100 cursor-pointer flex-shrink-0"
                    >
                      <Minus size={18} />
                    </button>
                    <input
                      ref={qtyRef}
                      id="add-stock-qty"
                      type="number"
                      inputMode="numeric"
                      min="1"
                      value={qty}
                      onChange={e => setQty(e.target.value)}
                      placeholder="0"
                      aria-label={isBn ? "Dodoɔ a aba" : "How many came"}
                      className="num flex-1 min-w-0 h-full bg-transparent text-center text-xl font-medium text-ink outline-none"
                    />
                    <button
                      onClick={() => setQty(String(amount + 1))}
                      aria-label={isBn ? "Fa ka ho" : "More"}
                      className="w-12 h-full flex items-center justify-center text-ink active:bg-nv-100 cursor-pointer flex-shrink-0"
                    >
                      <Plus size={18} />
                    </button>
                  </div>
                )}
              </div>

              {/* A delivery's money in one line, filled in from last time; tap to change it */}
              {isDelivery && (
                <button
                  onClick={() => setEditingMoney(true)}
                  className="w-full flex items-center gap-3 py-3 border-y border-nv-100 text-left cursor-pointer"
                >
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] text-ink truncate">
                      {costEach <= 0
                        ? isBn
                          ? "Ka ne boɔ"
                          : "What did each one cost?"
                        : supplier
                          ? isBn
                            ? `${formatTaka(total)} ma ${shortName(supplier)}`
                            : `${formatTaka(total)} to ${shortName(supplier)}`
                          : formatTaka(total)}
                    </span>
                    <span className={`block text-[13px] truncate mt-0.5 ${moneyReady ? "text-ink/55" : "text-em-700"}`}>
                      {[
                        costEach > 0 ? `${formatTaka(costEach)} ${isBn ? "baako" : "each"}` : null,
                        !supplier
                          ? isBn
                            ? "Paw agorɔfoɔ"
                            : "choose a supplier"
                          : payMode === "credit"
                            ? isBn
                              ? "Bosea"
                              : "on credit"
                            : payMode === "part"
                              ? isBn
                                ? `${formatTaka(paidNow)} wɔatua, ${formatTaka(owed)} aka`
                                : `${formatTaka(paidNow)} paid, ${formatTaka(owed)} owed`
                              : isBn
                                ? `Tua fi ${account?.name || ""}`
                                : `paid from ${account?.name || "cash"}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <ChevronRight size={16} className="text-ink/40 flex-shrink-0" />
                </button>
              )}

              {/* Why the stock goes up: only a delivery is a purchase */}
              <div role="radiogroup" aria-label={isBn ? "Adeɛ a enti" : "Reason"} className="flex gap-0.5 p-[3px] bg-nv-100 rounded-[10px] text-[13px]">
                {REASONS.map(x => {
                  const on = reason === x.id;
                  return (
                    <button
                      key={x.id}
                      role="radio"
                      aria-checked={on}
                      onClick={() => setReason(x.id)}
                      className={`flex-1 min-w-0 truncate px-1 py-1.5 rounded-lg cursor-pointer ${on ? "bg-white text-ink font-medium shadow-xs" : "text-ink/60 hover:text-ink"}`}
                    >
                      {isBn ? x.labelBn : x.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-nv-100 bg-white rounded-b-2xl">
              <button
                onClick={confirm}
                disabled={amount <= 0}
                className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-[15px] font-medium cursor-pointer disabled:cursor-not-allowed"
              >
                {amount > 0 ? (isBn ? `Fa ${amountText} ka ho` : `Add ${amountText}`) : isBn ? "Ka dodoɔ" : "Enter a quantity"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
