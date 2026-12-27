import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, CameraOff, ImageUp, Loader2, Plus, RotateCcw, ScanBarcode, Search, Sparkles } from "lucide-react";
import { useApp, Product } from "../context/AppContext";
import { smallPhoto } from "../utils/photo";
import BatchFields, { NO_BATCH, batchNeed, batchOf } from "./BatchFields";
import { ListRow, Thumb, plain } from "./PlainPage";
import PlainSheet, { Line, MainButton, Part, Row, SearchLine, Stepper, Words, mainButton } from "./SheetKit";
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

  if (!isOpen) return null;

  const quick = product
    ? product.packSize && product.packSize > 1
      ? [1, 2, 5].map(n => ({ value: n * product.packSize!, label: `${n} ${product.packLabel || (isBn ? "bɔkiso" : "pack")}${n > 1 && product.packLabel ? "s" : ""}` }))
      : [5, 10, 20, 50].map(n => ({ value: n, label: `${n}` }))
    : [];

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={title}
      page={product ? "item" : step}
      onBack={showBack ? back : undefined}
      depth={!showBack ? 1 : product && step === "list" ? 3 : 2}
      footer={
        product ? (
          <MainButton isBn={isBn} onClick={confirm} need={amount <= 0 ? { say: "", at: isBn ? "Dodoɔ a aba" : "Quantity received" } : batchNeed(batch, isBn)}>
            {amount > 0 ? (isBn ? `Fa ${tNum(amount)} ka akorae ho` : `Add ${tNum(amount)} to stock`) : isBn ? "Ka dodoɔ" : "Enter a quantity"}
          </MainButton>
        ) : null
      }
    >
        <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onUpload} className="hidden" />

        {!product && step === "camera" ? (
          /* ---------- Camera + AI detection ---------- */
          <div className="space-y-4">
            {/* Viewfinder / photo */}
            <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-black">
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
                  <span className="w-12 h-12 rounded-full border border-nv-200 hover:bg-nv-50 flex items-center justify-center">
                    <ImageUp size={20} />
                  </span>
                  <span className="text-xs text-ink/55">{isBn ? "Mfoni" : "Upload"}</span>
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
                  <span className="w-12 h-12 rounded-full border border-nv-200 hover:bg-nv-50 flex items-center justify-center">
                    <Search size={20} />
                  </span>
                  <span className="text-xs text-ink/55">{isBn ? "Hwehwɛ" : "Search"}</span>
                </button>
              </div>
            )}
            {scan.status === "live" && onNewItem && (
              <button
                onClick={() => newItem()}
                className={`${plain.side} w-full min-w-0`}
              >
                <Plus size={16} className="flex-shrink-0" />
                <span className="num truncate">{unknown ? (isBn ? `Fa ${unknown} ka ho` : `Add ${unknown}`) : isBn ? "Kyerɛw" : "Type it in"}</span>
              </button>
            )}

            {scan.status === "matches" && (
              <div>
                <Part>{isBn ? "Eyi ne adeɛ no?" : "Is this the item?"}</Part>
                {scan.matches.map((m, i) => (
                  <ListRow
                    key={m.product.id}
                    tight
                    pic={<Thumb src={m.product.image} size={44} />}
                    name={isBn ? m.product.nameBn : m.product.name}
                    sub={`${isBn ? "Akenkan" : "Read"}: ${m.matchedWords.map(w => w.toUpperCase()).join(", ")}`}
                    value={<span className={i === 0 ? "text-em-700" : "text-ink/55"}>{m.confidence}%</span>}
                    leads
                    onClick={() => choose(m.product, "label")}
                  />
                ))}
                <div className="grid grid-cols-2 gap-2 pt-4">
                  <button onClick={() => setScan({ status: "live" })} className={plain.side}>
                    <RotateCcw size={15} /> {isBn ? "San twa" : "Retake"}
                  </button>
                  <button onClick={() => setStep("list")} className={plain.side}>
                    <Search size={15} /> {isBn ? "Ɛnyɛ yei" : "Not listed"}
                  </button>
                </div>
              </div>
            )}

            {scan.status === "none" && (
              <div className="space-y-3">
                <div className="text-center px-2">
                  <div className="text-[15px] text-ink">{isBn ? "Yɛanhunu adeɛ no" : "Couldn't recognise this item"}</div>
                  {scan.message ? <p className="text-[13px] text-ink/55 mt-1">{scan.message}</p> : null}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => setScan({ status: "live" })} className={plain.side}>
                    <RotateCcw size={15} /> {isBn ? "San twa" : "Retake"}
                  </button>
                  <button onClick={() => setStep("list")} className={plain.side}>
                    <Search size={15} /> {isBn ? "Hwehwɛ din" : "Search by name"}
                  </button>
                </div>
                {onNewItem && (
                  <button onClick={() => newItem(scan.photo)} className={mainButton}>
                    {isBn ? "Adeɛ foforɔ" : "Add as new product"}
                  </button>
                )}
              </div>
            )}
          </div>
        ) : !product ? (
          /* ---------- Search / pick from the list ---------- */
          <>
            <SearchLine isBn={isBn} value={query} onChange={setQuery} placeholder={isBn ? "Hwehwɛ din, SKU anaa barcode" : "Search name, SKU or barcode"} />
            {onNewItem && (
              <ListRow
                tight
                leads
                pic={
                  <span className="w-10 h-10 flex items-center justify-center text-em-700 flex-shrink-0">
                    <Plus size={20} strokeWidth={1.8} />
                  </span>
                }
                name={query.trim() || (isBn ? "Adeɛ foforɔ" : "New product")}
                onClick={() => newItem()}
              />
            )}
            {list.length === 0 ? (
              onNewItem ? null : <p className="py-12 text-center text-sm text-ink/55">{isBn ? "Biribiara nni hɔ" : "No items found"}</p>
            ) : (
              list.map(p => (
                <ListRow
                  key={p.id}
                  tight
                  leads
                  pic={<Thumb src={p.image} size={40} />}
                  name={isBn ? p.nameBn : p.name}
                  sub={`${fmt(p.stock)} ${isBn ? "aka" : "left"} · ${p.category}`}
                  onClick={() => choose(p, null)}
                />
              ))
            )}
          </>
        ) : (
          /* ---------- Quantity ---------- */
          <>
            <ListRow
              tight
              pic={<Thumb src={product.image} size={44} />}
              name={isBn ? product.nameBn : product.name}
              sub={
                <>
                  {foundVia ? (
                    <span className="inline-flex items-center gap-1 text-em-700">
                      {foundVia === "barcode" ? <ScanBarcode size={13} /> : <Sparkles size={13} />}
                      {foundVia === "barcode" ? (isBn ? "Barcode so" : "Found by barcode") : isBn ? "AI hunuiɛ" : "Found by AI"} ·{" "}
                    </span>
                  ) : null}
                  {product.category} · {product.sku}
                </>
              }
              action={
                initialProductId ? null : (
                  <button onClick={back} className={plain.act}>
                    {isBn ? "Sesa" : "Change"}
                  </button>
                )
              }
            />
            <Line
              label={
                <>
                  {isBn ? "Dodoɔ a aba" : "Quantity received"}
                  {product.packSize && product.packSize > 1 && amount > 0 ? (
                    <span className="num text-[13px]">
                      {" "}
                      · {fmt(amount / product.packSize)} {product.packLabel || (isBn ? "bɔkiso" : "packs")}
                    </span>
                  ) : null}
                </>
              }
            >
              <Stepper value={qty || "0"} onChange={setQty} name={isBn ? "Dodoɔ a aba" : "Quantity received"} />
            </Line>
            <Words fit items={quick.map(c => ({ id: String(c.value), label: c.label }))} value={quick.some(c => c.value === amount) ? String(amount) : null} onChange={setQty} />
            <Part>{isBn ? "Adeɛ a enti" : "Reason"}</Part>
            <Words fit items={REASONS.map(r => ({ id: r.id, label: isBn ? r.labelBn : r.label }))} value={reason} onChange={setReason} />
            <BatchFields key={product.id} value={batch} onChange={setBatch} isBn={isBn} />
            <Row label={isBn ? "Seesei" : "In stock now"}>{fmt(product.stock)}</Row>
            <Row label={isBn ? "Akyire yi" : "After adding"} end>
              <span className={`font-medium ${after >= product.min ? "text-em-700" : ""}`}>{fmt(after)}</span>
            </Row>
            {after < product.min && amount > 0 && (
              <p className="text-[13px] text-ink/55">{isBn ? `Ɛda so ara sua sen ${fmt(product.min)} (min).` : `Still below the minimum of ${fmt(product.min)}.`}</p>
            )}
          </>
        )}
    </PlainSheet>
  );
}
