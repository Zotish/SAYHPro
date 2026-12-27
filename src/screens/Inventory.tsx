import { useState, type ReactNode } from "react";
import { ChevronDown, ClipboardList, Download, MoreVertical, FileUp, Plus, PackagePlus, Tags } from "lucide-react";
import { useApp, Product } from "../context/AppContext";
import { useKept } from "../context/Trail";
import AddStockSheet from "../components/AddStockSheet";
import AdjustSheet from "../components/AdjustSheet";
import { batchText } from "../components/BatchFields";
import DropMenu, { menuLine } from "../components/DropMenu";
import ImportItemsSheet from "../components/ImportItemsSheet";
import ItemSheet from "../components/ItemSheet";
import LabelSheet from "../components/LabelSheet";
import RestockSheet from "../components/RestockSheet";
import StockCountSheet from "../components/StockCountSheet";
import usePageSearch from "../components/PageSearch";
import PlainPage, { Figure, ListRow, Split, Thumb, UTabs, counted, plain } from "../components/PlainPage";
import RingList from "../components/RingList";
import TitleBar, { BarAdd, BarIcon } from "../components/TitleBar";
import { toast } from "../components/Toast";
import { exportItems } from "../utils/itemImport";
import { downloadBlob } from "../utils/pdf";
import { daysToExpiry, r3 } from "../utils/stock";

/** Batches with a date this near are listed apart. */
const SOON_DAYS = 60;
/** The lists above the stock itself start with this many lines. */
const FIRST_LINES = 5;

interface InventoryProps {
  lang: "en" | "bn";
  onBack?: () => void;
  /** Opens on the sheet for a new product. */
  adding?: boolean;
}

/** The first lines of a list; the word beside its heading opens the rest. */
function ShortList({ isBn, title, lines }: { isBn: boolean; title: string; lines: ReactNode[] }) {
  const [all, setAll] = useState(false);
  return (
    <section className="min-w-0">
      <div className={plain.section}>
        <h2>{title}</h2>
        {!all && lines.length > FIRST_LINES ? (
          <button onClick={() => setAll(true)} className={plain.link}>
            {isBn ? "Hwɛ nyinaa" : "See all"} <span className="num">{lines.length}</span>
          </button>
        ) : null}
      </div>
      <div className={`${plain.list} mt-2.5`}>{all ? lines : lines.slice(0, FIRST_LINES)}</div>
    </section>
  );
}

