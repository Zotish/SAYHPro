/**
 * Tests for an owner's own shops: goods sent from one to another
 * (src/utils/sendStock.ts), a backup read back (src/utils/backup.ts), an empty
 * shop (src/utils/emptyShop.ts) and its VAT months (src/utils/vatMonths.ts).
 */

import { backupName, backupText, readBackup } from "../src/utils/backup.ts";
import { emptyRecords } from "../src/utils/emptyShop.ts";
import { buildBalanceSheet, type BooksData } from "../src/utils/financialStatements.ts";
import { sendOut, takeIn, worthOf } from "../src/utils/sendStock.ts";
import type { Batch } from "../src/utils/stock.ts";
import { vatMonths } from "../src/utils/vatMonths.ts";
import { isList, RECORD_NAMES } from "../src/sync/records.ts";
import type { LedgerEntry, NotificationItem, Product, Sale } from "../src/context/AppContext.tsx";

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

const product = (id: number, name: string, buyPrice: number, stock: number, more: Partial<Product> = {}): Product => ({
  id, name, nameBn: name, sku: `P-${id}`, category: "Grocery", buyPrice, sellPrice: buyPrice * 1.3, stock, min: 5, unit: "pcs", status: "in-stock", ...more,
});
const profile = { shopName: "Second Shop", ownerName: "Ama", phone: "0244123456" };
const now = new Date(2026, 11, 25, 12).getTime();

console.log("\n1. Goods leave one shop");
{
  const products = [product(1, "Rice 5 kg", 60, 20), product(2, "Soap", 5, 3), product(3, "Delivery", 0, 0, { type: "service" })];
  const batches: Batch[] = [
    { id: 11, productId: 1, no: "A", expiry: "2027-01-31", qty: 8 },
    { id: 12, productId: 1, no: "B", expiry: "2027-06-30", qty: 10 },
  ];
  const out = sendOut(products, batches, [{ id: 1, qty: 12 }, { id: 2, qty: 9 }, { id: 3, qty: 1 }, { id: 1, qty: 5 }], now);
  assert(out.products[0].stock === 8 && out.products[1].stock === 0, "stock goes down here", out.products.map(p => p.stock));
  assert(out.products[1].status === "out-of-stock" && out.products[0].status === "in-stock", "the marks follow the stock");
  assert(out.sent.length === 2 && out.sent[1].qty === 3, "no more goes than there is, services stay, an item goes once", out.sent.map(s => s.qty));
  const going = out.sent[0].batches;
  assert(going.reduce((n, b) => n + b.qty, 0) <= 12 && going[0].no === "A" && going[0].qty === 8, "the batch that expires first goes first", going);
  assert(out.batches.filter(b => b.productId === 1).reduce((n, b) => n + b.qty, 0) + going.reduce((n, b) => n + b.qty, 0) === 18, "no batch unit is lost");
  assert(worthOf(out.sent) === 12 * 60 + 3 * 5, "worth what they cost", worthOf(out.sent));
  assert(sendOut(products, batches, [{ id: 2, qty: 0 }, { id: 99, qty: 1 }], now).sent.length === 0, "nothing goes for zero or an unknown item");

  console.log("\n2. And arrive in the other");
  const there = { ...emptyRecords(profile), products: [product(7, " rice  5 KG ", 58, 4)] };
  const became = takeIn(there, out.sent, "First Shop", new Date(now));
  const goods = became.products as Product[];
  const rice = goods.find(p => p.id === 7)!;
  const soap = goods.find(p => p.name === "Soap")!;
  assert(goods.length === 2 && rice.stock === 16, "an item with the same name gets the goods", goods.map(p => [p.id, p.stock]));
  const leftAt = out.sent.find(x => x.item.name !== soap!.name)!.item.buyPrice;
  assert(Math.abs(rice.buyPrice - (4 * 58 + 12 * leftAt) / 16) < 1e-9, "each unit counts at the average of here and there", [rice.buyPrice, leftAt]);
  assert(!!soap && soap.stock === 3 && soap.id !== 2 && soap.sellPrice === 6.5, "an item it did not have comes along, with a new id", soap);
  const got = became.batches as Batch[];
  assert(got.length === going.length && got.every(b => b.productId === 7) && got.find(b => b.no === "A")?.expiry === "2027-01-31" && got.find(b => b.no === "A")?.qty === 8, "the dates come along", got);
  const entry = (became.ledger as LedgerEntry[])[0];
  assert(entry.kind === "capital_kind" && Math.abs(entry.amount - (12 * leftAt + 3 * 5)) < 1e-9, "the owner put these goods in, at what they were worth there", entry);
  assert(/First Shop/.test((became.notifications as NotificationItem[])[0].title), "the shop is told");
  const at = (records: { products?: unknown; ledger?: unknown }) =>
    buildBalanceSheet({
      sales: [], expenses: [], purchases: [], customers: [], suppliers: [], accounts: [], fixedAssets: [],
      products: records.products, ledger: records.ledger || [], openingCapital: 4 * 58, openedAt: "2026-01-01T00:00:00.000Z",
    } as unknown as BooksData).difference;
  assert(Math.abs(at(there)) < 0.005 && Math.abs(at(became)) < 0.005, "the balance sheet there still balances", [at(there), at(became)]);
  const again = takeIn({ ...there, ...became }, [{ item: product(1, "Bread", 10, 5, { barcode: "600123" }), qty: 1, batches: [] }], "First Shop");
  const more = takeIn({ ...there, ...again }, [{ item: product(1, "Bread loaf", 10, 5, { barcode: "600123" }), qty: 2, batches: [] }], "First Shop");
  assert((more.products as Product[]).filter(p => p.barcode === "600123").length === 1, "the same barcode is the same item");
}

