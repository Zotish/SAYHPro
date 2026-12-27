import { useState, type ReactNode } from "react";
import { Camera, ChevronDown, ScanBarcode } from "lucide-react";
import { useApp, type NewProduct, type Product } from "../context/AppContext";
import { samePrice } from "../utils/averageCost";
import { isWeighed, scaleNumber } from "../utils/barcodes";
import { newId } from "../utils/ids";
import { kindName, makeSku } from "../utils/itemImport";
import { canMake, partsCost } from "../utils/parts";
import { smallPhoto } from "../utils/photo";
import { daysToExpiry } from "../utils/stock";
import AddOnPages, { addOnsLine } from "./AddOns";
import BarcodeScanner from "./BarcodeScanner";
import BatchFields, { NO_BATCH, batchNeed, batchOf, batchText } from "./BatchFields";
import ItemHistory from "./ItemHistory";
import { MakePage, PartsPage, asParts, asTyped, type TypedPart } from "./ItemParts";
import PlainSheet, { BareInput, Field, MainButton, Part, Row, Stepper, Tap, Words, canType, greenLink, mainButton, rawAmount, type Need } from "./SheetKit";

const UNITS = ["pcs", "pack", "box", "carton", "bottle", "can", "tin", "sachet", "bag", "pair", "dozen", "kg", "g", "litre", "ml", "metre", "yard", "strip"];
const SIZES = ["S", "M", "L", "XL", "XXL", "38", "39", "40", "41", "42", "43", "44", "45"];
const COLOURS = ["Black", "White", "Red", "Blue", "Green", "Yellow", "Brown", "Grey", "Pink"];

const same = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Words to tap, several at once, and a place to type one that is not there. */
function PickWords({ label, other, known, value, onChange }: { label: string; other: string; known: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const [typed, setTyped] = useState("");
  const add = (text: string) => {
    const fresh = text.split(",").map(t => t.trim()).filter(t => t && !value.some(v => same(v) === same(t)));
    if (fresh.length) onChange([...value, ...fresh]);
    setTyped("");
  };
  return (
    <>
      <div className="flex items-center justify-between gap-4 pt-3.5 pb-2 text-[13px] text-ink/55">
        <span>{label}</span>
        <span className="flex-1" onKeyDown={e => e.key === "Enter" && add(typed)} onBlur={() => add(typed)}>
          <BareInput value={typed} onChange={t => (t.endsWith(",") ? add(t) : setTyped(t))} name={other} className="w-full text-right" />
        </span>
      </div>
      <div className="flex gap-1.5 -mx-5 px-5 overflow-x-auto no-scrollbar">
        {[...value.filter(v => !known.includes(v)), ...known].map(w => {
          const on = value.includes(w);
          return (
            <button
              key={w}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter(v => v !== w) : [...value, w])}
              className={`h-[34px] min-w-[42px] px-3 rounded-full border text-[13px] whitespace-nowrap flex-shrink-0 cursor-pointer ${on ? "border-ink text-ink font-medium" : "border-nv-200 text-ink/70"}`}
            >
              {w}
            </button>
          );
        })}
      </div>
    </>
  );
}

interface ItemSheetProps {
  isBn: boolean;
  /** The item to change. Without one this is a new item. */
  item?: Product;
  /** What is known of a new item: a name that was typed, a code that was scanned, a photo, how many there are. */
  start?: { name?: string; barcode?: string; image?: string; stock?: string };
  /** The goods come in with a purchase, so none are in stock yet: what is typed is how many came. */
  bought?: boolean;
  /** How often "back" can be pressed while it is open. More than once when another popup is behind it. */
  depth?: number;
  onClose: () => void;
  /** The new items, and how many of each were typed. */
  onAdded?: (items: Product[], counts: number[]) => void;
  /** Opens the way to change how many there are. */
  onAdjust?: (item: Product) => void;
}

