import { useState } from "react";
import { useApp, cleanProductName, type Customer } from "../context/AppContext";
import { barsOf } from "../utils/barcodes";
import { fontsReady } from "../utils/labels";
import { downloadBlob } from "../utils/pdf";
import { cardOf, customerByCard } from "../utils/points";
import { matchBarcode } from "../utils/productRecognition";
import BarcodeScanner from "./BarcodeScanner";
import PlainSheet, { Hero, greenLink, mainButton } from "./SheetKit";
import { toast } from "./Toast";

/** Stripes on white: a scanner needs that, also with the dark theme on. */
function Stripes({ code }: { code: string }) {
  const bars = barsOf(code);
  const quiet = 10;
  const path = [...bars].map((b, i) => (b === "1" ? `M${quiet + i} 0h1v1h-1z` : "")).join("");
  return (
    <svg role="img" aria-label={code} viewBox={`0 0 ${bars.length + quiet * 2} 1`} preserveAspectRatio="none" shapeRendering="crispEdges" className="block w-full h-24">
      <path d={path} fill="#000" />
    </svg>
  );
}

/** The card as a picture to send: the shop, the name and the stripes. */
async function drawCard(shop: string, name: string, code: string): Promise<Blob> {
  await fontsReady();
  const canvas = document.createElement("canvas");
  canvas.width = 1012; // 85.6 × 54 mm, the size of a bank card, at 300 dpi
  canvas.height = 638;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000";
  ctx.textAlign = "center";
  const middle = canvas.width / 2;
  const font = (size: number, weight: number) => `${weight} ${size}px 'Inter', 'Cedi', 'Segoe UI', Roboto, sans-serif`;
  ctx.font = font(44, 600);
  ctx.fillText(shop, middle, 96, 900);
  ctx.font = font(36, 400);
  ctx.fillText(name, middle, 160, 900);
  const bars = barsOf(code);
  const dot = Math.max(1, Math.floor(860 / bars.length));
  const left = Math.round(middle - (bars.length * dot) / 2);
  for (let i = 0; i < bars.length; i++) if (bars[i] === "1") ctx.fillRect(left + i * dot, 220, dot, 270);
  ctx.font = font(34, 400);
  ctx.fillText(code, middle, 550);
  return new Promise((done, fail) => canvas.toBlob(b => (b ? done(b) : fail(new Error("no picture"))), "image/png"));
}

/** What the till scans to find this customer: a number of the shop's own, or a card they already carry. */
export default function CustomerCard({ customer, isBn, depth, onBack, onClose }: { customer: Customer; isBn: boolean; depth: number; onBack: () => void; onClose: () => void }) {
  const { customers, products, settings, updateCustomer } = useApp();
  const [scanning, setScanning] = useState(false);
  const code = cardOf(customer);
  const name = isBn ? customer.nameBn : customer.name;

  const send = async () => {
    try {
      const blob = await drawCard(settings.shopName, customer.name, code);
      const file = new File([blob], `${settings.shopName} card.png`, { type: "image/png" });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.share && nav.canShare?.({ files: [file] })) return await nav.share({ files: [file], title: settings.shopName });
      downloadBlob(blob, `Card_${customer.name.replace(/\s+/g, "_")}.png`);
      toast({ type: "success", title: isBn ? "Kaad no akora so" : "Card saved" });
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") toast({ type: "error", title: isBn ? "Antumi ankyɛ" : "Not shared", again: send });
    }
  };

  /** A card someone else has, or the code of an item, cannot be this customer's. */
  const link = (scanned: string) => {
    const owner = customerByCard(scanned, customers);
    const item = matchBarcode(scanned, products)?.product;
    if (item) return { ok: false, text: cleanProductName(item.name) };
    if (owner && owner.id !== customer.id) return { ok: false, text: `${isBn ? "Ɛwɔ" : "Belongs to"} ${owner.name}` };
    updateCustomer(customer.id, { card: scanned.trim() });
    setScanning(false);
    return { ok: true, text: customer.name };
  };

  return (
    <>
      <PlainSheet
        isBn={isBn}
        page="card"
        onClose={onClose}
        onBack={onBack}
        depth={depth}
        title={isBn ? "Kaad" : "Card"}
        footer={
          <button type="button" onClick={send} className={mainButton}>
            {isBn ? "Mane" : "Send card"}
          </button>
        }
      >
        {settings.pointsPct || customer.points ? <Hero label={isBn ? "Points" : "Points"}>{customer.points || 0}</Hero> : null}
        <div className="own-light mt-3 rounded-xl border border-nv-200 px-4 pt-5 pb-4 text-center">
          <Stripes code={code} />
          <div className="num mt-3 text-[15px]">{code}</div>
          <div className="mt-0.5 text-[13px] opacity-60 truncate">{name}</div>
        </div>
        <button type="button" onClick={() => setScanning(true)} className={`${greenLink} h-12`}>
          {isBn ? "Fa kaad foforɔ" : "Use another card"}
        </button>
        {customer.card ? (
          <button type="button" onClick={() => updateCustomer(customer.id, { card: undefined })} className="block py-1.5 text-sm text-ink/55 cursor-pointer">
            {isBn ? "Yi kaad yi fi hɔ" : "Remove this card"}
          </button>
        ) : null}
      </PlainSheet>
      <BarcodeScanner open={scanning} lang={isBn ? "bn" : "en"} onClose={() => setScanning(false)} onDetected={link} />
    </>
  );
}
