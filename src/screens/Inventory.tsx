import { useState } from "react";
import { ChevronDown, Search, Download, FileUp, X, Plus, Minus, PackagePlus } from "lucide-react";
import { useApp, Product } from "../context/AppContext";
import { useBack, useKept } from "../context/Trail";
import AddStockSheet from "../components/AddStockSheet";
import { NO_BATCH, batchFits, batchOf, batchText } from "../components/BatchFields";
import ImportItemsSheet from "../components/ImportItemsSheet";
import ItemSheet from "../components/ItemSheet";
import RestockSheet from "../components/RestockSheet";
import ProductThumb from "../components/ProductThumb";
import DonutBreakdown from "../components/DonutBreakdown";
import TitleBar, { BarAdd, BarIcon } from "../components/TitleBar";
import { toast } from "../components/Toast";
import { exportItems } from "../utils/itemImport";
import { downloadBlob } from "../utils/pdf";
import { daysToExpiry, inSellingOrder, r3, stockStatus, typeExpiry } from "../utils/stock";

/** Batches with a date this near are listed apart. */
const SOON_DAYS = 60;

interface InventoryProps {
  lang: "en" | "bn";
  onBack?: () => void;
}

export default function Inventory({ lang, onBack }: InventoryProps) {
  const { products, batches, adjustStock, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [search, setSearch] = useKept("stock.search", "");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [adjustType, setAdjustType] = useState<"in" | "damage" | "return">("in");
  const [adjustQty, setAdjustQty] = useState("");
  const [adjustReason, setAdjustReason] = useState("");

  // Restock — add quantity to an existing product (AddStockSheet).
  // Reuses adjustStock rather than duplicating the adjustment logic.
  // undefined = closed, null = open on the item picker, number = open for that item
  const [addStockFor, setAddStockFor] = useState<number | null | undefined>(undefined);

  // The Restock button's sheet: pick the item, see the stock level, save a delivery as a purchase (no camera)
  const [restockOpen, setRestockOpen] = useState(false);

  /** The item being changed, or what is known of a new one. */
  const [itemSheet, setItemSheet] = useState<{ id?: number; start?: { name?: string; barcode?: string; image?: string } } | null>(null);
  const [importing, setImporting] = useState(false);
  const openItem = products.find(p => p.id === itemSheet?.id);
  useBack(selectedProduct ? 1 : 0, () => setSelectedProduct(null));

  // More goods may come in with a batch number and date; those that go out come from one
  const [adjustBatch, setAdjustBatch] = useState(NO_BATCH);
  const [fromBatch, setFromBatch] = useState("");
  const openAdjust = (p: Product) => {
    setSelectedProduct(p);
    setAdjustType("in");
    setAdjustQty("10");
    setAdjustBatch(NO_BATCH);
    setFromBatch("");
  };

  const totalValue = products.reduce((s, i) => s + i.sellPrice * i.stock, 0);
  const lowItems = products.filter(i => i.status === "low-stock" || i.status === "out-of-stock");

  const goods = products.filter(p => p.type !== "service");
  const countBy = (status: Product["status"]) => goods.filter(p => p.status === status).length;
  const [statusFilter, setStatusFilter] = useKept<"all" | "in-stock" | "low-stock" | "out-of-stock">("stock.filter", "all");

  // Quantity per category, largest first (drawn as simple aligned bars)
  const categoryStockData = Array.from(new Set(goods.map(p => p.category)))
    .map(cat => ({ name: cat, value: goods.filter(p => p.category === cat).reduce((s, p) => s + p.stock, 0) }))
    .sort((a, b) => b.value - a.value);
  const categoryOrder = categoryStockData.map(c => c.name).sort();
  const totalUnits = categoryStockData.reduce((s, c) => s + c.value, 0);

  const q = search.toLowerCase();
  const filtered = products.filter(p =>
    (statusFilter === "all" || (p.type !== "service" && p.status === statusFilter)) &&
    (p.name.toLowerCase().includes(q) || p.nameBn.includes(search) || p.sku.toLowerCase().includes(q))
  );

  const qty = (n: number) => tNum(Math.round(n * 10) / 10);
  const STATUS_META = {
    "in-stock": { label: "In stock", labelBn: "Ɛwɔ hɔ", dot: "bg-em-600", text: "text-em-800", chip: "bg-em-50 text-em-800" },
    "low-stock": { label: "Low", labelBn: "Ɛso aba fam", dot: "bg-em-300", text: "text-ink", chip: "bg-em-50 text-ink" },
    "out-of-stock": { label: "Out", labelBn: "Asa", dot: "bg-ink", text: "text-ink", chip: "bg-nv-100 text-ink font-semibold" },
  } as const;

  const handleAdjustStockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct || !adjustQty || Number(adjustQty) <= 0) return;

    const delta = adjustType === "in" ? Number(adjustQty) : -Number(adjustQty);
    const reasonText = adjustReason || (adjustType === "in" ? "Manual Stock Addition" : "Damage / Wastage Write-off");

    if (adjustType === "in" && !batchFits(adjustBatch)) return;
    const { batchNo, expiry } = batchOf(adjustBatch);

    adjustStock(selectedProduct.id, delta, reasonText, adjustType === "in" ? { no: batchNo, expiry } : { id: fromBatch || undefined });
    setSelectedProduct(null);
    setAdjustQty("");
    setAdjustReason("");
  };

  const handleExportCSV = () => {
    downloadBlob(new Blob([exportItems(products)], { type: "text/csv;charset=utf-8" }), `HAID_Stock_${new Date().toISOString().slice(0, 10)}.csv`);
    toast({ type: "success", title: isBn ? "Wɔde CSV akɔ" : "CSV downloaded" });
  };

  // Goods with a date on them that is near or past, first the ones to look at first
  const now = Date.now();
  const datedSoon = batches
    .filter(b => b.qty > 0 && daysToExpiry(b.expiry, now) <= SOON_DAYS)
    .flatMap(b => {
      const item = products.find(p => p.id === b.productId);
      return item ? [{ ...b, item, days: daysToExpiry(b.expiry, now) }] : [];
    })
    .sort((a, b) => a.days - b.days);
  const itemBatches = selectedProduct ? inSellingOrder(batches.filter(b => b.productId === selectedProduct.id && b.qty > 0), now) : [];

  // The sizes and colours of one item stand under one line, opened with a tap
  const [openGroups, setOpenGroups] = useKept<string[]>("stock.groups", []);
  const lines: Array<{ key: string; items: Product[] }> = [];
  const lineOf = new Map<string, number>();
  filtered.forEach(p => {
    const at = p.group ? lineOf.get(p.group) : undefined;
    if (at !== undefined) return lines[at].items.push(p);
    if (p.group) lineOf.set(p.group, lines.length);
    lines.push({ key: p.group || String(p.id), items: [p] });
  });
  const kindOf = (p: Product) => [p.size, p.colour].filter(Boolean).join(" · ") || (isBn ? p.nameBn : p.name);
  const groupFacts = (items: Product[]) => {
    const stock = r3(items.reduce((sum, p) => sum + p.stock, 0));
    const prices = items.map(p => p.sellPrice);
    const [low, high] = [Math.min(...prices), Math.max(...prices)];
    const worst = items.every(p => p.stock <= 0) ? "out-of-stock" : items.some(p => stockStatus(p.stock, p.min) !== "in-stock") ? "low-stock" : "in-stock";
    const only = (part: "size" | "colour") => items.every(p => (part === "size" ? p.size && !p.colour : p.colour && !p.size));
    return {
      name: items[0].groupName || items[0].name,
      stock,
      meta: STATUS_META[worst],
      price: low === high ? formatTaka(low) : `${formatTaka(low)}–${tNum(high)}`,
      value: items.reduce((sum, p) => sum + p.sellPrice * p.stock, 0),
      kinds: `${tNum(items.length)} ${only("size") ? (isBn ? "kɛseɛ" : "sizes") : only("colour") ? (isBn ? "kɔla" : "colours") : isBn ? "ahodoɔ" : "kinds"}`,
      open: !!search.trim() || openGroups.includes(items[0].group!),
      toggle: () => setOpenGroups(g => (g.includes(items[0].group!) ? g.filter(x => x !== items[0].group) : [...g, items[0].group!])),
    };
  };

  /** One item on a phone. `inside` is one size or colour, under the item's own line. */
  const phoneRow = (p: Product, inside = false) => {
    const m = p.type === "service" ? null : STATUS_META[p.status as keyof typeof STATUS_META];
    return (
      <div key={p.id} className={`pr-3.5 flex items-center gap-3 ${inside ? "pl-[74px] py-2 bg-nv-50/60" : "pl-3.5 py-3"}`}>
        <button onClick={() => setItemSheet({ id: p.id })} className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer">
          {inside ? null : (
            <ProductThumb
              src={p.image}
              alt={p.name}
              className="w-12 h-12 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
              sizeClass="text-2xl"
            />
          )}
          <span className="block flex-1 min-w-0">
            <span className={`block text-sm text-ink truncate ${inside ? "" : "font-bold"}`}>{inside ? kindOf(p) : isBn ? p.nameBn : p.name}</span>
            <span className="flex items-center gap-1.5 mt-1 text-[11px] text-ink/60 min-w-0">
              {m ? <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${m.dot}`} /> : null}
              <span className={`num font-semibold flex-shrink-0 ${m ? m.text : "text-ink/70"}`}>
                {p.type === "service" ? (isBn ? "Adwuma" : "Service") : `${qty(p.stock)} ${isBn ? "aka" : "left"}`}
              </span>
              <span className="flex-shrink-0">·</span>
              <span className="num flex-shrink-0">{formatTaka(p.sellPrice)}</span>
              {inside ? null : (
                <>
                  <span className="flex-shrink-0">·</span>
                  <span className="truncate">{p.category}</span>
                </>
              )}
            </span>
          </span>
        </button>
        <div className="flex flex-col items-end gap-1 flex-shrink-0">
          {inside ? null : <span className="num text-sm font-bold text-ink">{formatTaka(Math.round(p.sellPrice * p.stock))}</span>}
          {p.type === "service" ? null : (
            <button onClick={() => openAdjust(p)} className="h-7 px-2.5 bg-nv-100 active:bg-nv-200 text-ink rounded-lg text-[11px] font-semibold cursor-pointer">
              {isBn ? "Siesie" : "Adjust"}
            </button>
          )}
        </div>
      </div>
    );
  };

  /** The same on a computer. */
  const tableRow = (p: Product, inside = false) => (
    <tr key={p.id} className={`hover:bg-nv-50 transition-fast ${inside ? "bg-nv-50/60" : ""}`}>
      <td className="px-4 py-3">
        <button onClick={() => setItemSheet({ id: p.id })} className={`flex items-center gap-3 text-left cursor-pointer ${inside ? "pl-14" : ""}`}>
          {inside ? null : (
            <ProductThumb
              src={p.image}
              alt={p.name}
              className="w-11 h-11 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
              sizeClass="text-2xl"
            />
          )}
          <span className="block">
            <span className={`block text-ink ${inside ? "" : "font-bold"}`}>{inside ? kindOf(p) : isBn ? p.nameBn : p.name}</span>
            <span className="block text-[10px] text-ink font-mono">{p.sku}</span>
          </span>
        </button>
      </td>
      <td className="px-4 py-3 text-xs text-ink">{inside ? "" : p.category}</td>
      <td className="px-4 py-3">
        {p.type === "service" ? (
          <span className="text-xs font-semibold text-ink/60">{isBn ? "Adwuma" : "Service"}</span>
        ) : (
          <span className="num font-bold text-sm text-ink">
            {tNum(p.stock)} {p.unit.split("/")[0]}
          </span>
        )}
      </td>
      <td className="px-4 py-3 num text-ink">{formatTaka(p.sellPrice)}</td>
      <td className="px-4 py-3 num font-bold text-ink">{formatTaka(p.sellPrice * p.stock)}</td>
      <td className="px-4 py-3 text-right">
        {p.type === "service" ? null : (
          <button onClick={() => openAdjust(p)} className="px-3 py-1.5 bg-nv-100 hover:bg-em-100 text-ink hover:text-ink rounded-lg text-xs font-semibold transition-fast">
            {isBn ? "Siesie Nnoɔma Dodoɔ" : "Adjust Stock"}
          </button>
        )}
      </td>
    </tr>
  );

  return (
    <div className="p-3 sm:p-6 space-y-3 sm:space-y-5 pb-6 lg:pb-8">
      <TitleBar>
        <BarIcon icon={Download} label={isBn ? "Export" : "Export CSV"} onClick={handleExportCSV} />
        <BarAdd
          items={[
            { icon: PackagePlus, label: isBn ? "San fa ka ho" : "Restock", onClick: () => setRestockOpen(true) },
            { icon: Plus, label: isBn ? "Adeɛ foforɔ" : "New product", onClick: () => setAddStockFor(null) },
            { icon: FileUp, label: isBn ? "Fa firi fael mu" : "Import", onClick: () => setImporting(true) },
          ]}
        />
      </TitleBar>
      <div className="hidden lg:flex items-center justify-end gap-2">
        <button
          onClick={() => setRestockOpen(true)}
          className="h-9 px-4 flex items-center justify-center gap-1.5 bg-em-700 hover:bg-em-800 active:bg-em-900 text-white rounded-xl text-sm font-bold shadow-xs transition-fast cursor-pointer whitespace-nowrap order-3"
        >
          <PackagePlus size={17} /> {isBn ? "San fa ka ho" : "Restock"}
        </button>
        <button
          onClick={() => setAddStockFor(null)}
          className="h-9 px-4 flex items-center justify-center gap-1.5 bg-white border border-nv-200 hover:bg-nv-50 active:bg-nv-100 text-ink rounded-xl text-sm font-semibold transition-fast cursor-pointer whitespace-nowrap order-2"
        >
          <Plus size={16} /> {isBn ? "Adeɛ foforɔ" : "New Product"}
        </button>
        <button
          onClick={handleExportCSV}
          aria-label={isBn ? "Export" : "Export CSV"}
          title={isBn ? "Export" : "Export CSV"}
          className="h-9 px-3 flex items-center justify-center gap-1.5 bg-white border border-nv-200 hover:bg-nv-50 active:bg-nv-100 text-ink rounded-xl text-sm font-semibold transition-fast cursor-pointer flex-shrink-0 order-1"
        >
          <Download size={16} />
          {isBn ? "Export" : "Export CSV"}
        </button>
        <button
          onClick={() => setImporting(true)}
          className="h-9 px-3 flex items-center justify-center gap-1.5 bg-white border border-nv-200 hover:bg-nv-50 active:bg-nv-100 text-ink rounded-xl text-sm font-semibold transition-fast cursor-pointer flex-shrink-0 order-1"
        >
          <FileUp size={16} />
          {isBn ? "Fa firi fael mu" : "Import"}
        </button>
      </div>

      {/* Summary — stock value, then status tiles that filter the list below */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs p-4 sm:p-5">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Akorae boɔ" : "Stock value"}</div>
            <div className="num text-xl sm:text-2xl font-medium tracking-tight text-ink truncate mt-0.5">{formatTaka(Math.round(totalValue))}</div>
          </div>
          <button
            onClick={() => setStatusFilter("all")}
            className={`text-right flex-shrink-0 rounded-xl px-2.5 py-1.5 cursor-pointer transition-fast ${statusFilter === "all" ? "bg-nv-100" : "hover:bg-nv-50"}`}
          >
            <div className="num text-lg font-bold text-ink leading-tight">{tNum(products.length)}</div>
            <div className="text-[11px] text-ink/60">{isBn ? "nneɛma" : "products"}</div>
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-4">
          {(["in-stock", "low-stock", "out-of-stock"] as const).map(st => {
            const m = STATUS_META[st];
            const active = statusFilter === st;
            return (
              <button
                key={st}
                onClick={() => setStatusFilter(active ? "all" : st)}
                className={`rounded-xl border px-3 py-2.5 text-left transition-fast cursor-pointer ${
                  active ? "border-em-500 ring-2 ring-em-500/15 bg-white" : "border-nv-200 bg-nv-50 hover:bg-white"
                }`}
              >
                <div className="text-[11px] font-semibold text-ink/70 truncate">{isBn ? m.labelBn : m.label}</div>
                <div className={`num text-xl font-bold mt-0.5 ${countBy(st) > 0 && st !== "in-stock" ? m.text : "text-ink"}`}>{tNum(countBy(st))}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-5">
        {/* Stock by category — aligned label · bar · quantity rows */}
        <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display font-bold text-ink text-sm">{isBn ? "Akorae wɔ nkyekyɛmu mu" : "Stock by category"}</h3>
            <span className="text-[11px] text-ink/50">{isBn ? "dodoɔ" : "units"}</span>
          </div>
          <DonutBreakdown
            items={categoryStockData}
            order={categoryOrder}
            centerLabel={isBn ? "Nyinaa" : "Total"}
            centerValue={`${tNum(Math.round(totalUnits))}`}
            format={v => `${tNum(Math.round(v))}`}
            otherLabel={isBn ? "Afoforɔ" : "Other"}
            emptyText={isBn ? "Akorae biara nni hɔ" : "No stock yet"}
          />
        </div>

        {/* Low stock alerts */}
        <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden flex flex-col min-w-0">
          <div className="flex items-center justify-between px-4 py-3.5 border-b border-nv-100">
            <h3 className="font-display font-bold text-ink text-sm">{isBn ? "Akorae a ɛso aba fam" : "Low stock alerts"}</h3>
            <span className="text-xs font-semibold text-ink/55">
              {isBn ? "Nneɛma" : "Items"} {tNum(lowItems.length)}
            </span>
          </div>

          <div className="divide-y divide-nv-100 overflow-y-auto max-h-72">
            {lowItems.map(item => {
              const m = STATUS_META[item.status as keyof typeof STATUS_META] ?? STATUS_META["low-stock"];
              const pct = item.min > 0 ? Math.min(100, (item.stock / item.min) * 100) : 0;
              return (
                <div key={item.id} className="px-4 py-3 flex items-center gap-3">
                  <ProductThumb
                    src={item.image}
                    alt={item.name}
                    className="w-11 h-11 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                    sizeClass="text-2xl"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-ink truncate">{isBn ? item.nameBn : item.name}</span>
                      <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold flex-shrink-0 ${m.chip}`}>{isBn ? m.labelBn : m.label}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-1.5">
                      <div className="h-1.5 flex-1 max-w-28 rounded-full bg-nv-100 overflow-hidden">
                        <div className={`h-full rounded-full ${m.dot}`} style={{ width: `${pct}%` }} />
                      </div>
                      <span className="text-[11px] text-ink/60 whitespace-nowrap">
                        {isBn ? "Aka" : "Left"} <span className="num font-bold text-ink">{qty(item.stock)}</span> · Min {qty(item.min)}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => setAddStockFor(item.id)}
                    className="h-9 px-3 flex items-center gap-1 bg-em-50 hover:bg-em-100 active:bg-em-200 text-em-800 border border-em-200 rounded-lg text-xs font-bold transition-fast whitespace-nowrap flex-shrink-0 cursor-pointer"
                  >
                    <Plus size={13} /> {isBn ? "Fa ka ho" : "Add"}
                  </button>
                </div>
              );
            })}
            {lowItems.length === 0 && (
              <div className="p-8 text-center text-ink/60 text-xs font-medium">
                {isBn ? "Nnoɔma nyinaa dɔɔso wɔ akorae pɛpɛɛpɛ!" : "All products have enough stock."}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Goods whose date is near or past. A shop without dated goods never sees this. */}
      {datedSoon.length > 0 && (
        <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3.5 border-b border-nv-100">
            <h3 className="font-display font-bold text-ink text-sm">{isBn ? "Ɛrebɛsɛe" : "Expiring soon"}</h3>
            <span className="text-xs font-semibold text-ink/55">
              {isBn ? "Batch" : "Batches"} {tNum(datedSoon.length)}
            </span>
          </div>
          <div className="divide-y divide-nv-100 overflow-y-auto max-h-72">
            {datedSoon.map(b => (
              <div key={b.id} className="px-4 py-3 flex items-center gap-3">
                <ProductThumb
                  src={b.item.image}
                  alt={b.item.name}
                  className="w-11 h-11 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                  sizeClass="text-2xl"
                />
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-sm text-ink truncate">{isBn ? b.item.nameBn : b.item.name}</div>
                  <div className="num text-[11px] text-ink/60 truncate mt-1">
                    {batchText(b)} · {qty(b.qty)} {isBn ? "aka" : "left"}
                  </div>
                </div>
                {b.days < 0 ? (
                  <button
                    onClick={() => adjustStock(b.productId, -b.qty, "Expired", { id: b.id })}
                    className="h-9 px-3 flex items-center bg-em-50 hover:bg-em-100 active:bg-em-200 text-em-800 border border-em-200 rounded-lg text-xs font-bold transition-fast whitespace-nowrap flex-shrink-0 cursor-pointer"
                  >
                    {isBn ? "Yi fi hɔ" : "Take out"}
                  </button>
                ) : (
                  <span className="num text-xs text-ink/70 whitespace-nowrap flex-shrink-0">
                    {b.days === 0 ? (isBn ? "ɛnnɛ" : "today") : isBn ? `nna ${tNum(b.days)}` : `${tNum(b.days)} ${b.days === 1 ? "day" : "days"}`}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* All items */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
        <div className="p-3 sm:p-4 border-b border-nv-100 flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1 sm:max-w-sm">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/50" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              type="text"
              placeholder={isBn ? "Hwehwɛ akorae mu..." : "Search items or SKU..."}
              className="w-full h-10 pl-10 pr-3 text-sm bg-nv-50 border border-nv-200 rounded-xl focus:bg-white"
            />
          </div>
          {statusFilter !== "all" && (
            <button
              onClick={() => setStatusFilter("all")}
              className="self-start sm:self-auto h-8 pl-3 pr-2 flex items-center gap-1.5 rounded-full bg-nv-100 text-xs font-semibold text-ink cursor-pointer"
            >
              {isBn ? STATUS_META[statusFilter].labelBn : STATUS_META[statusFilter].label}
              <X size={13} />
            </button>
          )}
        </div>

        {/* Phone: one aligned row per item */}
        <div className="sm:hidden divide-y divide-nv-100">
          {lines.map(({ key, items }) => {
            if (items.length === 1) return phoneRow(items[0]);
            const g = groupFacts(items);
            return (
              <div key={key}>
                <button onClick={g.toggle} aria-expanded={g.open} className="w-full px-3.5 py-3 flex items-center gap-3 text-left cursor-pointer">
                  <ProductThumb
                    src={items.find(p => p.image)?.image}
                    alt={g.name}
                    className="w-12 h-12 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                    sizeClass="text-2xl"
                  />
                  <span className="block flex-1 min-w-0">
                    <span className="block font-bold text-sm text-ink truncate">{g.name}</span>
                    <span className="flex items-center gap-1.5 mt-1 text-[11px] text-ink/60 min-w-0">
                      <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${g.meta.dot}`} />
                      <span className={`num font-semibold flex-shrink-0 ${g.meta.text}`}>
                        {qty(g.stock)} {isBn ? "aka" : "left"}
                      </span>
                      <span className="flex-shrink-0">·</span>
                      <span className="num flex-shrink-0">{g.price}</span>
                      <span className="flex-shrink-0">·</span>
                      <span className="truncate">{items[0].category}</span>
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-1 flex-shrink-0">
                    <span className="num text-sm font-bold text-ink">{formatTaka(Math.round(g.value))}</span>
                    <span className="num h-7 flex items-center gap-1 text-[11px] font-semibold text-ink/70">
                      {g.kinds}
                      <ChevronDown size={14} className={`transition-transform ${g.open ? "rotate-180" : ""}`} />
                    </span>
                  </span>
                </button>
                {g.open ? <div className="divide-y divide-nv-100 border-t border-nv-100">{items.map(p => phoneRow(p, true))}</div> : null}
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="p-8 text-center text-xs text-ink/60">{isBn ? "Biribiara nni hɔ." : "No items found."}</div>
          )}
        </div>

        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="bg-nv-50 border-b border-nv-200">
                <th className="px-4 py-3 font-bold text-ink whitespace-nowrap">{isBn ? "Nnoɔma" : "Product"}</th>
                <th className="px-4 py-3 font-bold text-ink whitespace-nowrap">{isBn ? "Nkyekyɛmu" : "Category"}</th>
                <th className="px-4 py-3 font-bold text-ink whitespace-nowrap">{isBn ? "Akorae a Ɛwɔ Hɔ Seesei" : "Current Stock"}</th>
                <th className="px-4 py-3 font-bold text-ink whitespace-nowrap">{isBn ? "Baako Boɔ" : "Unit Price"}</th>
                <th className="px-4 py-3 font-bold text-ink whitespace-nowrap">{isBn ? "Nnoɔma Boɔ Nyinaa" : "Total Valuation"}</th>
                <th className="px-4 py-3 font-bold text-ink whitespace-nowrap text-right">{isBn ? "Dwumadie" : "Action"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nv-100">
              {lines.flatMap(({ key, items }) => {
                if (items.length === 1) return [tableRow(items[0])];
                const g = groupFacts(items);
                return [
                  <tr key={key} className="hover:bg-nv-50 transition-fast">
                    <td className="px-4 py-3">
                      <button onClick={g.toggle} aria-expanded={g.open} className="flex items-center gap-3 text-left cursor-pointer">
                        <ProductThumb
                          src={items.find(p => p.image)?.image}
                          alt={g.name}
                          className="w-11 h-11 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                          sizeClass="text-2xl"
                        />
                        <span className="block">
                          <span className="block font-bold text-ink">{g.name}</span>
                          <span className="num flex items-center gap-1 text-[11px] text-ink/60">
                            {g.kinds}
                            <ChevronDown size={13} className={`transition-transform ${g.open ? "rotate-180" : ""}`} />
                          </span>
                        </span>
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs text-ink">{items[0].category}</td>
                    <td className="px-4 py-3">
                      <span className="num font-bold text-sm text-ink">
                        {qty(g.stock)} {items[0].unit.split("/")[0]}
                      </span>
                    </td>
                    <td className="px-4 py-3 num text-ink">{g.price}</td>
                    <td className="px-4 py-3 num font-bold text-ink">{formatTaka(g.value)}</td>
                    <td />
                  </tr>,
                  ...(g.open ? items.map(p => tableRow(p, true)) : []),
                ];
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Adjust Stock Modal */}
      {selectedProduct && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl border border-nv-200 p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-nv-100">
              <h3 className="font-bold text-ink text-base">{isBn ? "Siesie Akorae Nnoɔma" : "Adjust Inventory"}</h3>
              <button onClick={() => setSelectedProduct(null)} className="text-ink hover:text-ink">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAdjustStockSubmit} className="space-y-3 text-xs sm:text-sm">
              <div className="p-3 bg-nv-50 rounded-xl flex items-center gap-3">
                <ProductThumb
                  src={selectedProduct.image}
                  alt={selectedProduct.name}
                  className="w-10 h-10 rounded-lg object-contain bg-white p-0.5 border border-nv-200 flex-shrink-0"
                  sizeClass="text-xl"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-ink truncate">{isBn ? selectedProduct.nameBn : selectedProduct.name}</div>
                  <div className="text-xs text-ink">Current Stock: <span className="num font-bold text-ink">{tNum(selectedProduct.stock)}</span></div>
                </div>
              </div>

              <div>
                <label className="block font-medium text-ink mb-1">{isBn ? "Nsesaeɛ Ahosuo" : "Adjustment Type"}</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustType("in")}
                    className={`py-2 rounded-xl text-xs font-bold border transition-fast flex items-center justify-center gap-1
                      ${adjustType === "in" ? "bg-em-700 text-white border-transparent" : "border-nv-200 text-ink bg-white"}`}
                  >
                    <Plus size={14} /> {isBn ? "Akorae Ka ho (In)" : "Add Stock"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustType("damage")}
                    className={`py-2 rounded-xl text-xs font-bold border transition-fast flex items-center justify-center gap-1
                      ${adjustType === "damage" ? "bg-ink text-white border-transparent" : "border-nv-200 text-ink bg-white"}`}
                  >
                    <Minus size={14} /> {isBn ? "Sɛee / Afiri Mu" : "Damage / Out"}
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-medium text-ink mb-1">{isBn ? "Dodoɔ (Pcs)" : "Quantity"} *</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={adjustQty}
                  onChange={e => setAdjustQty(e.target.value)}
                  placeholder="e.g. 10"
                  className="num w-full border border-nv-200 rounded-xl px-3 py-2 text-base font-bold text-ink focus:border-em-500"
                />
              </div>

              {adjustType === "in" ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="block font-medium text-ink mb-1">{isBn ? "Batch nɔma" : "Batch no."}</span>
                    <input
                      value={adjustBatch.no}
                      onChange={e => setAdjustBatch(b => ({ ...b, no: e.target.value }))}
                      placeholder="A12"
                      className="w-full border border-nv-200 rounded-xl px-3 py-2 focus:border-em-500"
                    />
                  </label>
                  <label className="block">
                    <span className="block font-medium text-ink mb-1">{isBn ? "Ɛbɛsɛe" : "Expires"}</span>
                    <input
                      inputMode="tel"
                      value={adjustBatch.expiry}
                      onChange={e => setAdjustBatch(b => ({ ...b, expiry: typeExpiry(e.target.value) }))}
                      placeholder="06/27"
                      aria-invalid={!batchFits(adjustBatch)}
                      className="num w-full border border-nv-200 rounded-xl px-3 py-2 focus:border-em-500"
                    />
                  </label>
                </div>
              ) : itemBatches.length > 0 ? (
                <label className="block">
                  <span className="block font-medium text-ink mb-1">Batch</span>
                  <select value={fromBatch} onChange={e => setFromBatch(e.target.value)} className="w-full border border-nv-200 rounded-xl px-3 py-2 bg-white focus:border-em-500 cursor-pointer">
                    <option value="">{isBn ? "Biara" : "Any"}</option>
                    {itemBatches.map(b => (
                      <option key={b.id} value={b.id}>
                        {batchText(b)} ({qty(b.qty)})
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              <div>
                <label className="block font-medium text-ink mb-1">{isBn ? "Nteaseɛ / Nsɛm" : "Reason / Note"}</label>
                <input
                  type="text"
                  value={adjustReason}
                  onChange={e => setAdjustReason(e.target.value)}
                  placeholder={isBn ? "e.g. Nnoɔma foforɔ bae" : "e.g. Received new shipment"}
                  className="w-full border border-nv-200 rounded-xl px-3 py-2 focus:border-em-500"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  className="flex-1 py-2.5 border border-nv-200 rounded-xl font-semibold text-ink hover:bg-nv-50"
                >
                  {isBn ? "Gyae (Cancel)" : "Cancel"}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-em-700 hover:bg-em-800 text-white rounded-xl font-bold shadow-md"
                >
                  {isBn ? "Kora Nsesaeɛ So" : "Save Adjustment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {itemSheet && (!itemSheet.id || openItem) ? (
        <ItemSheet
          key={itemSheet.id ?? "new"}
          isBn={isBn}
          item={openItem}
          start={itemSheet.start}
          onClose={() => setItemSheet(null)}
          onAdjust={p => {
            setItemSheet(null);
            openAdjust(p);
          }}
        />
      ) : null}
      {importing ? <ImportItemsSheet isBn={isBn} onClose={() => setImporting(false)} /> : null}

      {/* Restock — opened by the green Restock button */}
      <RestockSheet
        isOpen={restockOpen}
        onClose={() => setRestockOpen(false)}
        lang={lang}
        onNewItem={name => {
          setRestockOpen(false);
          setItemSheet({ start: { name } });
        }}
      />

      {/* Add stock — pick an item (search / barcode), enter quantity, confirm */}
      <AddStockSheet
        isOpen={addStockFor !== undefined}
        onClose={() => setAddStockFor(undefined)}
        lang={lang}
        initialProductId={addStockFor ?? null}
        onNewItem={start => {
          setAddStockFor(undefined);
          setItemSheet({ start });
        }}
      />
    </div>
  );
}
