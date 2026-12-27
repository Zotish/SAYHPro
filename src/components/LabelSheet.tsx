import { useEffect, useState } from "react";
import { useApp, type Product } from "../context/AppContext";
import { PAPERS, drawLabels, fontsReady, labelCode, type Label, type PaperId } from "../utils/labels";
import { canvasPagesToPdf, downloadBlob, mmToPt } from "../utils/pdf";
import { printPages, usePrintedPages } from "../utils/printPages";
import { plain } from "./PlainPage";
import PlainSheet, { MainButton, SearchLine, Stepper, Words, greenLink } from "./SheetKit";
import { toast } from "./Toast";

/** More at once would be too much for a small phone to draw. */
const MOST = 480;

/** Labels with a name, a price and a barcode, as many of each item as are wanted. */
export default function LabelSheet({ isBn, onClose }: { isBn: boolean; onClose: () => void }) {
  const { products, formatTaka, tNum } = useApp();
  const goods = products.filter(p => p.type !== "service");
  const [paper, setPaper] = useState<PaperId>("a4");
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  usePrintedPages();

  const labelOf = (p: Product): Label => ({ name: p.name, price: formatTaka(p.sellPrice), code: labelCode(p) });
  const total = goods.reduce((sum, p) => sum + (counts[p.id] || 0), 0);
  const all = (n: (p: Product) => number) => {
    let room = MOST;
    setCounts(
      Object.fromEntries(
        goods.map(p => {
          const take = Math.min(room, Math.max(0, Math.floor(n(p))));
          room -= take;
          return [p.id, take];
        })
      )
    );
  };

  const draw = async () => {
    await fontsReady();
    return drawLabels(goods.flatMap(p => Array<Label>(counts[p.id] || 0).fill(labelOf(p))), PAPERS[paper]);
  };
  const run = async (what: (pages: HTMLCanvasElement[]) => Promise<void> | void) => {
    if (busy || !total) return;
    setBusy(true);
    try {
      await what(await draw());
    } catch {
      toast({ type: "error", title: isBn ? "Antumi antintim" : "Labels not made" });
    } finally {
      setBusy(false);
    }
  };
  const print = () => run(pages => printPages(pages, PAPERS[paper].width, PAPERS[paper].height));
  const pdf = () =>
    run(pages => {
      const { width, height } = PAPERS[paper];
      downloadBlob(canvasPagesToPdf(pages.map(canvas => ({ canvas, widthPt: mmToPt(width), heightPt: mmToPt(height) })), 0.98), "HAID_Labels.pdf");
      toast({ type: "success", title: isBn ? "PDF atwe awie" : "PDF downloaded" });
    });

  // One label as it will look
  const first = goods.find(p => counts[p.id]) || goods[0];
  const [preview, setPreview] = useState("");
  const sample = first ? JSON.stringify(labelOf(first)) : "";
  useEffect(() => {
    let on = true;
    if (sample)
      fontsReady().then(() => {
        if (on) setPreview(drawLabels([JSON.parse(sample)], PAPERS.roll)[0].toDataURL("image/png"));
      });
    return () => {
      on = false;
    };
  }, [sample]);

  const q = query.trim().toLowerCase();
  const found = goods.filter(p => `${p.name} ${p.nameBn} ${p.sku} ${p.barcode || ""}`.toLowerCase().includes(q));

  const need = !total && { say: isBn ? "Paw adeɛ" : "Choose an item" };
  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Tintim labels" : "Print labels"}
      footer={
        <div className="flex gap-2.5">
          <MainButton isBn={isBn} onClick={pdf} need={need} busy={busy} look={plain.side}>
            PDF
          </MainButton>
          <MainButton isBn={isBn} onClick={print} need={need} busy={busy} className="flex-1">
            {isBn ? "Tintim" : "Print"} {total ? tNum(total) : ""}
          </MainButton>
        </div>
      }
    >
      {preview ? <img src={preview} alt={first?.name || ""} className="block w-[200px] mx-auto mb-3 rounded-lg border border-nv-200" /> : null}
      <Words
        fit
        value={paper}
        onChange={setPaper}
        items={[
          { id: "a4", label: isBn ? "A4 (24)" : "A4 sheet, 24" },
          { id: "roll", label: "Roll, 50 × 30 mm" },
        ]}
      />
      <div className="flex items-center gap-5 h-[47px] border-b border-nv-100">
        <button type="button" onClick={() => all(() => 1)} className={`${greenLink} h-full`}>
          {isBn ? "Baako baako" : "One each"}
        </button>
        <button type="button" onClick={() => all(p => p.stock)} className={`${greenLink} h-full`}>
          {isBn ? "Sɛ akorae" : "As in stock"}
        </button>
        {total ? (
          <button type="button" onClick={() => setCounts({})} className="h-full ml-auto text-sm text-ink/55 cursor-pointer">
            {isBn ? "Pepa" : "Clear"}
          </button>
        ) : null}
      </div>
      <SearchLine isBn={isBn} value={query} onChange={setQuery} placeholder={isBn ? "Hwehwɛ" : "Search item or SKU"} />
      {found.map(p => (
        <div key={p.id} className="flex items-center gap-3 min-h-[58px] border-b border-nv-100 text-base sm:text-[15px] text-ink">
          <span className="flex-1 min-w-0">
            <span className="block truncate leading-5">{isBn ? p.nameBn : p.name}</span>
            <span className="num block mt-0.5 text-[13px] leading-[18px] text-ink/55 truncate">{labelCode(p)}</span>
          </span>
          <Stepper
            value={String(counts[p.id] || 0)}
            onChange={v => setCounts(c => ({ ...c, [p.id]: Number(v) || 0 }))}
            max={MOST - total + (counts[p.id] || 0)}
            name={p.name}
          />
        </div>
      ))}
      {found.length ? null : <p className="py-8 text-center text-sm text-ink/55">{isBn ? "Biribiara nni hɔ" : "Nothing found"}</p>}
    </PlainSheet>
  );
}
