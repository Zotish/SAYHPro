import { useMemo, useState } from "react";
import { Printer, Share2, Download, ArrowLeft, Check, FileText, MessageCircle, MessageSquare, Undo2, type LucideIcon } from "lucide-react";
import { useApp, isReturn, Sale, GHANA_TAX_RATES } from "../context/AppContext";
import { usePaidNow } from "../context/usePaidNow";
import { toast } from "../components/Toast";
import PlainPage, { ListRow, UTabs, plain } from "../components/PlainPage";
import PlainSheet, { Field, Tap, canType, greenLink } from "../components/SheetKit";
import ReturnSheet from "../components/ReturnSheet";
import { downloadBlob } from "../utils/pdf";
import { returnMarks, returnWord } from "../utils/returns";
import { recordTime } from "../utils/erpCalculations";
import { receiptsFor } from "../utils/rights";
import { whenText } from "../utils/when";
import {
  buildReceiptPdf,
  receiptFileName,
  receiptLines,
  receiptShareText,
  toWhatsAppNumber,
  ReceiptFormat,
} from "../utils/receiptPdf";

interface InvoiceProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

export default function Invoice({ lang, setScreen, onBack }: InvoiceProps) {
  const { currentInvoice, sales, settings, setCurrentInvoice, user, can, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [receiptType, setReceiptType] = useState<ReceiptFormat>("thermal");
  const [showShare, setShowShare] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [sharePhone, setSharePhone] = useState("");
  const [busy, setBusy] = useState<null | "pdf" | "share">(null);
  const [returning, setReturning] = useState(false);
  const marks = useMemo(() => returnMarks(sales), [sales]);

  // What a customer paid off since counts on their receipts
  const paidNow = usePaidNow();
  const receipts = receiptsFor(user, sales);
  const chosen: Sale | null = currentInvoice || receipts[0] || null;
  const activeSale = chosen && paidNow(chosen);

  const handleBack = () => (onBack ? onBack() : setScreen("pos"));

  if (!activeSale) {
    return (
      <PlainPage>
        <div className="flex flex-col items-center gap-1.5 py-16 text-[15px] text-ink/55">
          <p>{isBn ? "Invois biara nni hɔ" : "No receipts yet"}</p>
          <button onClick={() => setScreen("pos")} className={`${greenLink} h-9 px-3`}>
            {isBn ? "Hyɛ tɔn ase" : "Make a sale"}
          </button>
        </div>
      </PlainPage>
    );
  }

  const d = receiptLines(activeSale, sales);
  // An invoice can be shown that is no longer (or not yet) on the list: nothing comes back from that one
  const canReturn = can("returns") && !d.back && !d.cancelled && sales.some(s => s.id === activeSale.id);
  const firstSale = d.back ? sales.find(s => s.id === activeSale.returnOf) : undefined;
  const shopName = isBn ? settings.shopNameBn || settings.shopName : settings.shopName;
  const fileName = receiptFileName(activeSale, receiptType);

  const makePdf = () => buildReceiptPdf(activeSale, settings, receiptType, sales);

  const handleDownloadPDF = async () => {
    setBusy("pdf");
    try {
      downloadBlob(await makePdf(), fileName);
      toast({ type: "success", title: isBn ? "PDF atwe awie" : "PDF downloaded" });
    } catch {
      toast({ type: "error", title: isBn ? "PDF antumi" : "PDF not saved", again: handleDownloadPDF });
    } finally {
      setBusy(null);
    }
  };

  /** Uses the phone's share sheet with the PDF attached; falls back to a download. */
  const handleSharePdf = async () => {
    setBusy("share");
    try {
      const blob = await makePdf();
      const file = new File([blob], fileName, { type: "application/pdf" });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], title: `${activeSale.invoiceNo} · ${settings.shopName}`, text: receiptShareText(activeSale, settings, sales) });
        setShowShare(false);
      } else {
        downloadBlob(blob, fileName);
        toast({ type: "success", title: isBn ? "PDF atwe awie, fa ka WhatsApp ho" : "PDF saved, now attach it" });
      }
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") toast({ type: "error", title: isBn ? "Antumi ankyɛ" : "Not shared", again: handleSharePdf });
    } finally {
      setBusy(null);
    }
  };

  const phoneForShare = sharePhone || activeSale.customerPhone || "";

  const handleWhatsApp = () => {
    const num = toWhatsAppNumber(phoneForShare);
    const text = encodeURIComponent(receiptShareText(activeSale, settings, sales));
    window.open(num ? `https://wa.me/${num}?text=${text}` : `https://wa.me/?text=${text}`, "_blank", "noopener");
  };

  const handleSms = () => {
    const body = encodeURIComponent(receiptShareText(activeSale, settings, sales));
    window.location.href = `sms:${phoneForShare.replace(/\s/g, "")}?&body=${body}`;
  };

  const openShare = () => {
    setSharePhone(activeSale.customerPhone || "");
    setShowShare(true);
  };

  const recent = receipts.slice(0, 30).map(paidNow);

  const actions: Array<{ icon: LucideIcon; label: string; onClick: () => void; off?: boolean }> = [
    { icon: Share2, label: isBn ? "Mane" : "Send", onClick: openShare },
    { icon: Printer, label: isBn ? "Tintim" : "Print", onClick: () => window.print() },
    { icon: Download, label: "PDF", onClick: handleDownloadPDF, off: busy !== null },
    ...(canReturn ? [{ icon: Undo2, label: isBn ? "Gye san" : "Return", onClick: () => setReturning(true) }] : []),
  ];

  /** What stands beside the total: money owed, taken back, or that all is paid. */
  const beside = (label: string, value: string, extra = "text-ink") => (
    <div className="min-w-0 text-right">
      <div className={plain.label}>{label}</div>
      <div className={`num text-lg leading-7 font-medium truncate ${extra}`}>{value}</div>
    </div>
  );

  return (
    <div className="relative bg-white min-h-full pb-6 after:absolute after:inset-x-0 after:top-full after:h-20 after:bg-white lg:bg-transparent lg:after:hidden lg:p-6 lg:max-w-5xl lg:mx-auto">
      <div className="lg:grid lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-6 lg:items-start">
        {/* ── Controls ── */}
        <div className="flex flex-col gap-4 px-5 pt-[18px] pb-5 no-print lg:sticky lg:top-4 lg:bg-white lg:rounded-2xl lg:border lg:border-nv-200">
          <button onClick={handleBack} className="hidden lg:inline-flex items-center gap-1.5 self-start text-sm text-ink/60 hover:text-ink cursor-pointer">
            <ArrowLeft size={16} /> {isBn ? "San kɔ akyi" : "Back"}
          </button>

          {/* Summary */}
          <div>
            <div className="flex items-end justify-between gap-4 pb-3">
              <div className="min-w-0">
                <div className={plain.label}>{d.back ? (isBn ? "Asan aba" : "Returned") : isBn ? "Ne nyinaa" : "Total"}</div>
                <div className={`${plain.big} truncate`}>{formatTaka(d.grandTotal)}</div>
              </div>
              {d.back ? (
                <div className="min-w-0 text-right">
                  <div className={plain.label}>{isBn ? "Tɔn" : "For"}</div>
                  <button
                    onClick={() => firstSale && setCurrentInvoice(firstSale)}
                    disabled={!firstSale}
                    className="num text-lg leading-7 font-medium text-em-700 cursor-pointer disabled:text-ink disabled:cursor-default"
                  >
                    {tNum(d.forNo || "")}
                  </button>
                </div>
              ) : d.cancelled ? (
                beside(isBn ? "Akatua" : "Payment", isBn ? "Wɔagyae" : "Cancelled")
              ) : d.due > 0 ? (
                beside(isBn ? "Aka" : "Owed", formatTaka(d.due))
              ) : d.returned > 0 ? (
                beside(isBn ? "Asan aba" : "Returned", formatTaka(d.returned))
              ) : (
                beside(isBn ? "Akatua" : "Payment", isBn ? "Wɔatua ne nyinaa" : "Paid in full", "text-em-700")
              )}
            </div>
            <button onClick={() => setShowPicker(true)} className="w-full h-12 border-y border-nv-100 flex items-center justify-between gap-3 text-[15px] text-ink text-left cursor-pointer">
              <span className="min-w-0 truncate">
                <span className="num">{tNum(activeSale.invoiceNo)}</span>
                <span className="text-ink/55">
                  {" "}
                  · {activeSale.customer} · {d.payment}
                </span>
              </span>
              <span className={`${greenLink} flex-shrink-0`}>{isBn ? "Sesa" : "Change"}</span>
            </button>
          </div>

          <UTabs
            fit
            items={[
              { id: "thermal", label: isBn ? "Tekiti 80mm" : "Receipt 80mm" },
              { id: "a4", label: isBn ? "Invois A4" : "Invoice A4" },
            ]}
            value={receiptType}
            onChange={setReceiptType}
          />

          {/* Actions */}
          <div className="grid grid-flow-col auto-cols-fr">
            {actions.map(({ icon: Icon, label, onClick, off }) => (
              <button key={label} onClick={onClick} disabled={off} className="min-w-0 flex flex-col items-center gap-1.5 py-1 text-[13px] text-ink cursor-pointer disabled:opacity-40">
                <Icon size={22} strokeWidth={1.6} className="text-em-700" aria-hidden />
                <span className="max-w-full truncate">{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* ── Preview ── */}
        {receiptType === "thermal" ? (
          /* 80mm thermal receipt */
          <div className="print-area print-thermal bg-white p-5 sm:p-6 rounded-2xl border border-nv-200 max-w-sm mx-5 sm:mx-auto text-xs text-ink leading-relaxed">
            <div className="text-center pb-3 border-b border-dashed border-nv-300">
              <h2 className="font-bold text-lg text-ink">{shopName}</h2>
              <div className="text-[11px] text-ink/60">{settings.address}</div>
              <div className="text-[11px] text-ink/60">Tel: {settings.phone}</div>
              {settings.vatRegistered && settings.tin && <div className="text-[11px] text-ink/60">TIN: {settings.tin}</div>}
            </div>

            <div className="py-3 border-b border-dashed border-nv-300 space-y-1 text-[11px]">
              {d.cancelled && <div className="pb-1 text-center text-sm font-bold">{isBn ? "WƆAGYAE" : "CANCELLED"}</div>}
              <Row label={d.back ? (isBn ? "Asan aba" : "Return") : isBn ? "Tekiti" : "Receipt"} value={tNum(activeSale.invoiceNo)} bold />
              {d.forNo && <Row label={isBn ? "Tɔn" : "For"} value={tNum(d.forNo)} />}
              <Row label={isBn ? "Da" : "Date"} value={`${activeSale.date} ${activeSale.time}`} />
              <Row label={isBn ? "Otɔfoɔ" : "Customer"} value={activeSale.customer} />
              {(activeSale.tableName || (activeSale.orderType && activeSale.orderType !== "retail")) && (
                <Row label="Order" value={activeSale.tableName || activeSale.orderType!.replace("-", " ")} />
              )}
              {d.by && <Row label={isBn ? "Ɔtɔnni" : "Served by"} value={d.by} />}
              <Row label={d.back ? (isBn ? "Sika asan akɔ" : "Given back") : isBn ? "Akatua" : "Payment"} value={d.payment} bold />
            </div>

            <div className="py-3 border-b border-dashed border-nv-300 space-y-2">
              {d.items.map((item, idx) => (
                <div key={idx}>
                  <div className="font-semibold text-ink">{item.name}</div>
                  {item.note && <div className="text-[10px] text-ink/50 pl-2">{item.note}</div>}
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="pl-2">
                      {tNum(item.qty)} × {formatTaka(item.price)}
                      {item.listPrice && <span className="text-ink/40 line-through ml-1">{formatTaka(item.listPrice)}</span>}
                    </span>
                    <span className="font-bold">{formatTaka(item.total)}</span>
                  </div>
                  {item.freeQty > 0 && <div className="text-[10px] text-ink/55 pl-2">+ {tNum(item.freeQty)} free</div>}
                </div>
              ))}
            </div>

            <div className="py-3 border-b border-dashed border-nv-300 space-y-1">
              <Row label={isBn ? "Nyinaa Nketewa" : "Subtotal"} value={formatTaka(d.subtotal)} mono />
              {d.serviceCharge > 0 && <Row label={isBn ? "Som ka" : "Service charge"} value={formatTaka(d.serviceCharge)} mono />}
              {d.discount > 0 && <Row label={isBn ? "Boɔ So Teɛ" : "Discount"} value={`-${formatTaka(d.discount)}`} mono />}
              {d.pointsUsed > 0 && <Row label="Points" value={`-${formatTaka(d.pointsUsed)}`} mono />}
              <div className="flex justify-between font-extrabold text-sm pt-1">
                <span>{isBn ? "NE NYINAA" : "TOTAL"}</span>
                <span className="font-mono">{formatTaka(d.grandTotal)}</span>
              </div>
              {d.tax && (
                <div className="text-[10px] text-ink/50 space-y-0.5 pt-0.5">
                  <Row label={`incl. VAT ${GHANA_TAX_RATES.vat}%`} value={formatTaka(d.tax.vat)} mono />
                  <Row label={`incl. NHIL ${GHANA_TAX_RATES.nhil}%`} value={formatTaka(d.tax.nhil)} mono />
                  <Row label={`incl. GETFund ${GHANA_TAX_RATES.getfund}%`} value={formatTaka(d.tax.getfund)} mono />
                </div>
              )}
              {d.returned > 0 && <Row label={isBn ? "Asan aba" : "Returned"} value={`-${formatTaka(d.returned)}`} mono />}
              {(!d.back || d.paid > 0) && <Row label={d.back ? (isBn ? "Sika asan akɔ" : "Given back") : isBn ? "Wɔatua" : "Paid"} value={formatTaka(d.paid)} mono />}
              {d.moneyBack > 0 && <Row label={isBn ? "Sika asan akɔ" : "Given back"} value={`-${formatTaka(d.moneyBack)}`} mono />}
              {d.due > 0 && <Row label={d.back ? (isBn ? "Yi firi wo ka mu" : "Off your due") : isBn ? "Aka" : "Balance due"} value={formatTaka(d.due)} mono bold />}
              {d.change > 0 && <Row label={isBn ? "Nsesaeɛ" : "Change"} value={formatTaka(d.change)} mono />}
              {d.pointsEarned > 0 && <Row label={d.back ? (isBn ? "Points a wɔayi" : "Points taken back") : isBn ? "Points a woanya" : "Points earned"} value={tNum(d.pointsEarned)} mono />}
              {(d.haggle > 0 || d.freeValue > 0) && (
                <div className="text-[10px] text-ink/50 pt-1">
                  {d.haggle > 0 && <Row label="You saved (price)" value={formatTaka(d.haggle)} mono />}
                  {d.freeValue > 0 && <Row label="Free items worth" value={formatTaka(d.freeValue)} mono />}
                </div>
              )}
            </div>

            <p className="pt-3 text-center text-[10px] text-ink/70">
              {settings.receiptFooter || "Thank you for shopping with us! Medaase!"}
            </p>
          </div>
        ) : (
          /* A4 invoice */
          <div className="print-area print-a4 bg-white p-5 sm:p-10 rounded-2xl border border-nv-200 mx-5 lg:mx-0 space-y-5 sm:space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start gap-4 pb-5 border-b border-nv-200">
              <div className="min-w-0">
                <h2 className="font-display text-xl sm:text-2xl font-bold text-ink break-words">{shopName}</h2>
                <p className="text-xs text-ink/60">{settings.businessType}</p>
                <p className="text-xs text-ink/60 mt-1">{settings.address}</p>
                <p className="text-xs text-ink/60">Tel: {settings.phone}</p>
                {settings.vatRegistered && settings.tin && <p className="text-xs text-ink/60">TIN: {settings.tin}</p>}
              </div>
              <div className="sm:text-right">
                <div className="text-lg sm:text-xl font-bold text-ink tracking-wide">{d.back ? "CREDIT NOTE" : settings.vatRegistered ? "TAX INVOICE" : isBn ? "INVOIS" : "INVOICE"}</div>
                <div className="font-mono text-sm font-semibold text-ink">{tNum(activeSale.invoiceNo)}</div>
                <div className="text-xs text-ink/60 mt-1">
                  {activeSale.date} · {activeSale.time}
                </div>
                {d.forNo && <div className="num text-xs font-semibold text-ink mt-1">{isBn ? "Tɔn" : "For"} {tNum(d.forNo)}</div>}
                {d.cancelled && <div className="text-xs font-bold text-ink mt-1">{isBn ? "WƆAGYAE" : "CANCELLED"}</div>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:gap-4 text-xs sm:text-sm">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-ink/50 mb-1">{d.back ? (isBn ? "Otɔfoɔ" : "Customer") : isBn ? "Tua Ma" : "Bill to"}</p>
                <p className="font-bold text-ink break-words">{activeSale.customer}</p>
                {activeSale.customerPhone && <p className="text-xs text-ink/60">{activeSale.customerPhone}</p>}
                {activeSale.tableName && <p className="text-xs text-ink/60">{activeSale.tableName}</p>}
              </div>
              <div className="text-right min-w-0">
                <p className="text-[11px] font-semibold text-ink/50 mb-1">{d.back ? (isBn ? "Sika asan akɔ" : "Given back") : isBn ? "Akatua" : "Payment"}</p>
                <p className="font-bold text-ink">{d.payment}</p>
                {!d.back && !d.cancelled && (
                  <p className={`text-xs font-semibold ${d.due > 0 ? "text-ink" : "text-em-700"}`}>
                    {d.due > 0 ? `${isBn ? "Aka" : "Balance due"} ${formatTaka(d.due)}` : isBn ? "Wɔatua ne nyinaa" : "Paid in full"}
                  </p>
                )}
                {d.by && (
                  <p className="text-xs text-ink/60">
                    {isBn ? "Ɔtɔnni" : "Served by"} {d.by}
                  </p>
                )}
              </div>
            </div>

            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-nv-200 text-ink/55">
                  <th className="py-2 pr-2 font-semibold">{isBn ? "Nnoɔma" : "Item"}</th>
                  <th className="py-2 px-2 font-semibold text-center">{isBn ? "Dodoɔ" : "Qty"}</th>
                  <th className="py-2 px-2 font-semibold text-right">
                    <span className="sm:hidden">{isBn ? "Boɔ" : "Price"}</span>
                    <span className="hidden sm:inline">{isBn ? "Baako Boɔ" : "Unit price"}</span>
                  </th>
                  <th className="py-2 pl-2 font-semibold text-right">{isBn ? "Nyinaa" : "Amount"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nv-100">
                {d.items.map((item, i) => (
                  <tr key={i}>
                    <td className="py-2.5 pr-2 font-medium text-ink break-words">
                      {item.name}
                      {item.note && <div className="text-[11px] text-ink/50">{item.note}</div>}
                      {item.freeQty > 0 && <div className="text-[11px] text-ink/55">+ {tNum(item.freeQty)} free</div>}
                    </td>
                    <td className="py-2.5 px-2 text-center num">{tNum(item.qty)}</td>
                    <td className="py-2.5 px-2 text-right num whitespace-nowrap">
                      {formatTaka(item.price)}
                      {item.listPrice && <div className="text-[11px] text-ink/40">list {formatTaka(item.listPrice)}</div>}
                    </td>
                    <td className="py-2.5 pl-2 text-right num font-semibold whitespace-nowrap">{formatTaka(item.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex justify-end pt-3 border-t border-nv-200">
              <div className="w-full sm:w-72 space-y-1.5 text-xs sm:text-sm">
                <Row label={isBn ? "Nyinaa Nketewa" : "Subtotal"} value={formatTaka(d.subtotal)} mono />
                {d.serviceCharge > 0 && <Row label={isBn ? "Som ka" : "Service charge"} value={formatTaka(d.serviceCharge)} mono />}
                {d.discount > 0 && <Row label={isBn ? "Boɔ So Teɛ" : "Discount"} value={`-${formatTaka(d.discount)}`} mono />}
                {d.pointsUsed > 0 && <Row label="Points" value={`-${formatTaka(d.pointsUsed)}`} mono />}
                <div className="flex justify-between font-bold text-lg text-ink border-t border-nv-200 pt-2">
                  <span>{isBn ? "Ne Nyinaa" : "Total"}</span>
                  <span className="num">{formatTaka(d.grandTotal)}</span>
                </div>
                {d.tax && (
                  <div className="text-xs text-ink/60 space-y-0.5">
                    <Row label={`incl. VAT ${GHANA_TAX_RATES.vat}%`} value={formatTaka(d.tax.vat)} mono />
                    <Row label={`incl. NHIL ${GHANA_TAX_RATES.nhil}%`} value={formatTaka(d.tax.nhil)} mono />
                    <Row label={`incl. GETFund ${GHANA_TAX_RATES.getfund}%`} value={formatTaka(d.tax.getfund)} mono />
                  </div>
                )}
                {d.returned > 0 && <Row label={isBn ? "Asan aba" : "Returned"} value={`-${formatTaka(d.returned)}`} mono />}
                {(!d.back || d.paid > 0) && <Row label={d.back ? (isBn ? "Sika asan akɔ" : "Given back") : isBn ? "Wɔatua" : "Paid"} value={formatTaka(d.paid)} mono />}
                {d.moneyBack > 0 && <Row label={isBn ? "Sika asan akɔ" : "Given back"} value={`-${formatTaka(d.moneyBack)}`} mono />}
                {d.due > 0 && <Row label={d.back ? (isBn ? "Yi firi wo ka mu" : "Off your due") : isBn ? "Aka" : "Balance due"} value={formatTaka(d.due)} mono bold />}
                {d.pointsEarned > 0 && <Row label={d.back ? (isBn ? "Points a wɔayi" : "Points taken back") : isBn ? "Points a woanya" : "Points earned"} value={tNum(d.pointsEarned)} mono />}
              </div>
            </div>
            <p className="text-xs text-ink/50 pt-2">{settings.receiptFooter || "Thank you for your business. Medaase!"}</p>
          </div>
        )}
      </div>

      {/* Send sheet */}
      <PlainSheet open={showShare} isBn={isBn} onClose={() => setShowShare(false)} title={isBn ? "Mane tekiti no" : "Send receipt"}>
        <Field label={isBn ? "Fon" : "Phone"} type="tel" value={sharePhone} onChange={setSharePhone} placeholder="024 412 3456" autoFocus={canType()} />
        <Tap label="WhatsApp" icon={MessageCircle} go onClick={handleWhatsApp} />
        <Tap label="SMS" icon={MessageSquare} go onClick={handleSms} />
        <Tap label="PDF" icon={FileText} note={busy === "share" ? "…" : undefined} go end onClick={() => busy === null && handleSharePdf()} />
      </PlainSheet>

      {returning && canReturn && <ReturnSheet key={activeSale.id} sale={activeSale} isBn={isBn} onClose={() => setReturning(false)} />}

      {/* Pick another receipt */}
      <PlainSheet open={showPicker} isBn={isBn} onClose={() => setShowPicker(false)} title={isBn ? "Tekiti foforɔ" : "Recent receipts"}>
        {recent.map(r => {
          const active = r.id === activeSale.id;
          const back = isReturn(r) || marks.has(r.id);
          return (
            <ListRow
              key={r.id}
              tight
              name={r.customer}
              sub={`${tNum(r.invoiceNo)} · ${whenText(recordTime(r), isBn)}`}
              value={formatTaka(r.grandTotal)}
              valueSub={back ? returnWord(marks.get(r.id), isBn) : r.due > 0 ? `${isBn ? "Aka" : "Owes"} ${formatTaka(r.due)}` : undefined}
              action={<span className="w-[18px] flex-shrink-0 text-em-700">{active ? <Check size={18} aria-hidden /> : null}</span>}
              onClick={() => {
                setCurrentInvoice(r);
                setShowPicker(false);
              }}
            />
          );
        })}
      </PlainSheet>
    </div>
  );
}

function Row({ label, value, bold, mono }: { label: string; value: string; bold?: boolean; mono?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${bold ? "font-bold" : ""}`}>
      <span className="truncate">{label}</span>
      <span className={`flex-shrink-0 ${mono ? "font-mono" : ""}`}>{value}</span>
    </div>
  );
}