console.log("\n3. An empty shop");
{
  const empty = emptyRecords(profile);
  assert(RECORD_NAMES.every(name => empty[name] !== undefined), "every kind of record is there", RECORD_NAMES.filter(name => empty[name] === undefined));
  assert(["products", "sales", "customers", "suppliers", "expenses", "purchases", "employees"].every(name => (empty[name as "sales"] as unknown[]).length === 0), "no demo item, sale or person");
  assert((empty.accounts as Array<{ balance: number }>).every(a => a.balance === 0), "no money in the accounts");
}

console.log("\n4. A backup and back");
{
  const records = { ...emptyRecords(profile), products: [product(1, "Rice", 60, 20)], sales: [{ id: 5, grandTotal: 10 }], smsBalance: 7, messagesRead: ["a"] };
  const back = readBackup(backupText(records))!;
  assert(!!back && back.shopName === "Second Shop" && !!back.at, "whose it is and when it was made");
  assert(RECORD_NAMES.every(name => JSON.stringify(back.records[name]) === JSON.stringify(records[name])), "every record comes back the same", RECORD_NAMES.filter(name => JSON.stringify(back.records[name]) !== JSON.stringify(records[name])));
  const old = readBackup(JSON.stringify({ settings: { shopName: "Old" }, products: records.products, sales: [] }))!;
  assert(!!old && old.records.customers === undefined, "a file from before every list was in it works");
  assert([" ", "[]", "{}", "null", '{"products":[]}', '{"products":[1],"settings":{}}', '{"products":[{"name":"x"}],"settings":{}}', '{"products":[],"settings":[]}', '{"products":[],"settings":{},"smsBalance":"7"}'].every(t => readBackup(t) === null), "anything else is turned away");
  assert(readBackup(JSON.stringify({ products: [], settings: {}, extra: 1 }))!.records["extra" as "sales"] === undefined, "what the app does not know is left out");
  assert(/^ama-s-shop-backup-\d{4}-\d\d-\d\d\.json$/.test(backupName("Ama’s Shop ")) && /^shop-backup/.test(backupName("ɔɔ")), "a file name that works everywhere", backupName("Ama’s Shop "));
  assert(RECORD_NAMES.filter(isList).length > 20, "lists and single records are told apart");
}

console.log("\n5. The VAT months of a real shop");
{
  const at = new Date(2026, 11, 25, 12);
  const sale = (day: Date, total: number, vat: number) => ({ createdAt: day.toISOString(), grandTotal: total, tax: vat ? { vat, nhil: 0, getfund: 0, total: vat } : undefined }) as unknown as Sale;
  const months = vatMonths([sale(new Date(2026, 9, 3, 9), 120, 20), sale(new Date(2026, 9, 31, 23, 59), 60, 10), sale(new Date(2026, 11, 1, 0, 1), 240, 40), sale(new Date(2026, 11, 2), -120, -20)], [], at);
  assert(months.map(m => m.id).join() === "VAT-2026-12,VAT-2026-11,VAT-2026-10", "every month since the first sale, newest first", months.map(m => m.id));
  assert(months[2].turnover === 180 && months[2].netPayable === 30, "a month holds its own sales", months[2]);
  assert(months[0].running === true && !months[1].running && months[0].netPayable === 20, "returned goods take their VAT back; this month still runs", months[0]);
  assert(months[1].netPayable === 0, "a month without sales owes nothing");
  const none = vatMonths([], [], at);
  assert(none.length === 1 && none[0].month === "December" && none[0].netPayable === 0, "a new shop has this month only", none);
}

console.log(`\nTest Results: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
