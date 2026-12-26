/**
 * A list of items from a file: CSV, or an Excel sheet (.xlsx). Reads the file,
 * finds out which column is what, and says for each row whether it is a new
 * item, a change to one that is there, or a row that cannot be used.
 */

import type { NewProduct, Product } from "../context/AppContext";
import { parseDateValue } from "./erpCalculations.ts";
import { readExpiry } from "./stock.ts";

export type Table = string[][];

// ==========================================
// READING THE FILE
// ==========================================

/** Splits CSV text into rows. The separator is a comma, a semicolon or a tab, whichever the first line uses most. */
export function parseCsv(text: string): Table {
  const first = text.slice(0, text.search(/[\r\n]|$/));
  const sep = [",", ";", "\t"].map(c => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: Table = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') cell += text[++i];
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

/** Rows as CSV text that any spreadsheet reads back the same. */
export function toCsv(rows: Array<Array<string | number | undefined>>): string {
  const cell = (v: string | number | undefined) => {
    const text = String(v ?? "");
    // A name that starts like a formula is kept as plain text
    const safe = typeof v === "string" && /^[=+@\t\r]|^-(?![\d.])/.test(text) ? `'${text}` : text;
    return /[",;\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return "\uFEFF" + rows.map(r => r.map(cell).join(",")).join("\r\n");
}

/** Text of unknown origin: UTF-8, or what older Windows programs save. */
function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

// An .xlsx file is a zip of XML files

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Larger than any list of items: a file made to fill the phone's memory stops here. */
const MOST_BYTES = 60_000_000;

async function unzip(bytes: Uint8Array): Promise<(name: string) => Promise<string | null>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip");
  const files = new Map<string, { at: number; size: number; full: number; packed: boolean }>();
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const nameLength = view.getUint16(at + 28, true);
    files.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)), {
      at: view.getUint32(at + 42, true),
      size: view.getUint32(at + 20, true),
      full: view.getUint32(at + 24, true),
      packed: view.getUint16(at + 10, true) !== 0,
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return async name => {
    const f = files.get(name);
    if (!f) return null;
    if (f.full > MOST_BYTES) throw new Error("too large");
    const start = f.at + 30 + view.getUint16(f.at + 26, true) + view.getUint16(f.at + 28, true);
    const body = bytes.subarray(start, start + f.size);
    return new TextDecoder().decode(f.packed ? await inflate(body) : body);
  };
}

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plainText = (xml: string) =>
  xml.replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, e: string) =>
    e[0] === "#" ? String.fromCodePoint(parseInt(e.slice(e[1] === "x" ? 2 : 1), e[1] === "x" ? 16 : 10)) : ENTITY[e] ?? whole
  );
/** All the text inside an element that may be cut into styled pieces. */
const textOf = (xml: string) => plainText([...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => m[1]).join(""));

