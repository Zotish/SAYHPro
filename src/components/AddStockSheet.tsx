import { useEffect, useMemo, useRef, useState } from "react";
import {
  X, Search, ChevronRight, ArrowLeft, ArrowRight, Minus, Plus, PackageCheck, Camera, ImageUp,
  RotateCcw, Sparkles, ScanBarcode, CameraOff, Loader2, Check,
} from "lucide-react";
import { useApp, Product } from "../context/AppContext";
import { useBack } from "../context/Trail";
import { smallPhoto } from "../utils/photo";
import BatchFields, { NO_BATCH, batchFits, batchOf } from "./BatchFields";
import ProductThumb from "./ProductThumb";
import {
  barcodeDetectorAvailable, detectBarcode, matchBarcode, matchProductsFromText, readLabelText, warmUpLabelReader, ProductMatch,
} from "../utils/productRecognition";

interface AddStockSheetProps {
  isOpen: boolean;
  onClose: () => void;
  lang: "en" | "bn";
  /** Open straight on the quantity step for this product (e.g. from a low-stock row). */
  initialProductId?: number | null;
  /** The item is not on the list yet: opens the sheet for a new one, with what is known of it. */
  onNewItem?: (start: { name?: string; barcode?: string; image?: string }) => void;
}

type Reason = "purchase" | "return" | "correction";
type Step = "camera" | "list";
type ScanState =
  | { status: "live" }
  | { status: "reading"; photo: string; pct: number }
  | { status: "matches"; photo: string; matches: ProductMatch<Product>[] }
  | { status: "none"; photo: string; message?: string };

const REASONS: Array<{ id: Reason; label: string; labelBn: string; note: string }> = [
  { id: "purchase", label: "New delivery", labelBn: "Nneɛma foforɔ", note: "Stock received" },
  { id: "return", label: "Customer return", labelBn: "Wɔde asan aba", note: "Customer return" },
  { id: "correction", label: "Count fix", labelBn: "Akontaa nsiesie", note: "Stock count correction" },
];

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
 * An item that came in. Opens on the camera: a barcode is picked up live, or
 * capture/upload a photo and the label text is read (AI OCR) and matched to
 * your items. You confirm the match, enter how many arrived, and see the new
 * stock level before saving. Search by name is always one tap away. When the
 * item is not on the list yet, it goes on to the sheet for a new one with the
 * code or the photo already filled in.
 */