/** One item: its name, prices and stock. Sizes and colours are items of their own that share a name. */
export default function ItemSheet({ isBn, item, start = {}, bought = false, depth = 1, onClose, onAdded, onAdjust }: ItemSheetProps) {
  const { products, addProducts, deleteProduct, adjustStock, batches, addOnSets, formatTaka, tNum } = useApp();
  const family = item?.group ? products.filter(p => p.group === item.group) : [];

  const [type, setType] = useState<"goods" | "service">(item?.type || "goods");
  const [name, setName] = useState(item ? item.groupName || item.name : start.name || "");
  const [sell, setSell] = useState(rawAmount(item?.sellPrice || 0));
  /** Until something is typed the box follows the item: making some of it changes what one costs. */
  const [typedBuy, setBuy] = useState<string | null>(null);
  const buy = typedBuy ?? rawAmount(item?.buyPrice || 0);
  const [stock, setStock] = useState(start.stock || "");
  const [unit, setUnit] = useState(item?.unit || "pcs");
  const [category, setCategory] = useState(item?.category || "");
  const [barcode, setBarcode] = useState(item?.barcode || start.barcode || "");
  const [image, setImage] = useState(item?.image || start.image || "");
  const [size, setSize] = useState(item?.size || "");
  const [colour, setColour] = useState(item?.colour || "");
  const [batch, setBatch] = useState(NO_BATCH);
  const [min, setMin] = useState(item ? String(item.min) : "");
  const [packSize, setPackSize] = useState(item?.packSize ? String(item.packSize) : "");
  const [sku, setSku] = useState(item?.sku || "");
  const [parts, setParts] = useState<TypedPart[]>(() => asTyped(item?.parts));
  const [addOns, setAddOns] = useState<string[]>(item?.addOns || []);
  const [scaleNo, setScaleNo] = useState(item?.scaleNo || "");
  /** What is changed here is changed on every size and colour. */
  const [all, setAll] = useState(() => family.every(p => p.sellPrice === item!.sellPrice && samePrice(p.buyPrice, item!.buyPrice)));

  const [sizes, setSizes] = useState<string[]>([]);
  const [colours, setColours] = useState<string[]>([]);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [codes, setCodes] = useState<Record<string, string>>({});

  const [page, setPage] = useState<"main" | "kinds" | "parts" | "add-ons" | "history" | "make">("main");
  const [picking, setPicking] = useState<"unit" | "category" | null>(null);
  /** Which code is being scanned: "" is the item's own. */
  const [scanning, setScanning] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [removing, setRemoving] = useState(false);

  // The box shows pesewas. An untouched cost keeps its own decimals: it is worked out over all that was bought
  // Goods made here cost what their parts cost, unless something else is typed
  const madeFor = partsCost(asParts(parts), products);
  const cost = item && samePrice(Number(buy) || 0, item.buyPrice) ? item.buyPrice : Number(buy) || madeFor;
  const service = type === "service";
  const base = name.trim();
  const owned = new Set(products.filter(p => p.id !== item?.id).map(p => same(p.name)));
  const kinds = (sizes.length ? sizes : [""])
    .flatMap(s => (colours.length ? colours : [""]).map(c => ({ size: s, colour: c, label: [s, c].filter(Boolean).join(" · ") })))
    .filter(k => k.label && !family.some(p => same(p.size || "") === same(k.size) && same(p.colour || "") === same(k.colour)))
    .map(k => ({ ...k, name: kindName(base, k.size, k.colour) }));
  const many = !service && kinds.length > 0;
  /** Of each size there are only a few, so "low" starts later. */
  const lowAt = many || item?.group ? 1 : 5;

  const fullName = kindName(base, size.trim(), colour.trim());
  const codeOwner = (code: string) => (code ? products.find(p => p.id !== item?.id && p.barcode === code) : undefined);
  const codeTaken = codeOwner(barcode.trim());
  const weighed = !service && isWeighed(unit);
  const scaleTaken = weighed && scaleNumber(scaleNo) ? products.find(p => p.id !== item?.id && scaleNumber(p.scaleNo || "") === scaleNumber(scaleNo)) : undefined;
  const twice = !!base && ((!!item || !many) && owned.has(same(fullName)) || kinds.some(k => owned.has(same(k.name))));
  const already = (p: Product) => (isBn ? `Ɛwɔ ${p.name} so dada` : `Already on ${p.name}`);
  const listed = isBn ? "Din yi wɔ hɔ dada" : "This name is already on the list";
  const kindTaken = kinds.map(k => codeOwner(codes[k.label])).find(Boolean);
  const need: Need =
    !base ? (isBn ? "Din" : "Name")
    : twice ? { say: listed, at: isBn ? "Din" : "Name" }
    : !(Number(sell) > 0) ? (isBn ? "Tɔn boɔ" : "Selling price")
    : codeTaken ? { say: already(codeTaken), at: "Barcode" }
    : scaleTaken ? { say: already(scaleTaken), at: isBn ? "Nsenia nɔma" : "Scale number" }
    : kindTaken ? { say: already(kindTaken) }
    : batchNeed(batch, isBn);

  // What was changed that the other sizes and colours have as well
  const shared: Partial<Product> = item
    ? Object.fromEntries(
        Object.entries({
          sellPrice: Number(sell) || 0,
          buyPrice: cost,
          unit,
          min: min === "" ? lowAt : Number(min),
          packSize: Number(packSize) > 1 ? Number(packSize) : undefined,
        }).filter(([k, v]) => v !== item[k as keyof Product])
      )
    : {};
  const askAll = family.length > 1 && Object.keys(shared).length > 0;

  const skus = () => {
    const used = new Set(products.filter(p => p.id !== item?.id).map(p => same(p.sku)));
    let n = products.length + 1;
    return (kind = "") => {
      const tail = kind ? `-${kind.replace(/[^a-z0-9]+/gi, "-").toUpperCase()}` : "";
      let code = sku.trim() ? sku.trim() + tail : "";
      while (!code || used.has(same(code))) code = makeSku(category || (service ? "Services" : "General"), n++) + tail;
      used.add(same(code));
      return code;
    };
  };

  const save = () => {
    if (need) return;
    const nextSku = skus();
    const facts = {
      category: category || (service ? "Services" : "General"),
      sellPrice: Number(sell),
      buyPrice: cost,
      min: service ? 0 : min === "" ? lowAt : Number(min),
      unit: service ? (item && item.type === "service" ? item.unit : "job") : unit,
      type,
      packSize: !service && Number(packSize) > 1 ? Number(packSize) : undefined,
      image: image || undefined,
      parts: !service && asParts(parts).length ? asParts(parts) : undefined,
      addOns: addOns.length ? addOns : undefined,
      scaleNo: (weighed && scaleNumber(scaleNo)) || undefined,
    };
    const { batchNo, expiry } = service ? { batchNo: undefined, expiry: undefined } : batchOf(batch);
    const typed = many ? kinds.map(k => Number(counts[k.label]) || 0) : [service ? 0 : Number(stock) || 0];
    const group = item?.group || (many ? `G-${newId()}` : undefined);
    const fresh: NewProduct[] = (many ? kinds : item ? [] : [{ size: "", colour: "", label: "", name: base }]).map((k, i) => ({
      ...facts,
      name: k.name,
      nameBn: k.name,
      sku: nextSku(k.label),
      stock: bought ? 0 : typed[i],
      barcode: (k.label ? codes[k.label] : barcode.trim()) || undefined,
      ...(k.label ? { group, groupName: base, size: k.size || undefined, colour: k.colour || undefined } : {}),
      ...(bought ? {} : { batchNo, expiry }),
    }));
    if (!item) {
      const added = addProducts(fresh);
      onAdded?.(added, typed);
      return onClose();
    }
    const own: Partial<Product> = {
      ...facts,
      name: fullName,
      nameBn: item.nameBn === item.name || fullName !== item.name ? fullName : item.nameBn,
      sku: sku.trim() || item.sku,
      barcode: barcode.trim() || undefined,
      ...(group ? { group, groupName: base, size: size.trim() || undefined, colour: colour.trim() || undefined } : {}),
    };
    addProducts(fresh, [
      { id: item.id, change: own },
      ...family
        .filter(p => p.id !== item.id)
        .map(p => {
          const full = kindName(base, p.size, p.colour);
          return { id: p.id, change: { groupName: base, name: full, nameBn: full, category: facts.category, ...(all ? shared : {}) } };
        }),
    ]);
    onClose();
  };

  const scan = (which: string, code: string): ReactNode => (
    <button
      type="button"
      onClick={() => setScanning(which)}
      aria-label={`${isBn ? "Scan barcode" : "Scan barcode"}${which ? `: ${which}` : ""}`}
      className={`w-9 h-9 -mr-2 flex items-center justify-center flex-shrink-0 cursor-pointer ${code || !which ? "text-em-700" : "text-ink/35"}`}
    >
      <ScanBarcode size={20} strokeWidth={1.6} />
    </button>
  );
  const problem = (text: ReactNode) => <p className="num py-2 text-[13px] text-ink border-b border-nv-100">{text}</p>;
  const units = many ? kinds.reduce((sum, k) => sum + (Number(counts[k.label]) || 0), 0) : 0;
  const own = item ? batches.filter(b => b.productId === item.id && b.qty > 0) : [];
  const stockLabel = bought ? (isBn ? "Dodoɔ a aba" : "How many came") : isBn ? "Akorae seesei" : "In stock";

  const toMain = () => setPage("main");
  if (page === "parts") return <PartsPage isBn={isBn} depth={depth + 1} itemId={item?.id} value={parts} onChange={setParts} onBack={toMain} onClose={onClose} />;
  if (page === "add-ons") return <AddOnPages isBn={isBn} depth={depth + 1} value={addOns} onChange={setAddOns} onBack={toMain} onClose={onClose} />;
  if (item && page === "history") return <ItemHistory item={item} isBn={isBn} depth={depth + 1} onBack={toMain} onClose={onClose} />;
  if (item && page === "make") return <MakePage item={item} isBn={isBn} depth={depth + 1} onBack={toMain} onClose={onClose} />;
  if (page === "kinds") {
    return (
      <>
        <PlainSheet
          isBn={isBn}
          onClose={onClose}
          onBack={() => setPage("main")}
          depth={depth + 1}
          title={isBn ? "Kɛseɛ, kɔla" : "Sizes, colours"}
          footer={
            <button type="button" onClick={() => setPage("main")} className={mainButton}>
              {isBn ? "Ɛyɛ" : "Done"}
            </button>
          }
        >
          <PickWords label={isBn ? "Kɛseɛ" : "Sizes"} other={isBn ? "Foforɔ" : "Other size"} known={SIZES} value={sizes} onChange={setSizes} />
          <PickWords label={isBn ? "Kɔla" : "Colours"} other={isBn ? "Foforɔ" : "Other colour"} known={COLOURS} value={colours} onChange={setColours} />
          {many ? <Part>{stockLabel}</Part> : null}
          {kinds.map((k, i) => (
            <div key={k.label} className={`flex items-center gap-3 min-h-[47px] border-b text-base sm:text-[15px] text-ink ${i === kinds.length - 1 ? "border-transparent" : "border-nv-100"}`}>
              <span className="flex-1 min-w-0 truncate">{k.label}</span>
              {codeOwner(codes[k.label]) ? <span className="text-[13px]">{isBn ? "Barcode wɔ hɔ dada" : "Barcode in use"}</span> : null}
              {scan(k.label, codes[k.label])}
              <Stepper value={counts[k.label] || "0"} onChange={v => setCounts(c => ({ ...c, [k.label]: v }))} name={k.label} decimals={3} />
            </div>
          ))}
        </PlainSheet>
        {scanner()}
      </>
    );
  }

  function scanner() {
    return (
      <BarcodeScanner
        open={scanning !== null}
        lang={isBn ? "bn" : "en"}
        onClose={() => setScanning(null)}
        onDetected={code => {
          if (scanning) setCodes(c => ({ ...c, [scanning]: code }));
          else setBarcode(code);
          setScanning(null);
          return { ok: true, text: code };
        }}
      />
    );
  }

  const addOnsRow = (
    <Row label="Add-ons" onClick={() => setPage("add-ons")}>
      {addOnsLine(addOns, addOnSets)}
    </Row>
  );

  const list = (title: string, value: string, words: string[], set: (v: string) => void) => ({
    title,
    value,
    items: [...new Set(words.filter(Boolean))].map(w => ({ id: w, label: w })),
    onPick: (v: string) => {
      set(v);
      setPicking(null);
    },
    onNew: (v: string) => {
      set(v);
      setPicking(null);
    },
  });

  return (
    <>
      <PlainSheet
        isBn={isBn}
        onClose={onClose}
        depth={depth}
        title={item ? item.name : isBn ? "Adeɛ foforɔ" : "New product"}
        footer={
          <MainButton isBn={isBn} onClick={save} need={need}>
            {isBn ? "Kora" : "Save"}
          </MainButton>
        }
        list={
          picking === "unit"
            ? list("Unit", unit, [unit, ...UNITS], setUnit)
            : picking === "category"
            ? list(isBn ? "Nkyekyɛmu" : "Category", category, products.filter(p => (p.type === "service") === service).map(p => p.category).sort(), setCategory)
            : null
        }
        onPickClose={() => setPicking(null)}
      >
        {!item && !bought ? (
          <Words
            value={type}
            onChange={setType}
            items={[
              { id: "goods", label: isBn ? "Nnoɔma" : "Goods" },
              { id: "service", label: isBn ? "Adwuma" : "Service" },
            ]}
          />
        ) : null}
        <Field
          label={isBn ? "Din" : "Name"}
          value={name}
          onChange={setName}
          autoFocus={!item && !start.name && canType()}
          placeholder={service ? (isBn ? "Ntoma pam" : "Haircut") : "Milo 400g"}
          after={
            <label className="-ml-1 flex-shrink-0 cursor-pointer text-em-700" title={isBn ? "Fa mfonini ka ho" : "Add photo"}>
              {image && /^(data:|\/|https?:)/.test(image) ? <img src={image} alt="" className="w-8 h-8 rounded-lg object-contain border border-nv-200" /> : <Camera size={20} strokeWidth={1.6} aria-hidden />}
              <input
                type="file"
                accept="image/*"
                aria-label={isBn ? "Fa mfonini ka ho" : "Add photo"}
                className="sr-only"
                onChange={async e => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) setImage((await smallPhoto(file)) || image);
                }}
              />
            </label>
          }
        />
        {twice ? problem(listed) : null}
        {item?.group ? (
          <>
            <Field label={isBn ? "Kɛseɛ" : "Size"} value={size} onChange={setSize} />
            <Field label={isBn ? "Kɔla" : "Colour"} value={colour} onChange={setColour} />
          </>
        ) : null}
        <Field label={isBn ? "Tɔn boɔ" : "Selling price"} value={sell} onChange={setSell} money />
        <Field label={service ? (isBn ? "Ka" : "Your cost") : isBn ? "Tɔ boɔ" : "Buying price"} value={buy} onChange={setBuy} money placeholder={rawAmount(madeFor) || undefined} />
        {service ? null : item ? (
          <Row label={stockLabel} onClick={onAdjust ? () => onAdjust(item) : undefined}>
            {tNum(item.stock)} {unit}
          </Row>
        ) : many ? (
          <Row label={stockLabel} onClick={() => setPage("kinds")}>
            {tNum(units)}
          </Row>
        ) : (
          <Field
            label={stockLabel}
            value={stock}
            onChange={setStock}
            count
            after={
              <button type="button" onClick={() => setPicking("unit")} aria-label="Unit" className="-ml-2 flex items-center gap-0.5 h-9 text-ink/55 cursor-pointer flex-shrink-0">
                {unit} <ChevronDown size={15} />
              </button>
            }
          />
        )}
        {item?.parts?.length ? (
          <Row label={isBn ? "Yɛ" : "Make"} onClick={() => setPage("make")}>
            {isBn ? "kɔsi" : "up to"} {tNum(canMake(item.parts, products))}
          </Row>
        ) : null}
        {service || (many && !item) ? null : (
          <>
            <Field label="Barcode" value={barcode} onChange={setBarcode} type="tel" after={scan("", barcode)} />
            {codeTaken ? problem(already(codeTaken)) : null}
          </>
        )}
        <Row label={isBn ? "Nkyekyɛmu" : "Category"} onClick={() => setPicking("category")}>
          {category || <span className="text-ink/35">{isBn ? "Paw" : "Choose"}</span>}
        </Row>
        {service ? (
          addOnsRow
        ) : (
          <>
            <Row label={isBn ? "Kɛseɛ, kɔla" : "Sizes, colours"} onClick={() => setPage("kinds")}>
              {many ? tNum(kinds.length) : family.length > 1 ? tNum(family.length) : ""}
            </Row>
            {item || bought ? null : <BatchFields value={batch} onChange={setBatch} isBn={isBn} />}
            {item ? <Row label={isBn ? "Abakɔsɛm" : "History"} onClick={() => setPage("history")} /> : null}
            {more ? (
              <>
                <Field label={isBn ? "Kɔkɔbɔ wɔ" : "Low stock at"} value={min} onChange={setMin} count placeholder={String(lowAt)} />
                <Field label={isBn ? "Bɔkiso mu dodoɔ" : "Units in a pack"} value={packSize} onChange={setPackSize} count />
                {item || many ? (
                  <Row label="Unit" onClick={() => setPicking("unit")}>
                    {unit}
                  </Row>
                ) : null}
                <Field label="SKU" value={sku} onChange={setSku} placeholder={isBn ? "Ɛyɛ ne ho" : "Automatic"} />
                {weighed ? <Field label={isBn ? "Nsenia nɔma" : "Scale number"} value={scaleNo} onChange={v => setScaleNo(v.replace(/\D/g, "").slice(0, 5))} type="tel" placeholder="00042" /> : null}
                {scaleTaken ? problem(already(scaleTaken)) : null}
                <Row label={isBn ? "Deɛ ɛkɔ mu" : "Made of"} onClick={() => setPage("parts")}>
                  {asParts(parts).length ? `${tNum(asParts(parts).length)} · ${formatTaka(madeFor)}` : ""}
                </Row>
                {addOnsRow}
              </>
            ) : (
              <Row label={isBn ? "Pii" : "More"} onClick={() => setMore(true)} end={!own.length && !askAll && !item} />
            )}
          </>
        )}
        {askAll ? <Tap tick on={all} onClick={() => setAll(!all)} label={isBn ? `Sesa ne nyinaa (${tNum(family.length)})` : `Change all ${tNum(family.length)}`} /> : null}
        {own.length ? (
          <>
            <Part>{isBn ? "Batch" : "Batches"}</Part>
            {own.map(b => {
              const gone = daysToExpiry(b.expiry, Date.now()) < 0;
              return (
                <Row key={b.id} item label={batchText(b)}>
                  {gone ? (
                    <button type="button" onClick={() => adjustStock(b.productId, -b.qty, "Expired", { id: b.id })} className={greenLink}>
                      {isBn ? `Yi ${tNum(b.qty)} a asɛe` : `Take out ${tNum(b.qty)} expired`}
                    </button>
                  ) : (
                    tNum(b.qty)
                  )}
                </Row>
              );
            })}
          </>
        ) : null}
        {item ? (
          <button
            type="button"
            onClick={() => {
              if (!removing) return setRemoving(true);
              deleteProduct(item.id);
              onClose();
            }}
            className={`block mt-3 py-1.5 text-sm cursor-pointer ${removing ? "text-ink font-medium" : "text-ink/55"}`}
          >
            {removing ? (isBn ? "Tap bio na yi no" : `Tap again to remove${item.stock > 0 && !service ? ` (${formatTaka(item.stock * item.buyPrice)} of stock)` : ""}`) : isBn ? "Yi adeɛ yi" : "Remove item"}
          </button>
        ) : null}
      </PlainSheet>
      {scanner()}
    </>
  );
}
