/**
 * Tests for reading a list of items from a file (src/utils/itemImport.ts): the
 * separators, numbers, headings and Excel sheets people really have, and which
 * rows become new items, changes, or problems.
 */

import { deflateRawSync } from "node:zlib";
import {
  exportItems, guessColumns, parseCsv, planImport, readNumber, readTable, SAMPLE_CSV, toCsv, type Table,
} from "../src/utils/itemImport.ts";
import { expiryText, readExpiry, typeExpiry } from "../src/utils/stock.ts";
import type { Product } from "../src/context/AppContext.tsx";

let passed = 0;
let failed = 0;
function assert(condition: boolean, testName: string, details?: unknown) {
  if (condition) {
    passed++;
    console.log(`  ✓ PASS: ${testName}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${testName}`, details ?? "");
  }
}
/** Key order does not matter. */
const text = (v: unknown) =>
  JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([m], [n]) => (m < n ? -1 : 1))) : x));
const same = (a: unknown, b: unknown) => text(a) === text(b);
const item = (id: number, name: string, more: Partial<Product> = {}): Product => ({
  id, name, nameBn: name, sku: `P-${id}`, category: "Grocery", buyPrice: 10, sellPrice: 15, stock: 20, min: 5, unit: "pcs", status: "in-stock", ...more,
});
let groups = 0;
const plan = (table: Table, products: Product[] = []) => planImport(table, guessColumns(table[0]), products, () => `g${++groups}`);

/** A zip with these files in it, the way Excel packs a sheet. */
function zip(files: Record<string, string>): Uint8Array {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const body = deflateRawSync(Buffer.from(text));
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(8, 8);
    head.writeUInt32LE(body.length, 18);
    head.writeUInt32LE(Buffer.byteLength(text), 22);
    head.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(Buffer.byteLength(text), 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    parts.push(head, Buffer.from(name), body);
    list.push(entry, Buffer.from(name));
    at += 30 + name.length + body.length;
  }
  const directory = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, directory, end]);
}

console.log("\n1. Reading CSV");
{
  assert(same(parseCsv('Name,Price\r\n"Rice, 5kg","1,200"\n"6"" nail",3'), [["Name", "Price"], ["Rice, 5kg", "1,200"], ['6" nail', "3"]]), "Commas and quotes inside a cell");
  assert(same(parseCsv("Name;Price\nMilo;45,50\n"), [["Name", "Price"], ["Milo", "45,50"]]), "Semicolons, as Excel saves them in many countries");
  assert(same(parseCsv("Name\tPrice\nMilo\t45"), [["Name", "Price"], ["Milo", "45"]]), "Tabs");
  assert(same(parseCsv('"Two\nlines",1'), [["Two\nlines", "1"]]), "A line break inside a cell");
  const back = parseCsv(toCsv([["Soap, blue", 'a "b"', "=1+1", -5, "-ish"]]).slice(1));
  assert(same(back, [["Soap, blue", 'a "b"', "'=1+1", "-5", "'-ish"]]), "Written and read back; a formula stays text", back);
  const old = await readTable(new Blob([Buffer.from([0x4e, 0x61, 0x6d, 0x65, 0x0a, 0x43, 0x61, 0x66, 0xe9])]));
  assert(same(old, [["Name"], ["Café"]]), "An older Windows file keeps its letters", old);
  assert((await readTable(new Blob(["\n\n , \n"]))) === "empty", "Nothing in it");
  assert((await readTable(new Blob([Buffer.from([0xd0, 0xcf, 0x11, 0xe0])]))) === "old-excel", "The old .xls is recognised");
  assert((await readTable(new Blob([Buffer.from([0x50, 0x4b, 3, 4, 1, 2, 3])]))) === "unreadable", "A broken file is not a crash");
  assert((await readTable(new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13])]))) === "unreadable", "Nor is a picture");
}

console.log("\n2. Numbers, dates and headings");
{
  const numbers: Array<[string, number]> = [["₵1,200.50", 1200.5], ["1.200,50", 1200.5], ["1 200,5", 1200.5], ["GHS 12", 12], ["1,200", 1200], ["12,5", 12.5], ["-3", -3], ["0", 0]];
  numbers.forEach(([t, n]) => assert(readNumber(t) === n, `"${t}" is ${n}`, readNumber(t)));
  assert(isNaN(readNumber("free")), "A word is not a number");
  assert(readExpiry("06/27") === "2027-06-30" && readExpiry("02/2028") === "2028-02-29", "A month means its last day");
  assert(readExpiry("15/06/27") === "2027-06-15" && readExpiry("2027-06-15") === "2027-06-15", "A day");
  assert(readExpiry("31/02/27") === "" && readExpiry("13/27") === "" && readExpiry("soon") === "" && readExpiry("") === "", "Not a date");
  assert(expiryText("2027-06-30") === "Jun 2027" && expiryText("2027-06-15") === "15 Jun 2027", "Shown the way it is printed");
  const typed = (keys: string) => [...keys].reduce((t, k) => typeExpiry(t + k), "");
  const dates: Array<[string, string]> = [["0627", "06/27"], ["062027", "06/2027"], ["150627", "15/06/27"], ["15062027", "15/06/2027"], ["6/27", "06/27"], ["5/6/27", "05/06/27"], ["06/2027", "06/2027"]];
  dates.forEach(([keys, want]) => assert(typed(keys) === want && readExpiry(typed(keys)) !== "", `Typing ${keys} gives ${want}`, typed(keys)));
  const map = guessColumns(["Item Code", "Product Name", "Cost Price", "Unit Price (GHS)", "Qty", "UOM", "Re-order Level", "EAN-13"]);
  assert(same(map, { name: 1, sellPrice: 3, buyPrice: 2, stock: 4, unit: 5, barcode: 7, sku: 0, min: 6 }), "Another program's headings", map);
  assert(same(guessColumns(["Description", "Price", "Purchase price", "Stock on hand"]), { name: 0, sellPrice: 1, buyPrice: 2, stock: 3 }), "And another's", guessColumns(["Description", "Price", "Purchase price", "Stock on hand"]));
  assert(guessColumns(["12", "Rice", "50"]).name === undefined, "No heading at all");
}