export default function AddStockSheet({ isOpen, onClose, lang, initialProductId = null, onNewItem }: AddStockSheetProps) {
  const { products, adjustStock, tNum } = useApp();
  const isBn = lang === "bn";

  const [step, setStep] = useState<Step>("camera");
  /** Set up for this opening. Until then an item that is known already is not in place, and the phone must not ask for the camera. */
  const [ready, setReady] = useState(false);
  const [scan, setScan] = useState<ScanState>({ status: "live" });
  const [cameraState, setCameraState] = useState<"starting" | "on" | "off">("starting");
  const [productId, setProductId] = useState<number | null>(null);
  const [foundVia, setFoundVia] = useState<"barcode" | "label" | null>(null);
  const [query, setQuery] = useState("");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState<Reason>("purchase");
  const [batch, setBatch] = useState(NO_BATCH);
  /** A barcode the camera sees that no item has. */
  const [unknown, setUnknown] = useState("");

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const liveBarcode = useMemo(() => barcodeDetectorAvailable(), []);

  const goods = useMemo(() => products.filter(p => p.type !== "service"), [products]);
  const product = goods.find(p => p.id === productId) || null;

  const defaultQty = (p: Product) => (p.packSize && p.packSize > 1 ? p.packSize : Math.max(10, p.min || 10));
  const choose = (p: Product, via: "barcode" | "label" | null) => {
    setProductId(p.id);
    setFoundVia(via);
    setQty(String(defaultQty(p)));
    setBatch(NO_BATCH);
  };

  // Reset every time the sheet opens
  useEffect(() => {
    setReady(isOpen);
    if (!isOpen) return;
    setStep("camera");
    setScan({ status: "live" });
    setQuery("");
    setReason("purchase");
    setBatch(NO_BATCH);
    setUnknown("");
    setFoundVia(null);
    setProductId(initialProductId);
    if (initialProductId == null) warmUpLabelReader();
    const p = goods.find(x => x.id === initialProductId);
    setQty(p ? String(defaultQty(p)) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialProductId]);

  // Camera runs only while its live view is on screen
  const cameraWanted = isOpen && ready && !product && step === "camera" && scan.status === "live";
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
              if (code && !cancelled) setUnknown(code);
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
    setUnknown("");

    const code = await detectBarcode(canvas);
    const byCode = code ? matchBarcode(code, goods) : null;
    if (byCode) {
      choose(byCode.product, "barcode");
      return;
    }
    setUnknown(code || "");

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

  const confirm = () => {
    if (!product || amount <= 0) return;
    const r = REASONS.find(x => x.id === reason)!;
    const { batchNo, expiry } = batchOf(batch);
    adjustStock(product.id, amount, foundVia ? `${r.note} (scanned)` : r.note, { no: batchNo, expiry });
    onClose();
  };
  /** On to the sheet for a new item, with the photo made small enough to keep. */
  const newItem = async (photo?: string) => onNewItem?.({ barcode: unknown || undefined, name: query.trim() || undefined, image: photo ? (await smallPhoto(photo)) || undefined : undefined });
  const title = initialProductId ? (isBn ? "San fa ka ho" : "Restock") : isBn ? "Adeɛ foforɔ" : "New product";

  const back = () => {
    if (product) {
      setProductId(null);
      setFoundVia(null);
      if (step === "camera") setScan({ status: "live" });
    } else if (step === "list") {
      setStep("camera");
      setScan({ status: "live" });
    }
  };

  const showBack = (product && !initialProductId) || (!product && step === "list");
  useBack(!isOpen ? 0 : !showBack ? 1 : product && step === "list" ? 3 : 2, showBack ? back : onClose);

  if (!isOpen) return null;

  const quick = product
    ? product.packSize && product.packSize > 1
      ? [1, 2, 5].map(n => ({ value: n * product.packSize!, label: `${n} ${product.packLabel || (isBn ? "bɔkiso" : "pack")}${n > 1 && product.packLabel ? "s" : ""}` }))
      : [5, 10, 20, 50].map(n => ({ value: n, label: `${n}` }))
    : [];

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/50 backdrop-blur-xs" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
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
            <h2 className="font-display font-bold text-base text-ink">{title}</h2>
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
            {scan.status === "live" && onNewItem && (
              <button
                onClick={() => newItem()}
                className="w-full h-11 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 flex items-center justify-center gap-1.5 min-w-0 px-3 cursor-pointer"
              >
                <Plus size={16} className="flex-shrink-0" />
                <span className="num truncate">{unknown ? (isBn ? `Fa ${unknown} ka ho` : `Add ${unknown}`) : isBn ? "Kyerɛw" : "Type it in"}</span>
              </button>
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
                        : "Find it by name, or add it as a new product.")}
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
                    className="h-11 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Search size={15} /> {isBn ? "Hwehwɛ din" : "Search by name"}
                  </button>
                </div>
                {onNewItem && (
                  <button
                    onClick={() => newItem(scan.photo)}
                    className="w-full h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={16} /> {isBn ? "Adeɛ foforɔ" : "Add as new product"}
                  </button>
                )}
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
              {onNewItem && (
                <button onClick={() => newItem()} className="w-full flex items-center gap-3 px-2.5 py-2.5 rounded-xl hover:bg-nv-50 active:bg-nv-100 text-left cursor-pointer">
                  <span className="w-11 h-11 rounded-xl border border-nv-200/70 flex items-center justify-center text-em-700 flex-shrink-0">
                    <Plus size={20} />
                  </span>
                  <span className="flex-1 min-w-0 text-sm font-semibold text-ink truncate">{query.trim() || (isBn ? "Adeɛ foforɔ" : "New product")}</span>
                  <ChevronRight size={16} className="text-ink/40 flex-shrink-0" />
                </button>
              )}
              {list.length === 0 ? (
                onNewItem ? null : <div className="py-12 text-center text-sm text-ink/55">{isBn ? "Biribiara nni hɔ." : "No items match your search."}</div>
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
        ) : (
          /* ---------- Quantity ---------- */
          <>
            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
              <div className="flex items-center gap-3">
                <ProductThumb
                  src={product.image}
                  alt={product.name}
                  className="w-14 h-14 rounded-2xl object-contain bg-nv-50 p-1.5 border border-nv-200/70 flex-shrink-0"
                  sizeClass="text-3xl"
                />
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-[15px] text-ink truncate">{isBn ? product.nameBn : product.name}</div>
                  <div className="text-xs text-ink/55 truncate">
                    {foundVia ? (
                      <span className="inline-flex items-center gap-1 text-em-800 font-semibold">
                        {foundVia === "barcode" ? <ScanBarcode size={12} /> : <Sparkles size={12} />}
                        {foundVia === "barcode" ? (isBn ? "Barcode so" : "Found by barcode") : isBn ? "AI hunuiɛ" : "Found by AI"}
                        <span className="text-ink/40 font-normal">·</span>
                      </span>
                    ) : null}{" "}
                    {product.category} · {product.sku}
                  </div>
                </div>
                {!initialProductId && (
                  <button onClick={back} className="text-xs font-semibold text-em-700 hover:text-em-800 px-2 py-1 cursor-pointer flex-shrink-0">
                    {isBn ? "Sesa" : "Change"}
                  </button>
                )}
              </div>

              {/* Quantity */}
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between">
                  <label htmlFor="add-stock-qty" className="text-xs font-semibold text-ink/70">
                    {isBn ? "Dodoɔ a aba" : "Quantity received"}
                  </label>
                  {product.packSize && product.packSize > 1 && amount > 0 ? (
                    <span className="num text-[11px] text-ink/50">
                      = {fmt(amount / product.packSize)} {product.packLabel || (isBn ? "bɔkiso" : "packs")}
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center h-14 bg-nv-50 border border-nv-200 rounded-2xl overflow-hidden focus-within:border-em-600 focus-within:bg-white">
                  <button
                    onClick={() => setQty(String(Math.max(0, amount - 1)))}
                    aria-label="Less"
                    className="w-14 h-full flex items-center justify-center text-ink active:bg-nv-200 cursor-pointer flex-shrink-0"
                  >
                    <Minus size={18} />
                  </button>
                  <input
                    id="add-stock-qty"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    value={qty}
                    onChange={e => setQty(e.target.value)}
                    placeholder="0"
                    style={{ fontSize: 24 }}
                    className="num flex-1 min-w-0 h-full bg-transparent text-center font-extrabold text-ink outline-none"
                  />
                  <button
                    onClick={() => setQty(String(amount + 1))}
                    aria-label="More"
                    className="w-14 h-full flex items-center justify-center text-ink active:bg-nv-200 cursor-pointer flex-shrink-0"
                  >
                    <Plus size={18} />
                  </button>
                </div>
                <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${quick.length}, minmax(0, 1fr))` }}>
                  {quick.map(c => (
                    <button
                      key={c.label}
                      onClick={() => setQty(String(c.value))}
                      className={`h-9 rounded-xl border text-xs font-semibold truncate px-2 cursor-pointer ${
                        amount === c.value ? "bg-em-50 border-em-500 text-em-800" : "bg-white border-nv-200 text-ink hover:bg-nv-50"
                      }`}
                    >
                      {c.label}
                      {product.packSize && product.packSize > 1 ? <span className="text-ink/45 font-medium"> · {c.value}</span> : null}
                    </button>
                  ))}
                </div>
              </div>

              {/* Reason */}
              <div className="space-y-2">
                <span className="text-xs font-semibold text-ink/70">{isBn ? "Adeɛ a enti" : "Reason"}</span>
                <div className="grid grid-cols-3 gap-2">
                  {REASONS.map(r => (
                    <button
                      key={r.id}
                      onClick={() => setReason(r.id)}
                      className={`h-9 rounded-xl border text-xs whitespace-nowrap cursor-pointer ${
                        reason === r.id ? "border-em-600 bg-em-50 text-ink font-medium" : "border-nv-200 bg-white text-ink/70"
                      }`}
                    >
                      {isBn ? r.labelBn : r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-nv-100">
                <BatchFields key={product.id} value={batch} onChange={setBatch} isBn={isBn} end />
              </div>

              {/* Before → after */}
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 p-3.5 rounded-2xl bg-nv-50 border border-nv-200">
                <div>
                  <div className="text-[11px] text-ink/55">{isBn ? "Seesei" : "In stock now"}</div>
                  <div className="num text-lg font-bold text-ink">{fmt(product.stock)}</div>
                </div>
                <ArrowRight size={18} className="text-ink/40" />
                <div className="text-right">
                  <div className="text-[11px] text-ink/55">{isBn ? "Akyire yi" : "After adding"}</div>
                  <div className={`num text-lg font-bold ${after >= product.min ? "text-em-700" : "text-ink"}`}>{fmt(after)}</div>
                </div>
              </div>
              {after < product.min && amount > 0 && (
                <p className="text-xs text-ink -mt-3">
                  {isBn ? `Ɛda so ara sua sen ${fmt(product.min)} (min).` : `Still below the minimum of ${fmt(product.min)}.`}
                </p>
              )}
            </div>

            <div className="flex gap-2 px-4 sm:px-5 py-3 border-t border-nv-100 bg-white rounded-b-2xl">
              <button
                onClick={onClose}
                className="h-12 px-5 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer"
              >
                {isBn ? "Gyae" : "Cancel"}
              </button>
              <button
                onClick={confirm}
                disabled={amount <= 0 || !batchFits(batch)}
                className="flex-1 h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
              >
                <PackageCheck size={18} />
                {amount > 0 ? (isBn ? `Fa ${tNum(amount)} ka akorae ho` : `Add ${tNum(amount)} to stock`) : isBn ? "Ka dodoɔ" : "Enter a quantity"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
