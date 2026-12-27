import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useBack } from "../context/Trail";

interface BarcodeScannerProps {
  open: boolean;
  lang: "en" | "bn";
  onClose: () => void;
  /** Called with each scanned code. Return what to show: ok = added, text = item name or the reason, unknown = no item has this code, and one could be given it. */
  onDetected: (code: string) => { ok: boolean; text: string; unknown?: boolean };
  /** Puts a new item with an unknown code on the list. */
  onAdd?: (code: string) => void;
}

/** Out of sight for this long (ms), a pack is a new one when it comes back. Shorter gaps are a shaky hand. */
const GONE_AFTER = 1200;
/** …and not found in this many looks: on a slow phone one look alone can take that long. */
const GONE_LOOKS = 3;

type Decoder = (video: HTMLVideoElement) => Promise<string | null>;

type BarcodeDetectorLike = { detect: (src: ImageBitmapSource) => Promise<Array<{ rawValue: string }>> };
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"];

/**
 * Uses the browser's own BarcodeDetector (Chrome on Android, desktop Chrome/Edge).
 * Safari/iPhone has none, so fall back to ZXing, loaded only when needed.
 */
async function makeDecoder(): Promise<Decoder> {
  const w = window as unknown as { BarcodeDetector?: BarcodeDetectorCtor & { getSupportedFormats?: () => Promise<string[]> } };
  if (w.BarcodeDetector) {
    try {
      const supported = (await w.BarcodeDetector.getSupportedFormats?.()) ?? FORMATS;
      const formats = FORMATS.filter(f => supported.includes(f));
      if (formats.length) {
        const detector = new w.BarcodeDetector({ formats });
        return async video => {
          const codes = await detector.detect(video);
          return codes[0]?.rawValue || null;
        };
      }
    } catch {
      /* fall through to ZXing */
    }
  }

  const zx = await import("@zxing/library");
  const hints = new Map();
  hints.set(zx.DecodeHintType.POSSIBLE_FORMATS, [
    zx.BarcodeFormat.EAN_13,
    zx.BarcodeFormat.EAN_8,
    zx.BarcodeFormat.UPC_A,
    zx.BarcodeFormat.UPC_E,
    zx.BarcodeFormat.CODE_128,
    zx.BarcodeFormat.CODE_39,
    zx.BarcodeFormat.QR_CODE,
  ]);
  hints.set(zx.DecodeHintType.TRY_HARDER, true);
  const reader = new zx.MultiFormatReader();
  reader.setHints(hints);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  return async video => {
    if (!ctx || !video.videoWidth) return null;
    // Scale the frame down: faster, and plenty for a barcode filling the frame.
    const scale = Math.min(1, 960 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    try {
      const bitmap = new zx.BinaryBitmap(new zx.HybridBinarizer(new zx.HTMLCanvasElementLuminanceSource(canvas)));
      return reader.decode(bitmap).getText();
    } catch {
      return null;
    } finally {
      reader.reset();
    }
  };
}

/** Full-screen camera scanner. Stays open so several items can be scanned in a row. */
export default function BarcodeScanner({ open, lang, onClose, onDetected, onAdd }: BarcodeScannerProps) {
  const isBn = lang === "bn";
  useBack(open ? 1 : 0, onClose);
  const videoRef = useRef<HTMLVideoElement>(null);
  const detectedRef = useRef(onDetected);
  detectedRef.current = onDetected;

  const [status, setStatus] = useState<"starting" | "scanning" | "denied" | "nocamera">("starting");
  const [last, setLast] = useState<{ ok: boolean; text: string; unknown?: boolean; code: string } | null>(null);
  const [manual, setManual] = useState("");

  const handleCode = (code: string) => {
    const result = detectedRef.current(code);
    setLast({ ...result, code });
    if (result.ok) navigator.vibrate?.(60);
  };

  useEffect(() => {
    if (!open) return;
    setStatus("starting");
    setLast(null);
    setManual("");

    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let cancelled = false;
    let lastCode = "";
    let lastSeen = 0;
    let missed = 0;

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("nocamera");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (e) {
        if (!cancelled) setStatus((e as DOMException)?.name === "NotAllowedError" ? "denied" : "nocamera");
        return;
      }
      if (cancelled) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play().catch(() => {});
      const decode = await makeDecoder();
      if (cancelled) return;
      setStatus("scanning");

      const tick = async () => {
        if (cancelled) return;
        try {
          const code = await decode(video);
          const now = Date.now();
          // One pack counts once while it is held there. Take it away and back for one more.
          if (code) {
            const another = code !== lastCode || (missed >= GONE_LOOKS && now - lastSeen > GONE_AFTER);
            lastCode = code;
            lastSeen = now;
            missed = 0;
            if (another) handleCode(code);
          } else missed++;
        } catch {
          /* keep scanning */
        }
        timer = window.setTimeout(tick, 200);
      };
      tick();
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach(t => t.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const submitManual = () => {
    const code = manual.trim();
    if (!code) return;
    handleCode(code);
    setManual("");
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black flex flex-col">
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 h-14 text-white flex-shrink-0">
        <span className="text-sm font-semibold">{isBn ? "Scan barcode" : "Scan barcode"}</span>
        <button onClick={onClose} aria-label={isBn ? "To mu" : "Close"} className="w-10 h-10 -mr-2 rounded-full flex items-center justify-center hover:bg-white/10 cursor-pointer">
          <X size={22} />
        </button>
      </div>

      {/* Camera */}
      <div className="relative flex-1 overflow-hidden">
        <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" />
        {status === "scanning" || status === "starting" ? (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-[78%] max-w-sm aspect-[2/1] rounded-2xl border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] relative">
              <div className="absolute left-3 right-3 top-1/2 h-0.5 bg-em-400" />
            </div>
          </div>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center p-8 text-center text-white/80 text-sm">
            {status === "denied"
              ? isBn
                ? "Ma camera kwan wɔ browser settings mu, na bue bio."
                : "Allow camera access in your browser settings, then open the scanner again."
              : isBn
                ? "Camera biara nni hɔ. Kyerɛw barcode no wɔ ase hɔ."
                : "No camera found. Type the barcode below."}
          </div>
        )}
        {status === "starting" && (
          <div className="absolute bottom-6 inset-x-0 text-center text-white/70 text-xs">{isBn ? "Camera rebue…" : "Starting camera…"}</div>
        )}
      </div>

      {/* Result + manual entry */}
      <div data-foot className="flex-shrink-0 bg-white rounded-t-2xl p-4 space-y-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="min-h-11 rounded-xl border border-nv-200 px-3.5 py-2.5 text-sm flex items-center">
          {last ? (
            last.ok ? (
              <span className="text-ink truncate">
                {isBn ? "Wɔde aka ho" : "Added"} <span className="font-semibold text-em-700">{last.text}</span>
              </span>
            ) : (
              <>
                <span className="flex-1 min-w-0 text-ink truncate font-medium">{last.text}</span>
                {last.unknown && onAdd ? (
                  <button onClick={() => onAdd(last.code)} className="flex-shrink-0 self-stretch -my-2.5 -mr-3.5 pl-3 pr-3.5 font-medium text-em-700 hover:text-em-800 cursor-pointer">
                    {isBn ? "Fa ka ho" : "Add item"}
                  </button>
                ) : null}
              </>
            )
          ) : (
            <span className="text-ink/55">{isBn ? "Fa barcode no hyɛ ahinanan no mu" : "Hold the barcode inside the frame"}</span>
          )}
        </div>
        <div className="flex gap-2">
          <input
            value={manual}
            onChange={e => setManual(e.target.value)}
            onKeyDown={e => e.key === "Enter" && submitManual()}
            inputMode="numeric"
            placeholder={isBn ? "Anaa kyerɛw barcode" : "Or type barcode"}
            className="flex-1 min-w-0 h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden"
          />
          <button onClick={submitManual} disabled={!manual.trim()} className="h-11 px-4 rounded-xl bg-em-50 border border-em-200 text-em-800 text-sm font-semibold cursor-pointer disabled:opacity-40">
            {isBn ? "Fa ka ho" : "Add"}
          </button>
          <button onClick={onClose} className="h-11 px-4 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer">
            {isBn ? "Awie" : "Done"}
          </button>
        </div>
      </div>
    </div>
  );
}