console.log("\n3. New, changed, and what cannot be used");
{
  const shop = [item(1, "Milo 400g", { barcode: "600100", sellPrice: 40 }), item(2, "Key Soap"), item(3, "Haircut", { type: "service", stock: 0 })];
  const p = plan([
    ["Name", "Barcode", "Price", "Cost", "Stock", "Category"],
    ["MILO 400G tin", "600100", "45", "", "", ""],
    ["key  soap", "", "15", "10", "20", ""],
    ["Haircut", "", "50", "", "9", ""],
    ["Sugar 1kg", "600200", "18.5", "14", "30", "Grocery"],
    ["Sugar 1kg", "", "19", "", "", ""],
    ["Bread", "", "", "", "", ""],
    ["", "", "5", "", "", ""],
  ], shop);
  assert(same(p.changes.map(c => [c.id, c.change]), [[1, { sellPrice: 45, name: "MILO 400G tin", nameBn: "MILO 400G tin" }], [3, { sellPrice: 50 }]]), "Found by barcode and by name; only what is in the file changes", p.changes);
  assert(p.same === 1, "Key Soap is already like that", p.same);
  assert(p.fresh.length === 1 && p.fresh[0].name === "Sugar 1kg" && p.fresh[0].sellPrice === 18.5 && p.fresh[0].stock === 30 && p.fresh[0].sku === "GRO-0004", "Sugar is new", p.fresh);
  assert(same(p.problems.map(x => [x.row, x.why]), [[6, "twice"], [7, "no-price"], [8, "no-name"]]), "Three rows cannot be used, by their number in the file", p.problems);
}

console.log("\n4. Sizes, colours and dates");
{
  const table = parseCsv(SAMPLE_CSV.slice(1));
  const p = plan(table);
  assert(p.fresh.length === 4 && p.problems.length === 0, "The example file is read as it is", p.problems);
  assert(p.fresh[1].batchNo === "A12" && p.fresh[1].expiry === "2027-06-30", "Batch and date", p.fresh[1]);
  const shirts = p.fresh.slice(2);
  assert(shirts[0].name === "T-shirt · M · Red" && shirts[0].group === shirts[1].group && !!shirts[0].group && shirts[0].groupName === "T-shirt", "Two sizes of one shirt belong together", shirts);
  const kept = p.fresh.map((f, i) => ({ ...f, id: i + 1, status: "in-stock" }) as Product);
  const again = plan(parseCsv(exportItems(kept).slice(1)), kept);
  assert(again.fresh.length === 0 && again.changes.length === 0 && again.same === 4 && again.problems.length === 0, "What the app writes it reads back with nothing changed", again);
  const more = plan([["Name", "Size", "Colour", "Price"], ["T-shirt", "XL", "Red", "60"]], kept);
  assert(more.fresh[0].group === kept[2].group, "A new size joins the shirts that are there", more.fresh);
  assert(plan([["Name", "Price", "Expires"], ["Syrup", "5", "46568"]]).fresh[0].expiry === "2027-06-30", "A date the way Excel keeps it", plan([["Name", "Price", "Expires"], ["Syrup", "5", "46568"]]).fresh[0].expiry);
  assert(plan([["Name", "Price", "Barcode"], ["Syrup", "5", "6.00109E+12"]]).fresh[0].barcode === undefined, "A barcode Excel has rounded is left out");
}

console.log("\n5. An Excel sheet");
{
  const file = zip({
    "xl/workbook.xml": '<workbook><sheets><sheet name="Items" sheetId="1" r:id="rId3"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Target="styles.xml"/><Relationship Id="rId3" Target="worksheets/sheet7.xml"/></Relationships>',
    "xl/sharedStrings.xml": "<sst><si><t>Name</t></si><si><t>Price</t></si><si><r><t>Fish &amp; </t></r><r><t xml:space=\"preserve\">chips</t></r></si></sst>",
    "xl/worksheets/sheet7.xml":
      '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"/><row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3" s="4"/><c r="C3"><v>12.5</v></c></row><row r="4"><c r="A4" t="inlineStr"><is><t>Tea</t></is></c><c r="C4"><f>1+2</f><v>3</v></c></row></sheetData></worksheet>',
  });
  const table = await readTable(new Blob([file as BlobPart]));
  assert(same(table, [["Name", "", "Price"], ["Fish & chips", "", "12.5"], ["Tea", "", "3"]]), "Shared and inline text, empty cells, formulas", table);
}

console.log(`\nResults: ${passed} passed, ${failed} failed.\n`);
if (failed > 0) process.exit(1);
