import { useState } from "react";
import { Search, Download, AlertTriangle, X, RotateCcw, Plus, Minus, ArrowRight, Sparkles, ChevronRight, PackagePlus } from "lucide-react";
import { useApp, Product } from "../context/AppContext";
import { useBack, useKept } from "../context/Trail";
import AddStockSheet from "../components/AddStockSheet";
import RestockSheet from "../components/RestockSheet";
import ProductThumb from "../components/ProductThumb";
import DonutBreakdown from "../components/DonutBreakdown";
import TitleBar, { BarAdd, BarIcon } from "../components/TitleBar";
import { toast } from "../components/Toast";

interface InventoryProps {
  lang: "en" | "bn";
  onBack?: () => void;
}

export default function Inventory({ lang, onBack }: InventoryProps) {
  const { addProduct, products, adjustStock, tNum, formatTaka } = useApp();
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

  // New Product — goods with stock, or a service (tailoring, repairs…) with no stock
  const emptyItem = { type: "goods" as "goods" | "service", name: "", category: "", buyPrice: "", sellPrice: "", stock: "", min: "5", unit: "pcs", packSize: "" };
  const [newItem, setNewItem] = useState<typeof emptyItem | null>(null);
  useBack(selectedProduct ? 1 : 0, () => setSelectedProduct(null));
  useBack(newItem ? 1 : 0, () => setNewItem(null));
  const handleCreateItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItem || !newItem.name.trim() || !(Number(newItem.sellPrice) > 0)) return;
    const isService = newItem.type === "service";
    addProduct({
      name: newItem.name.trim(),
      nameBn: newItem.name.trim(),
      sku: `${(newItem.category || (isService ? "SRV" : "GEN")).slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`,
      category: newItem.category.trim() || (isService ? "Services" : "General"),
      buyPrice: Math.max(0, Number(newItem.buyPrice) || 0),
      sellPrice: Number(newItem.sellPrice),
      stock: isService ? 0 : Math.max(0, Number(newItem.stock) || 0),
      min: isService ? 0 : Math.max(0, Number(newItem.min) || 0),
      unit: isService ? "job" : newItem.unit.trim() || "pcs",
      type: newItem.type,
      packSize: !isService && Number(newItem.packSize) > 1 ? Number(newItem.packSize) : undefined,
    });
    setNewItem(null);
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

    adjustStock(selectedProduct.id, delta, reasonText);
    setSelectedProduct(null);
    setAdjustQty("");
    setAdjustReason("");
  };

  const handleExportCSV = () => {
    const csvRows = [
      ["ID", "Name", "SKU", "Category", "Buy Price", "Sell Price", "Stock", "Unit", "Valuation"],
      ...products.map(p => [
        p.id,
        p.name,
        p.sku,
        p.category,
        p.buyPrice,
        p.sellPrice,
        p.stock,
        p.unit,
        p.sellPrice * p.stock,
      ]),
    ];
    const csvContent = "data:text/csv;charset=utf-8," + csvRows.map(e => e.join(",")).join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `HAID_Stock_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast({ type: "success", title: isBn ? "Wɔde CSV akɔ" : "CSV downloaded" });
  };

  return (
    <div className="p-3 sm:p-6 space-y-3 sm:space-y-5 pb-6 lg:pb-8">
      <TitleBar>
        <BarIcon icon={Download} label={isBn ? "Export" : "Export CSV"} onClick={handleExportCSV} />
        <BarAdd
          items={[
            { icon: PackagePlus, label: isBn ? "San fa ka ho" : "Restock", onClick: () => setRestockOpen(true) },
            { icon: Plus, label: isBn ? "Adeɛ foforɔ" : "New product", onClick: () => setAddStockFor(null) },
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
          {filtered.map(p => {
            const m = p.type === "service" ? null : STATUS_META[p.status as keyof typeof STATUS_META];
            return (
              <div key={p.id} className="px-3.5 py-3 flex items-center gap-3">
                <ProductThumb
                  src={p.image}
                  alt={p.name}
                  className="w-12 h-12 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                  sizeClass="text-2xl"
                />
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-sm text-ink truncate">{isBn ? p.nameBn : p.name}</div>
                  <div className="flex items-center gap-1.5 mt-1 text-[11px] text-ink/60 min-w-0">
                    {m ? <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${m.dot}`} /> : null}
                    <span className={`num font-semibold flex-shrink-0 ${m ? m.text : "text-ink/70"}`}>
                      {p.type === "service" ? (isBn ? "Adwuma" : "Service") : `${qty(p.stock)} ${isBn ? "aka" : "left"}`}
                    </span>
                    <span className="flex-shrink-0">·</span>
                    <span className="num flex-shrink-0">{formatTaka(p.sellPrice)}</span>
                    <span className="flex-shrink-0">·</span>
                    <span className="truncate">{p.category}</span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 flex-shrink-0">
                  <span className="num text-sm font-bold text-ink">{formatTaka(Math.round(p.sellPrice * p.stock))}</span>
                  <button
                    onClick={() => {
                      setSelectedProduct(p);
                      setAdjustType("in");
                      setAdjustQty("10");
                    }}
                    className="h-7 px-2.5 bg-nv-100 active:bg-nv-200 text-ink rounded-lg text-[11px] font-semibold cursor-pointer"
                  >
                    {isBn ? "Siesie" : "Adjust"}
                  </button>
                </div>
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
              {filtered.map(p => (
                <tr key={p.id} className="hover:bg-nv-50 transition-fast">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <ProductThumb
                        src={p.image}
                        alt={p.name}
                        className="w-11 h-11 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                        sizeClass="text-2xl"
                      />
                      <div>
                        <div className="font-bold text-ink">{isBn ? p.nameBn : p.name}</div>
                        <div className="text-[10px] text-ink font-mono">{p.sku}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-ink">{p.category}</td>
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
                    <button
                      onClick={() => {
                        setSelectedProduct(p);
                        setAdjustType("in");
                        setAdjustQty("10");
                      }}
                      className="px-3 py-1.5 bg-nv-100 hover:bg-em-100 text-ink hover:text-ink rounded-lg text-xs font-semibold transition-fast"
                    >
                      {isBn ? "Siesie Nnoɔma Dodoɔ" : "Adjust Stock"}
                    </button>
                  </td>
                </tr>
              ))}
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

      {/* New item modal */}
      {newItem && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
          <form onSubmit={handleCreateItem} className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-nv-200 p-5 space-y-3 text-xs sm:text-sm max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-nv-100">
              <h3 className="font-bold text-ink text-base">{isBn ? "Adeɛ foforɔ" : "New Product"}</h3>
              <button type="button" onClick={() => setNewItem(null)} className="text-ink cursor-pointer" aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(["goods", "service"] as const).map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setNewItem({ ...newItem, type: t })}
                  className={`py-2 rounded-xl border text-xs cursor-pointer ${newItem.type === t ? "border-em-600 bg-em-50 text-ink font-medium" : "border-nv-200 bg-white text-ink/70"}`}
                >
                  {t === "goods" ? (isBn ? "Nnoɔma (akorae)" : "Goods (with stock)") : isBn ? "Adwuma / Service" : "Service (no stock)"}
                </button>
              ))}
            </div>
            {newItem.type === "service" && (
              <p className="text-[11px] text-ink/60">
                {isBn ? "Sɛ: ntoma pam, kar siesie, ti twa." : "For artisans: tailoring, repairs, haircuts, labour. Sold in POS without stock."}
              </p>
            )}
            <label className="block">
              <span className="block font-medium text-ink mb-1">{isBn ? "Din" : "Name"} *</span>
              <input required value={newItem.name} onChange={e => setNewItem({ ...newItem, name: e.target.value })} className="w-full border border-nv-200 rounded-xl px-3 py-2 focus:border-em-500" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="block font-medium text-ink mb-1">{isBn ? "Nkyekyɛmu" : "Category"}</span>
                <input
                  list="inv-categories"
                  value={newItem.category}
                  onChange={e => setNewItem({ ...newItem, category: e.target.value })}
                  placeholder={newItem.type === "service" ? "Services" : "Grocery"}
                  className="w-full border border-nv-200 rounded-xl px-3 py-2 focus:border-em-500"
                />
                <datalist id="inv-categories">
                  {Array.from(new Set(products.map(p => p.category))).map(c => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </label>
              {newItem.type === "goods" && (
                <label className="block">
                  <span className="block font-medium text-ink mb-1">{isBn ? "Unit" : "Unit"}</span>
                  <input value={newItem.unit} onChange={e => setNewItem({ ...newItem, unit: e.target.value })} placeholder="pcs, kg, tin" className="w-full border border-nv-200 rounded-xl px-3 py-2 focus:border-em-500" />
                </label>
              )}
              <label className="block">
                <span className="block font-medium text-ink mb-1">{newItem.type === "service" ? (isBn ? "Ka (₵)" : "Your cost (₵)") : isBn ? "Tɔ boɔ (₵)" : "Buying price (₵)"}</span>
                <input type="number" min="0" step="any" value={newItem.buyPrice} onChange={e => setNewItem({ ...newItem, buyPrice: e.target.value })} className="num w-full border border-nv-200 rounded-xl px-3 py-2 focus:border-em-500" />
              </label>
              <label className="block">
                <span className="block font-medium text-ink mb-1">{isBn ? "Tɔn boɔ (₵)" : "Selling price (₵)"} *</span>
                <input required type="number" min="0.01" step="any" value={newItem.sellPrice} onChange={e => setNewItem({ ...newItem, sellPrice: e.target.value })} className="num w-full border border-nv-200 rounded-xl px-3 py-2 font-bold focus:border-em-500" />
              </label>
              {newItem.type === "goods" && (
                <>
                  <label className="block">
                    <span className="block font-medium text-ink mb-1">{isBn ? "Akorae seesei" : "Stock now"}</span>
                    <input type="number" min="0" step="any" value={newItem.stock} onChange={e => setNewItem({ ...newItem, stock: e.target.value })} className="num w-full border border-nv-200 rounded-xl px-3 py-2 focus:border-em-500" />
                  </label>
                  <label className="block">
                    <span className="block font-medium text-ink mb-1">{isBn ? "Kɔkɔbɔ wɔ" : "Low-stock alert at"}</span>
                    <input type="number" min="0" value={newItem.min} onChange={e => setNewItem({ ...newItem, min: e.target.value })} className="num w-full border border-nv-200 rounded-xl px-3 py-2 focus:border-em-500" />
                  </label>
                  <label className="block col-span-2">
                    <span className="block font-medium text-ink mb-1">{isBn ? "Bɔkiso mu dodoɔ (wɔ holesela)" : "Units per wholesale pack (optional)"}</span>
                    <input type="number" min="1" value={newItem.packSize} onChange={e => setNewItem({ ...newItem, packSize: e.target.value })} placeholder="e.g. 48 tins per carton" className="num w-full border border-nv-200 rounded-xl px-3 py-2 focus:border-em-500" />
                  </label>
                </>
              )}
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setNewItem(null)} className="flex-1 py-2.5 border border-nv-200 rounded-xl font-semibold text-ink hover:bg-nv-50 cursor-pointer">
                {isBn ? "Gyae" : "Cancel"}
              </button>
              <button type="submit" className="flex-1 py-2.5 bg-em-600 hover:bg-em-700 text-white rounded-xl font-bold cursor-pointer">
                {isBn ? "Kora" : "Save item"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Restock — opened by the green Restock button */}
      <RestockSheet isOpen={restockOpen} onClose={() => setRestockOpen(false)} lang={lang} />

      {/* Add stock — pick an item (search / barcode), enter quantity, confirm */}
      <AddStockSheet
        isOpen={addStockFor !== undefined}
        onClose={() => setAddStockFor(undefined)}
        lang={lang}
        initialProductId={addStockFor ?? null}
      />
    </div>
  );
}
