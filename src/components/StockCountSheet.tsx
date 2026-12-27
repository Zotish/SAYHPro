import { useMemo, useState } from "react";
import { ScanBarcode, X } from "lucide-react";
import { useApp, type Product, type StockCount } from "../context/AppContext";
import { inUnit, readScaleCode, scaleNumber } from "../utils/barcodes";
import { matchBarcode } from "../utils/productRecognition";
import { r3 } from "../utils/stock";
import { countResult, offBy, toCount } from "../utils/stockCount";
import { dayText } from "../utils/when";
import BarcodeScanner from "./BarcodeScanner";
import ItemSheet from "./ItemSheet";
import { ListRow } from "./PlainPage";
import PlainSheet, { AmountInput, MainButton, Part, Row, SearchLine, Tap, greenLink, mainButton } from "./SheetKit";

/** The whole shelf counted by hand. It can be left and gone on with; nothing changes until it is finished. */
export default function StockCountSheet({ isBn, onClose }: { isBn: boolean; onClose: () => void }) {
  const { products, stockCounts, startCount, countItem, finishCount, dropCount, formatTaka, tNum } = useApp();
  const going = stockCounts.find(c => !c.doneAt);
  const past = stockCounts.filter(c => c.doneAt);
  const [page, setPage] = useState<"list" | "count" | "result" | "past">(going ? "count" : "list");
  const [pastId, setPastId] = useState("");
  const [query, setQuery] = useState("");
  const [scanning, setScanning] = useState(false);
  /** A scanned code that no item has, while that item is put on the list. */
  const [newCode, setNewCode] = useState<string | null>(null);
  /** What is being typed, as it is typed ("1."), by item. */
  const [typed, setTyped] = useState<Record<number, string>>({});
  /** The item whose number is being typed: what it is off by waits until that is done. */
  const [at, setAt] = useState<number | null>(null);

  const goods = useMemo(() => toCount(products), [products]);
  const items = useMemo(() => toCount(products, going?.category), [products, going?.category]);
  const lineOf = (p: Product) => going?.lines.find(l => l.productId === p.id);
  const nameOf = (p: Pick<Product, "name" | "nameBn">) => (isBn ? p.nameBn : p.name);
  const all = isBn ? "Nnoɔma nyinaa" : "All items";
  const title = isBn ? "Kan akorae" : "Count stock";
  const of = (c: StockCount) => c.category || all;
  const off = (n: number, unit = "") => (n ? `${n < 0 ? "−" : "+"}${tNum(Math.abs(n))}${unit}` : isBn ? "Ɛyɛ pɛ" : "Right");
  const cedis = (n: number) => `${n < 0 ? "−" : n > 0 ? "+" : ""}${formatTaka(Math.abs(n))}`;

  const begin = (category?: string) => {
    startCount(category);
    setTyped({});
    setQuery("");
    setPage("count");
  };

  /** Every scan is one more of it; a pack from the scale counts by its weight. */
  const onScan = (code: string) => {
    const weighed = readScaleCode(code);
    const find = (list: Product[]) => matchBarcode(code, list)?.product ?? (weighed ? list.find(p => scaleNumber(p.scaleNo || "") === weighed.item) : undefined);
    const p = find(items);
    if (!going || !p) {
      const other = find(goods);
      return { ok: false, unknown: !other && !weighed, text: other ? `${nameOf(other)} · ${other.category}` : `${isBn ? "Yɛanhu" : "Not found"} ${code}` };
    }
    const n = r3((lineOf(p)?.counted || 0) + (weighed && !matchBarcode(code, [p]) ? inUnit(weighed.grams, p.unit) : 1));
    setTyped(({ [p.id]: _, ...rest }) => rest);
    countItem(going.id, p.id, n);
    return { ok: true, text: `${nameOf(p)} · ${tNum(n)}` };
  };

  /** What a count found: the same whether it is about to be saved or long done. */
  const result = (c: StockCount, left?: number) => {
    const r = countResult(c.lines);
    return (
      <>
        <Row label={isBn ? "Wɔakan" : "Counted"}>{tNum(c.lines.length)}</Row>
        {left ? <Row label={isBn ? "Wɔnkanee" : "Not counted"}>{`${tNum(left)} · ${isBn ? "ɛnsesa" : "no change"}`}</Row> : null}
        <Row label={isBn ? "Asua" : "Short"}>{cedis(-r.short)}</Row>
        <Row label={isBn ? "Aboro so" : "Over"}>{cedis(r.over)}</Row>
        <Row label={isBn ? "Nsonsonoeɛ" : "Difference"} sum end={!r.off.length}>
          {cedis(r.net)}
        </Row>
        {r.off.length ? <Part>{isBn ? "Deɛ ɛnyɛ pɛ" : "Not the same"}</Part> : null}
        {r.off.map(l => (
          <ListRow key={l.productId} tight name={l.name} sub={`${tNum(l.expected)} → ${tNum(l.counted)}`} value={off(offBy(l))} valueSub={cedis(Math.round(offBy(l) * l.cost * 100) / 100)} />
        ))}
      </>
    );
  };

  if (page === "past") {
    const c = past.find(x => x.id === pastId);
    return (
      <PlainSheet isBn={isBn} page="past" onClose={onClose} onBack={() => setPage("list")} title={c ? `${dayText(Date.parse(c.doneAt!), isBn)} · ${of(c)}` : ""}>
        {c ? result(c) : null}
      </PlainSheet>
    );
  }

  if (going && page === "result") {
    return (
      <PlainSheet
        isBn={isBn}
        page="result"
        onClose={onClose}
        onBack={() => setPage("count")}
        depth={3}
        title={of(going)}
        footer={
          <button
            type="button"
            onClick={() => {
              finishCount(going.id);
              onClose();
            }}
            className={mainButton}
          >
            {isBn ? "Kora" : "Save count"}
          </button>
        }
      >
        {result(going, items.filter(p => !lineOf(p)).length)}
      </PlainSheet>
    );
  }

  if (newCode !== null) {
    return (
      <ItemSheet
        isBn={isBn}
        depth={3}
        start={{ barcode: newCode }}
        onClose={() => {
          setNewCode(null);
          setScanning(true);
        }}
      />
    );
  }

  if (going && page === "count") {
    const q = query.trim().toLowerCase();
    const found = items.filter(p => `${p.name} ${p.nameBn} ${p.sku} ${p.barcode || ""}`.toLowerCase().includes(q));
    const done = items.filter(p => lineOf(p)).length;
    return (
      <>
        <PlainSheet
          isBn={isBn}
          page="count"
          onClose={onClose}
          onBack={() => setPage("list")}
          title={
            <>
              {of(going)}
              <span className="num ml-2 text-[13px] font-normal text-ink/55">
                {tNum(done)} / {tNum(items.length)}
              </span>
            </>
          }
          footer={
            <MainButton isBn={isBn} onClick={() => setPage("result")} need={!going.lines.length && { say: isBn ? "Kan adeɛ baako" : "Count an item first" }}>
              {isBn ? "Wie" : "Finish"}
            </MainButton>
          }
        >
          <div className="sticky top-0 z-10 bg-white flex items-center">
            <div className="flex-1 min-w-0">
              <SearchLine isBn={isBn} value={query} onChange={setQuery} placeholder={isBn ? "Hwehwɛ" : "Search item or SKU"} />
            </div>
            <button type="button" onClick={() => setScanning(true)} aria-label="Scan barcode" className="w-12 self-stretch -mr-3 border-b border-nv-100 flex items-center justify-center text-em-700 cursor-pointer">
              <ScanBarcode size={21} strokeWidth={1.6} />
            </button>
          </div>
          {found.map(p => {
            const line = lineOf(p);
            return (
              <div key={p.id} className="flex items-center border-b border-nv-100 focus-within:border-em-700 text-base sm:text-[15px] text-ink">
                <label className="flex-1 min-w-0 min-h-[58px] flex items-center gap-3 cursor-text">
                  <span className="flex-1 min-w-0">
                    <span className="block truncate leading-5">{nameOf(p)}</span>
                    <span className="num block mt-0.5 text-[13px] leading-[18px] text-ink/55 truncate">{line && at !== p.id ? off(offBy(line)) : p.unit.split("/")[0]}</span>
                  </span>
                  <span onFocus={() => setAt(p.id)} onBlur={() => setAt(null)} className="min-w-16 flex justify-end text-lg">
                    <AmountInput
                      value={typed[p.id] ?? (line ? String(line.counted) : "")}
                      onChange={raw => {
                        setTyped(t => ({ ...t, [p.id]: raw }));
                        countItem(going.id, p.id, raw === "" ? null : Number(raw));
                      }}
                      unit=""
                      decimals={3}
                      placeholder="–"
                      name={nameOf(p)}
                    />
                  </span>
                </label>
                {line ? (
                  <button
                    type="button"
                    onClick={() => {
                      setTyped(({ [p.id]: _, ...rest }) => rest);
                      countItem(going.id, p.id, null);
                    }}
                    aria-label={`${isBn ? "Yi fi hɔ" : "Clear"}: ${nameOf(p)}`}
                    className="w-9 h-11 -mr-2.5 ml-1 flex items-center justify-center text-ink/45 cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                ) : null}
              </div>
            );
          })}
          {found.length ? null : <p className="py-8 text-center text-sm text-ink/55">{isBn ? "Biribiara nni hɔ" : "Nothing found"}</p>}
        </PlainSheet>
        <BarcodeScanner
          open={scanning}
          lang={isBn ? "bn" : "en"}
          onClose={() => setScanning(false)}
          onDetected={onScan}
          onAdd={code => {
            setScanning(false);
            setNewCode(code);
          }}
        />
      </>
    );
  }

  const categories = [...new Set(goods.map(p => p.category))].sort();
  return (
    <PlainSheet isBn={isBn} page="counts" onClose={onClose} title={title}>
      {going ? (
        <>
          <Tap go label={of(going)} note={dayText(Date.parse(going.at), isBn)} value={`${tNum(going.lines.length)} / ${tNum(items.length)}`} onClick={() => setPage("count")} />
          <button type="button" onClick={() => dropCount(going.id)} className={`${greenLink} h-11`}>
            {isBn ? "Gyae kan yi" : "Cancel this count"}
          </button>
        </>
      ) : (
        <>
          <Tap go label={all} value={tNum(goods.length)} onClick={() => begin()} />
          {categories.length > 1 ? categories.map(c => <Tap key={c} go label={c} value={tNum(toCount(goods, c).length)} onClick={() => begin(c)} />) : null}
        </>
      )}
      {past.length ? <Part>{isBn ? "Deɛ atwam" : "Earlier"}</Part> : null}
      {past.map(c => (
        <ListRow
          key={c.id}
          tight
          leads
          name={dayText(Date.parse(c.doneAt!), isBn)}
          sub={`${of(c)} · ${tNum(c.lines.length)}${c.by ? ` · ${c.by}` : ""}`}
          value={cedis(countResult(c.lines).net)}
          onClick={() => {
            setPastId(c.id);
            setPage("past");
          }}
        />
      ))}
    </PlainSheet>
  );
}