export default function Inventory({ lang, adding = false }: InventoryProps) {
  const { products, batches, adjustStock, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [search, setSearch] = useKept("stock.search", "");
  const { searchIcon, searchBelow, searchField } = usePageSearch({ isBn, value: search, onChange: setSearch, placeholder: isBn ? "Hwehwɛ akorae mu" : "Search item or SKU", tight: true });
  /** The item whose count is being put right. */
  const [adjusting, setAdjusting] = useState<Product | null>(null);

  // Restock — add quantity to an existing product (AddStockSheet).
  // Reuses adjustStock rather than duplicating the adjustment logic.
  // undefined = closed, null = open on the item picker, number = open for that item
  const [addStockFor, setAddStockFor] = useState<number | null | undefined>(undefined);

  // The Restock button's sheet: pick the item, see the stock level, save a delivery as a purchase (no camera)
  const [restockOpen, setRestockOpen] = useState(false);

  /** The item being changed, or what is known of a new one. */
  const [itemSheet, setItemSheet] = useState<{ id?: number; start?: { name?: string; barcode?: string; image?: string } } | null>(adding ? {} : null);
  const [importing, setImporting] = useState(false);
  /** What the three dots opened. */
  const [tool, setTool] = useState<"count" | "labels" | null>(null);
  const openItem = products.find(p => p.id === itemSheet?.id);

  const totalValue = products.reduce((s, i) => s + i.sellPrice * i.stock, 0);
  const goods = products.filter(p => p.type !== "service");
  // The emptiest shelf first
  const level = (p: Product) => p.stock / Math.max(1, p.min);
  const lowItems = goods.filter(p => p.status !== "in-stock").sort((a, b) => level(a) - level(b));
  const countBy = (status: Product["status"]) => goods.filter(p => p.status === status).length;
  const [statusFilter, setStatusFilter] = useKept<"all" | "in-stock" | "low-stock" | "out-of-stock">("stock.filter", "all");

  // Quantity per category, largest first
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
  const left = (n: number) => (n > 0 ? `${qty(n)} ${isBn ? "aka" : "left"}` : isBn ? "Asa" : "Out");
  /** A tab or a search asks for some of the items: then the page is only their list. */
  const narrowed = !!search.trim() || statusFilter !== "all";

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
    const only = (part: "size" | "colour") => items.every(p => (part === "size" ? p.size && !p.colour : p.colour && !p.size));
    return {
      name: items[0].groupName || items[0].name,
      stock,
      price: low === high ? formatTaka(low) : `${formatTaka(low)}–${tNum(high)}`,
      value: items.reduce((sum, p) => sum + p.sellPrice * p.stock, 0),
      kinds: `${tNum(items.length)} ${only("size") ? (isBn ? "kɛseɛ" : "sizes") : only("colour") ? (isBn ? "kɔla" : "colours") : isBn ? "ahodoɔ" : "kinds"}`,
      open: !!search.trim() || openGroups.includes(items[0].group!),
      toggle: () => setOpenGroups(g => (g.includes(items[0].group!) ? g.filter(x => x !== items[0].group) : [...g, items[0].group!])),
    };
  };

  const nameOf = (p: Product) => (isBn ? p.nameBn : p.name);
  const openLine = (p: Product) => () => setItemSheet({ id: p.id });

  /** An item to buy again: what is left beside its minimum, and the way to add more. */
  const lowRow = (p: Product) => (
    <ListRow
      key={p.id}
      pic={<Thumb src={p.image} />}
      name={nameOf(p)}
      sub={`${left(p.stock)} · Min ${qty(p.min)}`}
      onClick={openLine(p)}
      action={
        <button onClick={() => setAddStockFor(p.id)} aria-label={`${isBn ? "Fa ka ho" : "Add"}: ${nameOf(p)}`} className={plain.act}>
          {isBn ? "Fa ka ho" : "Add"}
        </button>
      }
    />
  );

  /** One item on a phone. `inside` is one size or colour, under the item's own line. */
  const phoneRow = (p: Product, inside = false) => (
    <ListRow
      key={p.id}
      pic={inside ? undefined : <Thumb src={p.image} />}
      name={inside ? kindOf(p) : nameOf(p)}
      sub={`${p.type === "service" ? (isBn ? "Adwuma" : "Service") : left(p.stock)} · ${formatTaka(p.sellPrice)}`}
      value={p.type === "service" ? undefined : formatTaka(Math.round(p.sellPrice * p.stock))}
      onClick={openLine(p)}
      className={inside ? "pl-[52px]" : ""}
    />
  );

  const cell = "py-2.5 pl-3 num text-right whitespace-nowrap";
  // Beside the ring on a laptop the names need the category's room: there it stands on their second line
  const column = "xl:max-[1400px]:hidden";
  const inLine = (category: string) => <span className="hidden xl:max-[1400px]:inline"> · {category}</span>;
  /** The same on a computer. */
  const tableRow = (p: Product, inside = false) => (
    <tr key={p.id} className="border-b border-nv-100">
      <td className="py-2.5 max-w-0 w-full">
        <button onClick={openLine(p)} className={`w-full flex items-center gap-3 text-left cursor-pointer ${inside ? "pl-[52px]" : ""}`}>
          {inside ? null : <Thumb src={p.image} />}
          <span className="min-w-0">
            <span className="block truncate">{inside ? kindOf(p) : nameOf(p)}</span>
            <span className={`block truncate ${plain.sub}`}>
              {p.sku}
              {inside ? null : inLine(p.category)}
            </span>
          </span>
        </button>
      </td>
      <td className={`py-2.5 pl-3 text-ink/55 whitespace-nowrap ${column}`}>{inside ? "" : p.category}</td>
      <td className={cell}>{p.type === "service" ? (isBn ? "Adwuma" : "Service") : `${tNum(p.stock)} ${p.unit.split("/")[0]}`}</td>
      <td className={cell}>{formatTaka(p.sellPrice)}</td>
      <td className={`${cell} font-medium`}>{p.type === "service" ? "" : formatTaka(p.sellPrice * p.stock)}</td>
      <td className="pl-4 text-right">
        {p.type === "service" ? null : (
          <button onClick={() => setAdjusting(p)} aria-label={`${isBn ? "Siesie" : "Adjust"}: ${nameOf(p)}`} className={plain.link}>
            {isBn ? "Siesie" : "Adjust"}
          </button>
        )}
      </td>
    </tr>
  );
  const more = (open: boolean) => <ChevronDown size={14} className={`inline-block ml-0.5 -mt-px transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />;

  const units = tNum(Math.round(totalUnits));
  const actions = {
    export: { icon: Download, label: isBn ? "Export" : "Export CSV", onClick: handleExportCSV },
    restock: { icon: PackagePlus, label: isBn ? "San fa ka ho" : "Restock", onClick: () => setRestockOpen(true) },
    add: { icon: Plus, label: isBn ? "Adeɛ foforɔ" : "New product", onClick: () => setAddStockFor(null) },
    import: { icon: FileUp, label: isBn ? "Fa firi fael mu" : "Import", onClick: () => setImporting(true) },
  };
  const tools = (shape?: string) => (
    <DropMenu label={isBn ? "Pii" : "More"} icon={<MoreVertical size={20} />} shape={shape} width="w-48">
      {close =>
        (
          [
            ["count", ClipboardList, isBn ? "Kan akorae" : "Count stock"],
            ["labels", Tags, isBn ? "Tintim labels" : "Print labels"],
          ] as const
        ).map(([id, Icon, label]) => (
          <button
            key={id}
            role="menuitem"
            onClick={() => {
              close();
              setTool(id);
            }}
            className={menuLine}
          >
            <Icon size={18} strokeWidth={1.8} className="flex-shrink-0" />
            {label}
          </button>
        ))
      }
    </DropMenu>
  );

  return (
    <PlainPage
      bar={
        <>
          {searchField}
          {[actions.export, actions.import, actions.add].map(({ icon: Icon, label, onClick }) => (
            <button key={label} onClick={onClick} className={plain.headSide}>
              <Icon size={16} /> {label}
            </button>
          ))}
          <button onClick={actions.restock.onClick} className={plain.headMain}>
            {actions.restock.label}
          </button>
          {tools("w-10 h-10 -mr-2 rounded-xl")}
        </>
      }
    >
      <TitleBar>
        {searchIcon}
        <BarIcon {...actions.export} />
        <BarAdd items={[actions.restock, actions.add, actions.import]} />
        {tools()}
      </TitleBar>
      {searchBelow}

      <UTabs
        fit
        value={statusFilter}
        onChange={setStatusFilter}
        items={[
          { id: "all", label: counted(isBn ? "Nyinaa" : "All", tNum(products.length)) },
          { id: "in-stock", label: counted(isBn ? "Ɛwɔ hɔ" : "In stock", tNum(countBy("in-stock"))) },
          { id: "low-stock", label: counted(isBn ? "Ɛso aba fam" : "Low", tNum(countBy("low-stock"))) },
          { id: "out-of-stock", label: counted(isBn ? "Asa" : "Out", tNum(countBy("out-of-stock"))) },
        ]}
      />

      <Split
        folded={narrowed}
        side={
          <>
            <div className={`flex flex-col gap-5 ${lowItems.length ? "lg:grid lg:grid-cols-2 lg:gap-x-10 lg:items-start xl:flex xl:items-stretch" : ""}`}>
              <div className="min-w-0 flex flex-col gap-4">
                <Figure big label={isBn ? "Akorae boɔ" : "Stock value"}>
                  {formatTaka(Math.round(totalValue))}
                </Figure>
                {totalUnits > 0 ? (
                  <RingList
                    size={132}
                    items={categoryStockData}
                    order={categoryOrder}
                    format={v => tNum(Math.round(v))}
                    otherLabel={isBn ? "Afoforɔ" : "Other"}
                  >
                    <span className={`num font-medium text-ink ${units.length > 7 ? "text-base leading-5" : "text-xl leading-6"}`}>{units}</span>
                    <span className="text-xs text-ink/55">{isBn ? "dodoɔ" : "units"}</span>
                  </RingList>
                ) : null}
              </div>
              {lowItems.length ? <ShortList isBn={isBn} title={isBn ? "Akorae a ɛso aba fam" : "Running low"} lines={lowItems.map(lowRow)} /> : null}
            </div>

            {/* Goods whose date is near or past. A shop without dated goods never sees this. */}
            {datedSoon.length ? (
              <ShortList
                isBn={isBn}
                title={isBn ? "Ɛrebɛsɛe" : "Expiring soon"}
                lines={datedSoon.map(b => (
                  <ListRow
                    key={b.id}
                    pic={<Thumb src={b.item.image} />}
                    name={nameOf(b.item)}
                    sub={`${batchText(b)} · ${left(b.qty)}`}
                    onClick={openLine(b.item)}
                    action={
                      b.days < 0 ? (
                        <button onClick={() => adjustStock(b.productId, -b.qty, "Expired", { id: b.id })} aria-label={`${isBn ? "Yi fi hɔ" : "Take out"}: ${nameOf(b.item)}`} className={plain.act}>
                          {isBn ? "Yi fi hɔ" : "Take out"}
                        </button>
                      ) : (
                        <span className="num text-[13px] text-ink/55 whitespace-nowrap flex-shrink-0">
                          {b.days === 0 ? (isBn ? "ɛnnɛ" : "today") : isBn ? `nna ${tNum(b.days)}` : `${tNum(b.days)} ${b.days === 1 ? "day" : "days"}`}
                        </span>
                      )
                    }
                  />
                ))}
              />
            ) : null}
          </>
        }
      >
        {/* The items */}
        <section>
          {narrowed ? null : <h2 className={plain.section}>{isBn ? "Nnoɔma nyinaa" : "All items"}</h2>}
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink/55">
              {products.length === 0 ? (isBn ? "Akorae biara nni hɔ" : "No stock yet") : isBn ? "Biribiara nni hɔ" : "No items found"}
            </p>
          ) : (
            <>
              <div className={`${narrowed ? "" : `${plain.list} mt-2.5`} lg:hidden`}>
                {statusFilter === "low-stock" || statusFilter === "out-of-stock"
                  ? [...filtered].sort((a, b) => level(a) - level(b)).map(lowRow)
                  : lines.map(({ key, items }) => {
                      if (items.length === 1) return phoneRow(items[0]);
                      const g = groupFacts(items);
                      return (
                        <div key={key}>
                          <ListRow
                            pic={<Thumb src={items.find(p => p.image)?.image} />}
                            name={g.name}
                            sub={`${left(g.stock)} · ${g.price}`}
                            value={formatTaka(Math.round(g.value))}
                            valueSub={
                              <>
                                {g.kinds}
                                {more(g.open)}
                              </>
                            }
                            onClick={g.toggle}
                            expanded={g.open}
                          />
                          {g.open ? items.map(p => phoneRow(p, true)) : null}
                        </div>
                      );
                    })}
              </div>

              <table className="hidden lg:table w-full mt-1 text-sm text-ink text-left">
                <thead>
                  <tr className="border-b border-nv-200 text-[13px] text-ink/55">
                    <th className="py-2 font-normal">{isBn ? "Nnoɔma" : "Product"}</th>
                    <th className={`py-2 pl-3 font-normal ${column}`}>{isBn ? "Nkyekyɛmu" : "Category"}</th>
                    <th className="py-2 pl-3 font-normal text-right">{isBn ? "Akorae" : "Stock"}</th>
                    <th className="py-2 pl-3 font-normal text-right">{isBn ? "Boɔ" : "Price"}</th>
                    <th className="py-2 pl-3 font-normal text-right">{isBn ? "Ne nyinaa" : "Value"}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {lines.flatMap(({ key, items }) => {
                    if (items.length === 1) return [tableRow(items[0])];
                    const g = groupFacts(items);
                    return [
                      <tr key={key} className="border-b border-nv-100">
                        <td className="py-2.5 max-w-0 w-full">
                          <button onClick={g.toggle} aria-expanded={g.open} className="w-full flex items-center gap-3 text-left cursor-pointer">
                            <Thumb src={items.find(p => p.image)?.image} />
                            <span className="min-w-0">
                              <span className="block truncate">{g.name}</span>
                              <span className={`block num ${plain.sub}`}>
                                {g.kinds}
                                {inLine(items[0].category)}
                                {more(g.open)}
                              </span>
                            </span>
                          </button>
                        </td>
                        <td className={`py-2.5 pl-3 text-ink/55 whitespace-nowrap ${column}`}>{items[0].category}</td>
                        <td className={cell}>
                          {qty(g.stock)} {items[0].unit.split("/")[0]}
                        </td>
                        <td className={cell}>{g.price}</td>
                        <td className={`${cell} font-medium`}>{formatTaka(g.value)}</td>
                        <td />
                      </tr>,
                      ...(g.open ? items.map(p => tableRow(p, true)) : []),
                    ];
                  })}
                </tbody>
              </table>
            </>
          )}
        </section>
      </Split>

      {adjusting ? <AdjustSheet item={adjusting} isBn={isBn} onClose={() => setAdjusting(null)} /> : null}

      {itemSheet && (!itemSheet.id || openItem) ? (
        <ItemSheet
          key={itemSheet.id ?? "new"}
          isBn={isBn}
          item={openItem}
          start={itemSheet.start}
          onClose={() => setItemSheet(null)}
          onAdjust={p => {
            setItemSheet(null);
            setAdjusting(p);
          }}
        />
      ) : null}
      {importing ? <ImportItemsSheet isBn={isBn} onClose={() => setImporting(false)} /> : null}
      {tool === "count" ? <StockCountSheet isBn={isBn} onClose={() => setTool(null)} /> : null}
      {tool === "labels" ? <LabelSheet isBn={isBn} onClose={() => setTool(null)} /> : null}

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
    </PlainPage>
  );
}