/** "C" → 2 */
const columnAt = (ref: string) => [...ref.replace(/\d+/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

async function parseXlsx(bytes: Uint8Array): Promise<Table> {
  const read = await unzip(bytes);
  const book = (await read("xl/workbook.xml")) || "";
  const links = (await read("xl/_rels/workbook.xml.rels")) || "";
  const first = book.match(/<sheet\s[^>]*r:id="([^"]+)"/)?.[1];
  const link = [...links.matchAll(/<Relationship\s[^>]*>/g)].map(m => m[0]).find(x => x.includes(`Id="${first}"`));
  const target = link?.match(/Target="([^"]+)"/)?.[1] || "worksheets/sheet1.xml";
  const sheet = await read(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  if (!sheet) throw new Error("no sheet");
  const shared = [...((await read("xl/sharedStrings.xml")) || "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textOf(m[1]));
  return [...sheet.matchAll(/<row[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map(([, body = ""]) => {
    const row: string[] = [];
    for (const [, attrs, inner = ""] of body.matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const type = attrs.match(/\st="(\w+)"/)?.[1];
      const value = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "";
      const ref = attrs.match(/\sr="([A-Z]+)/)?.[1];
      const at = ref ? columnAt(ref) : row.length;
      while (row.length < at) row.push("");
      row[at] = type === "s" ? shared[Number(value)] ?? "" : type === "inlineStr" ? textOf(inner) : type === "e" ? "" : plainText(value);
    }
    return row;
  });
}

export type FileProblem = "old-excel" | "unreadable" | "empty";

/** The rows of a file, without the empty ones. */
export async function readTable(file: Blob): Promise<Table | FileProblem> {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) return "old-excel";
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    const rows = isZip ? await parseXlsx(bytes) : parseCsv(decodeText(bytes));
    if (!isZip && rows.some(r => r.some(c => c.includes("\0")))) return "unreadable";
    const full = rows.map(r => r.map(c => (c ?? "").trim())).filter(r => r.some(Boolean));
    return full.length ? full : "empty";
  } catch {
    return "unreadable";
  }
}

// ==========================================
// WHICH COLUMN IS WHAT
// ==========================================

export type Column =
  | "name" | "sellPrice" | "buyPrice" | "stock" | "unit" | "category" | "barcode" | "sku" | "min" | "size" | "colour" | "batchNo" | "expiry" | "packSize";

export const COLUMNS: ReadonlyArray<{ id: Column; label: string; labelBn: string }> = [
  { id: "name", label: "Name", labelBn: "Din" },
  { id: "sellPrice", label: "Selling price", labelBn: "Tɔn boɔ" },
  { id: "buyPrice", label: "Buying price", labelBn: "Tɔ boɔ" },
  { id: "stock", label: "In stock", labelBn: "Akorae" },
  { id: "unit", label: "Unit", labelBn: "Unit" },
  { id: "category", label: "Category", labelBn: "Nkyekyɛmu" },
  { id: "barcode", label: "Barcode", labelBn: "Barcode" },
  { id: "sku", label: "SKU", labelBn: "SKU" },
  { id: "min", label: "Low stock at", labelBn: "Kɔkɔbɔ wɔ" },
  { id: "size", label: "Size", labelBn: "Kɛseɛ" },
  { id: "colour", label: "Colour", labelBn: "Kɔla" },
  { id: "batchNo", label: "Batch no.", labelBn: "Batch nɔma" },
  { id: "expiry", label: "Expires", labelBn: "Ɛbɛsɛe" },
  { id: "packSize", label: "Units in a pack", labelBn: "Bɔkiso mu dodoɔ" },
];

/** What each column is called in the files people have, most certain first. */
const HEADINGS: Record<Column, RegExp[]> = {
  name: [/^(item|product|goods)?\s*names?$/, /^(item|product|description|goods|article|title)s?$/, /\bname\b/],
  sellPrice: [/^(selling|sell|sales?|retail|unit)\s*price/, /^price$/, /^(sp|rrp|mrp)$/, /\bsell/, /\bprice\b/],
  buyPrice: [/^(buying|buy|cost|purchase|wholesale)\s*(price|cost)?$/, /\b(cost|buying|purchase)\b/, /^(cp|landed)$/],
  stock: [/^(in\s*)?stock$/, /^(current\s*stock|stock\s*(qty|quantity|level|on\s*hand|now)|on\s*hand|qty|quantity|quantity\s*on\s*hand|balance|units?\s*in\s*stock)$/, /\b(qty|quantity)\b/],
  unit: [/^(units?|uom|unit\s*of\s*measure|measure)$/],
  category: [/^(category|categories|department|group|type|class)$/, /\bcategory\b/],
  barcode: [/^(bar\s*code|ean|upc|gtin|ean\s*13)$/, /\bbar\s*code\b/],
  sku: [/^(sku|code|item\s*code|product\s*code|ref|reference|part\s*no)$/, /\bsku\b/],
  min: [/^(low\s*stock(\s*at)?|min|minimum|min\s*stock|minimum\s*stock|re\s*order(\s*(level|point))?|alert.*)$/],
  size: [/^sizes?$/],
  colour: [/^colou?rs?$/],
  batchNo: [/^(batch|lot)(\s*(no|number|nr))?$/],
  expiry: [/^(expiry|expires?|exp)(\s*(date|on))?$/, /^(best\s*before|use\s*by)$/],
  packSize: [/^(pack\s*size|units?\s*(per|in\s*a)\s*pack|pack|carton\s*size|case\s*size)$/],
};

/** Which column of the file each fact is in, by its heading. */
export type Mapping = Partial<Record<Column, number>>;

export function guessColumns(header: string[]): Mapping {
  const heads = header.map(h => h.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim());
  const map: Mapping = {};
  const taken = new Set<number>();
  // The surest headings of every column first, so "Item code" is not taken for the name
  for (let sure = 0; sure < 5; sure++) {
    for (const { id } of COLUMNS) {
      const pattern = HEADINGS[id][sure];
      if (!pattern || map[id] !== undefined) continue;
      const at = heads.findIndex((h, i) => !taken.has(i) && pattern.test(h));
      if (at >= 0) {
        map[id] = at;
        taken.add(at);
      }
    }
  }
  return map;
}

/** The first row is a heading when it names a column we know and holds no price. */
export const hasHeading = (table: Table) => guessColumns(table[0]).name !== undefined;

// ==========================================
// THE ITEMS
// ==========================================

/** "₵1,200.50", "1 200,5", "GHS 12" → a number. NaN when there is none. */
export function readNumber(text: string): number {
  let t = text.replace(/[^\d.,-]/g, "");
  if (!/\d/.test(t)) return NaN;
  const dot = t.lastIndexOf(".");
  const comma = t.lastIndexOf(",");
  if (dot >= 0 && comma >= 0) t = dot > comma ? t.replace(/,/g, "") : t.replace(/\./g, "").replace(",", ".");
  else if (comma >= 0) t = /^-?\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, "") : t.replace(",", ".");
  return Number(t);
}

/** A date cell: as printed on a pack, or the day number Excel keeps. */
function readDate(text: string): string {
  const n = Number(text);
  if (n > 30000 && n < 80000) return new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 10);
  const plain = readExpiry(text);
  if (plain) return plain;
  const t = parseDateValue(text);
  if (isNaN(t)) return "";
  const d = new Date(t);
  return readExpiry(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`);
}

/** A barcode Excel turned into a number: "6.00109E+12" cannot be read back, "6001087000012.0" can. */
const readCode = (text: string) => (/e\+/i.test(text) ? "" : text.replace(/\.0+$/, "").replace(/\s+/g, ""));

const same = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

export const kindName = (name: string, size?: string, colour?: string) => [name, size, colour].filter(Boolean).join(" · ");

/** A short code for an item that came without one: "BEV-4821". */
export const makeSku = (category: string, n: number) => `${(category.replace(/[^a-z]/gi, "") || "GEN").slice(0, 3).toUpperCase()}-${String(n).padStart(4, "0")}`;

export type RowProblem = "no-name" | "no-price" | "twice";

export interface ImportPlan {
  fresh: NewProduct[];
  changes: Array<{ id: number; name: string; change: Partial<Product> }>;
  /** Rows that say what is on record already. */
  same: number;
  problems: Array<{ row: number; name: string; why: RowProblem }>;
}

/**
 * Turns the rows into items. A row belongs to an item that is there when the barcode, the
 * code or the whole name is the same; only the facts the file has are changed on it.
 */
export function planImport(table: Table, map: Mapping, products: Product[], group: () => string): ImportPlan {
  const plan: ImportPlan = { fresh: [], changes: [], same: 0, problems: [] };
  const byBarcode = new Map(products.filter(p => p.barcode).map(p => [p.barcode!, p]));
  const bySku = new Map(products.filter(p => p.sku).map(p => [same(p.sku), p]));
  const byName = new Map(products.map(p => [same(p.name), p]));
  const groups = new Map(products.filter(p => p.group).map(p => [same(p.groupName || ""), p.group!]));
  const seen = new Set<string>();
  const used = new Set(products.map(p => same(p.sku)));
  let next = products.length + 1;

  table.slice(hasHeading(table) ? 1 : 0).forEach((cells, i) => {
    const row = i + (hasHeading(table) ? 2 : 1);
    const cell = (c: Column) => (map[c] === undefined ? "" : (cells[map[c]!] || "").replace(/^'(?=[=+@-])/, "").trim());
    const number = (c: Column) => {
      const n = readNumber(cell(c));
      return isNaN(n) || n < 0 ? undefined : n;
    };
    const [size, colour, baseName] = [cell("size"), cell("colour"), cell("name")];
    const name = size || colour ? (baseName.endsWith([size, colour].filter(Boolean).join(" · ")) ? baseName : kindName(baseName, size, colour)) : baseName;
    if (!baseName) return void plan.problems.push({ row, name: cells.find(Boolean) || "", why: "no-name" });
    const barcode = readCode(cell("barcode"));
    const sku = cell("sku");
    if (seen.has(same(name)) || (barcode && seen.has(`#${barcode}`))) return void plan.problems.push({ row, name, why: "twice" });
    seen.add(same(name));
    if (barcode) seen.add(`#${barcode}`);

    const facts: Partial<Product> = {
      sellPrice: number("sellPrice") || undefined,
      buyPrice: number("buyPrice"),
      stock: number("stock"),
      min: number("min"),
      unit: cell("unit") || undefined,
      category: cell("category") || undefined,
      barcode: barcode || undefined,
      packSize: (number("packSize") || 0) > 1 ? number("packSize") : undefined,
    };
    const known = (barcode && byBarcode.get(barcode)) || (sku && bySku.get(same(sku))) || byName.get(same(name));
    if (known) {
      if (known.type === "service") delete facts.stock;
      const change = Object.fromEntries(Object.entries(facts).filter(([k, v]) => v !== undefined && v !== known[k as keyof Product])) as Partial<Product>;
      if (same(known.name) !== same(name)) Object.assign(change, { name, nameBn: name });
      if (Object.keys(change).length) plan.changes.push({ id: known.id, name: known.name, change });
      else plan.same++;
      return;
    }
    if (!facts.sellPrice) return void plan.problems.push({ row, name, why: "no-price" });
    let code = sku;
    while (!code || used.has(same(code))) code = makeSku(facts.category || "General", next++);
    used.add(same(code));
    const kind = size || colour;
    const base = kind && baseName !== name ? baseName : kind ? baseName.slice(0, -(" · " + [size, colour].filter(Boolean).join(" · ")).length) : "";
    if (kind && !groups.has(same(base))) groups.set(same(base), group());
    plan.fresh.push({
      name,
      nameBn: name,
      sku: code,
      category: facts.category || "General",
      buyPrice: facts.buyPrice ?? 0,
      sellPrice: facts.sellPrice,
      stock: facts.stock ?? 0,
      min: facts.min ?? 5,
      unit: facts.unit || "pcs",
      type: "goods",
      barcode: facts.barcode,
      packSize: facts.packSize,
      ...(kind ? { group: groups.get(same(base)), groupName: base, size: size || undefined, colour: colour || undefined } : {}),
      batchNo: cell("batchNo") || undefined,
      expiry: readDate(cell("expiry")) || undefined,
    });
  });
  return plan;
}

/** The whole item list as a file that can be read back in. */
export function exportItems(products: Product[]): string {
  return toCsv([
    ["Name", "Size", "Colour", "SKU", "Barcode", "Category", "Buying price", "Selling price", "In stock", "Unit", "Low stock at", "Stock value"],
    ...products.map(p => [
      p.groupName || p.name, p.size, p.colour, p.sku, p.barcode, p.category, Math.round(p.buyPrice * 100) / 100, p.sellPrice, p.stock, p.unit, p.min, Math.round(p.sellPrice * p.stock * 100) / 100,
    ]),
  ]);
}

/** An example to fill in. */
export const SAMPLE_CSV = toCsv([
  ["Name", "Size", "Colour", "Barcode", "Category", "Buying price", "Selling price", "In stock", "Unit", "Low stock at", "Batch no", "Expires"],
  ["Milo 400g", "", "", "6001087000012", "Beverages", 38, 45, 24, "tin", 10, "", ""],
  ["Paracetamol 500mg", "", "", "", "Medicine", 3, 5, 60, "pack", 20, "A12", "06/2027"],
  ["T-shirt", "M", "Red", "", "Clothes", 35, 60, 8, "pcs", 2, "", ""],
  ["T-shirt", "L", "Red", "", "Clothes", 35, 60, 5, "pcs", 2, "", ""],
]);
