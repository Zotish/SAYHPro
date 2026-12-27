/**
 * Tests for the tools around the till and the shelf: points, barcodes and scale
 * codes, add-ons, carts put aside, goods ordered, the stock counted, goods made
 * from parts, the history of an item, hours at work and the report of a shift.
 */

import zxing from "@zxing/library";
import { addOnsKey, addOnsPrice, addOnsText, setsOf, type AddOnSet } from "../src/utils/addOns.ts";
import { barsOf, checkDigit, inUnit, isEan13, isMeasured, isWeighed, readScaleCode, scaleCode, scaleNumber } from "../src/utils/barcodes.ts";
import { asHeld, cartTotal, inCart, lineKey, linesNow, WALK_IN } from "../src/utils/cart.ts";
import { itemHistory, type StockMove } from "../src/utils/itemHistory.ts";
import { PAPERS, labelCode, stripeDots } from "../src/utils/labels.ts";
import { canMake, make, partsCost } from "../src/utils/parts.ts";
import { cardOf, customerByCard, pointsEarned, pointsToUse } from "../src/utils/points.ts";
import { cameOf, dayKey, keyDay, orderState, orderText, orderTotal, restOf, type PurchaseOrder } from "../src/utils/purchaseOrders.ts";
import { planReturn, returnRecord } from "../src/utils/returns.ts";
import { shiftReport } from "../src/utils/shiftReport.ts";
import { countResult, stockAfterCount, toCount, type CountLine } from "../src/utils/stockCount.ts";
import { leftToSell, wholeLeft, type Batch } from "../src/utils/stock.ts";
import { atWork, clockText, hoursText, timeOn, workedIn, type TimeEntry } from "../src/utils/timeClock.ts";
import type { CartItem, DrawerCount, MenuItem, Product, Purchase, Sale } from "../src/context/AppContext.tsx";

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
const is = <T,>(got: T, want: T, testName: string) => assert(Object.is(got, want), testName, { got, want });
const same = (got: unknown, want: unknown, testName: string) => assert(JSON.stringify(got) === JSON.stringify(want), testName, { got, want });
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const iso = (t: number) => new Date(t).toISOString();

const product = (id: number, stock: number, buyPrice: number, more: Partial<Product> = {}) =>
  ({ id, name: `Item ${id}`, nameBn: "", sku: `S-${id}`, category: "Grocery", sellPrice: buyPrice * 2, buyPrice, stock, min: 5, unit: "pcs", type: "goods", status: "in-stock", ...more }) as Product;

console.log("\n1. Points");
{
  is(pointsEarned(250, 1), 2.5, "One percent of the sale");
  is(pointsEarned(99.99, 3), 3, "Rounded to two decimals");
  is(pointsEarned(250, 0), 0, "A shop that gives none");
  is(pointsEarned(250), 0, "…or never set it");
  is(pointsEarned(-20, 5), 0, "Nothing on a return");
  is(pointsToUse({ points: 12.5 }, 200), 12.5, "All of them on a larger bill");
  is(pointsToUse({ points: 30 }, 8.4), 8.4, "Never more than there is to pay");
  is(pointsToUse({ points: -4 }, 50), 0, "None when they are below zero");
  is(pointsToUse(undefined, 50), 0, "Nobody has none");
  const people = [{ id: 7, name: "Ama" }, { id: 8, name: "Kojo", card: "ab-55 " }, { id: 1766840000000123, name: "Efua" }];
  is(cardOf(people[0]), "HC000007", "A card number of their own");
  is(customerByCard("hc000007", people)?.name, "Ama", "Found by it");
  is(customerByCard(" AB-55", people)?.name, "Kojo", "Found by the card that was scanned");
  is(customerByCard("HC000008", people), undefined, "…which takes the place of the number");
  is(customerByCard(cardOf(people[2]), people)?.name, "Efua", "Long numbers too");
  is(cardOf(people[2]).length, 12, "…without stripes too fine to scan");
  is(customerByCard("", people), undefined, "An empty scan is nobody");
}

console.log("\n2. Points go back with the goods");
{
  const sale = {
    id: "s1", invoiceNo: "INV-1", customer: "Ama", items: [{ name: "Item 1", nameBn: "", productId: 1, qty: 4, price: 25, buyPrice: 10, discount: 0 }],
    subtotal: 100, discount: 20, cashDiscount: 20, vat: 0, grandTotal: 80, paid: 80, due: 0, paymentMethod: "cash", date: "", time: "", status: "completed", pointsUsed: 20, pointsEarned: 0.8, cogs: 40,
  } as Sale;
  const goods = [product(1, 10, 10)];
  const one = planReturn(sale, [1], { sales: [sale], products: goods })!;
  is(one.total, 20, "One of four: a quarter of what was paid");
  is(one.pointsUsed, 5, "…a quarter of the points comes back");
  is(one.pointsEarned, 0.2, "…and a quarter of the new ones goes");
  const back = { ...sale, ...returnRecord(one), id: "r1", returnOf: "s1" } as Sale;
  is(back.pointsUsed, -5, "On the return they are below zero");
  const rest = planReturn(sale, [4], { sales: [sale, back], products: goods })!;
  is(rest.pointsUsed, 15, "The last return takes exactly what is left");
  is(Math.round((rest.pointsEarned + one.pointsEarned) * 100) / 100, 0.8, "…of both");
  const plain = returnRecord(planReturn({ ...sale, pointsUsed: undefined, pointsEarned: undefined }, [1], { sales: [], products: goods })!);
  is(plain.pointsUsed, undefined, "A sale without points: a return without them");
}

console.log("\n3. Barcodes, read back by a real reader");
{
  const { BarcodeFormat, BinaryBitmap, DecodeHintType, HybridBinarizer, MultiFormatReader, RGBLuminanceSource } = zxing;
  type Format = "EAN_13" | "EAN_8" | "CODE_128";
  /** Draws the stripes as a picture and lets a barcode reader read it. */
  const read = (bars: string, format: Format) => {
    const quiet = 12;
    const scale = 3;
    const width = (bars.length + quiet * 2) * scale;
    const height = 60;
    const grey = new Uint8ClampedArray(width * height).fill(255);
    for (let x = 0; x < bars.length * scale; x++) if (bars[Math.floor(x / scale)] === "1") for (let y = 0; y < height; y++) grey[y * width + quiet * scale + x] = 0;
    const reader = new MultiFormatReader();
    reader.setHints(new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat[format]]]]));
    return reader.decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(grey, width, height)))).getText();
  };
  const tried = (bars: string, format: Format) => {
    try {
      return read(bars, format);
    } catch (e) {
      return `not read: ${(e as Error).name}`;
    }
  };
  is(checkDigit("400638133393"), 1, "The last digit of a code on a pack");
  is(isEan13("4006381333931"), true, "A real code from a pack");
  is(isEan13("4006381333932"), false, "One digit wrong");
  for (const code of ["4006381333931", "5449000000996", "9780201379624"]) is(tried(barsOf(code), "EAN_13"), code, `EAN-13 ${code}`);
  is(tried(barsOf("96385074"), "EAN_8"), "96385074", "EAN-8");
  is(tried(barsOf("036000291452"), "EAN_13"), "036000291452", "UPC-A");
  for (const code of ["GRO-012", "HC000007", "HC1766840000000123", "89411000112", "BEV-005-XL-RED", "12", "A1234B", "123456", "a b~!", "1234567"])
    is(tried(barsOf(code), "CODE_128"), code, `Code 128 ${code}`);
  is(barsOf("Ɛmo"), "", "Letters no barcode has: nothing is drawn");
  is(barsOf("4006381333931").length, 95, "95 stripes wide");
  const all = Array.from({ length: 300 }, (_, i) => `X${(i * 7919) % 100000}-${i}`);
  is(all.filter(c => tried(barsOf(c), "CODE_128") !== c).length, 0, "Three hundred made-up codes are all read back");
  const packs = Array.from({ length: 200 }, (_, i) => String(400000000000 + i * 1234567891).slice(0, 12)).map(b => b + checkDigit(b));
  is(packs.filter(c => tried(barsOf(c), "EAN_13") !== c).length, 0, "Two hundred pack codes too");
}

console.log("\n4. Codes from a scale");
{
  is(scaleNumber("42"), "00042", "The number of an item has five digits");
  is(scaleNumber("123456"), "", "Six are too many");
  const code = scaleCode("42", 350);
  is(isEan13(code), true, "A code with a right check digit");
  same(readScaleCode(code), { item: "00042", grams: 350 }, "Read back: the item and its weight");
  is(readScaleCode("4006381333931"), null, "A code from a pack is not one");
  is(readScaleCode(code.slice(0, 12) + ((Number(code[12]) + 1) % 10)), null, "A wrong check digit is not one");
  is(readScaleCode(scaleCode("42", 0)), null, "Nor one without a weight");
  is(inUnit(350, "kg"), 0.35, "350 g of what is sold by the kilo");
  is(inUnit(350, "g"), 350, "…or by the gram");
  is(isMeasured("kg"), true, "Kilos can be split");
  is(isMeasured("pcs"), false, "Pieces cannot");
  is(isMeasured("5kg Bag"), false, "A bag of five kilos is one bag");
  is(isWeighed("litre"), false, "A scale does not print litres");
  is(leftToSell(product(1, 2.45, 10, { unit: "kg" })), 2.45, "All of what is weighed can be sold");
  is(leftToSell(product(1, 2.45, 10)), wholeLeft(product(1, 2.45, 10)), "Only whole pieces");
  is(leftToSell(product(1, 0, 10, { type: "service", unit: "kg" })), Infinity, "A service never runs out");
}

console.log("\n5. Add-ons, and the cart");
{
  const sets: AddOnSet[] = [
    { id: "a", name: "Extras", options: [{ id: "1", name: "Extra meat", price: 10 }, { id: "2", name: "Egg", price: 5.5 }] },
    { id: "b", name: "Empty", options: [] },
  ];
  const [meat, egg] = sets[0].options;
  same(setsOf({ addOns: ["b", "gone", "a"] }, sets).map(s => s.id), ["a"], "Only sets that are there, with something in them");
  same(setsOf(undefined, sets), [], "An item without any");
  is(addOnsPrice([meat, egg]), 15.5, "Their prices together");
  is(addOnsText([meat, egg]), "Extra meat, Egg", "Their names");
  is(addOnsKey(4, [egg, meat]), addOnsKey(4, [meat, egg]), "The same choice in another order is the same line");
  is(addOnsKey(4, []), "4", "Without any it is the item");
  const line = (id: number, qty: number, price: number, more: Partial<CartItem> = {}) => ({ id, name: `Item ${id}`, nameBn: "", qty, price, originalPrice: price, discount: 0, ...more }) as CartItem;
  const rice = product(1, 5, 20);
  const lines = [line(1, 2, 40), line(1, 2, 50, { addOns: [meat] })];
  is(lineKey(lines[0]) === lineKey(lines[1]), false, "With extra meat it is a line of its own");
  is(inCart(lines, 1), 4, "Four of the item in all");
  is(inCart(lines, 1, lineKey(lines[1])), 2, "…two without the line that is open");
  const now = linesNow([line(1, 3, 40), line(1, 4, 50, { addOns: [meat] })], [rice]);
  same(now.map(l => l.qty), [3, 2], "Both lines together take no more than there is");
  is(now[1].originalPrice, 50, "The list price has the add-on in it");
  is(linesNow([line(1, 1, 50, { addOns: [meat] })], [{ ...rice, sellPrice: 44 }])[0].price, 54, "A new price of the item keeps the add-on");
  is(linesNow([line(1, 1, 45, { originalPrice: 50, addOns: [meat] })], [rice])[0].discount, 5, "A price agreed for it stays");
  is(linesNow([line(2, 0.35, 40)], [product(2, 0.2, 10, { unit: "kg", sellPrice: 40 })])[0].qty, 0.2, "Weighed goods: what is left of them");
  const cart = { lines: [line(1, 2, 40, { image: "data:long" })], customer: WALK_IN, customerPhone: "", discount: 5, paymentMethod: "cash" as const, cashGiven: "" };
  is(cartTotal(cart), 75, "What a cart put aside comes to");
  is(asHeld(cart).lines[0].image, undefined, "Its photos are left out");
  is(linesNow(asHeld(cart).lines, [{ ...rice, image: "/rice.jpg" }])[0].image, "/rice.jpg", "…and are there again when it is opened");
}

console.log("\n6. Goods ordered");
{
  const order: PurchaseOrder = { id: "PO-1001", supplier: "Nestlé", at: iso(at(2026, 12, 20)), items: [{ product: "Milo", productId: 5, qty: 24, cost: 32 }, { product: "Cups", qty: 10, cost: 2 }] };
  const came = (items: Purchase["items"], orderId = "PO-1001") => ({ orderId, items });
  is(orderTotal(order.items), 788, "What it comes to");
  is(orderState(order, []), "open", "Nothing came yet");
  same(restOf(order, []).map(i => i.qty), [24, 10], "All of it is to come");
  const first = came([{ product: "Milo tin", productId: 5, qty: 20, cost: 33 }]);
  same(cameOf(order, [first]), [20, 0], "Known by its number, also under another name");
  is(orderState(order, [first]), "part", "A part came");
  same(restOf(order, [first]).map(i => [i.product, i.qty]), [["Milo", 4], ["Cups", 10]], "The rest");
  const second = came([{ product: "milo", productId: 5, qty: 6, cost: 33 }, { product: "CUPS", qty: 10, cost: 2 }]);
  is(orderState(order, [first, second]), "done", "All of it, and more");
  is(orderState(order, [came([{ product: "Milo", productId: 5, qty: 24, cost: 32 }], "PO-9")]), "open", "Goods of another order do not count");
  is(orderState({ ...order, closedAt: iso(0) }, [first]), "closed", "Closed by hand");
  is(orderState(order, [second]), "part", "The first delivery was deleted: its goods are to come again");
  const text = orderText(order, { shopName: "Kofi Provisions", phone: "024" }, "Dec 30");
  assert(text.includes("Milo: 24") && text.includes("Needed by Dec 30") && !text.includes("32"), "The message has no prices in it", text);
}

console.log("\n7. The stock counted");
{
  const goods = [product(1, 10, 5), product(2, 4, 20, { category: "Drinks" }), product(3, 0, 0, { type: "service" })];
  same(toCount(goods).map(p => p.id), [1, 2], "Services are not counted");
  same(toCount(goods, "Drinks").map(p => p.id), [2], "One category");
  const line = (productId: number, expected: number, counted: number, cost: number): CountLine => ({ productId, name: "", expected, counted, cost });
  const lines = [line(1, 10, 8, 5), line(2, 4, 5, 20), line(9, 3, 3, 1)];
  const found = countResult(lines);
  is(found.short, 10, "Two short at five each");
  is(found.over, 20, "One over at twenty");
  is(found.net, 10, "Together");
  same(found.off.map(l => l.productId), [2, 1], "The costliest first, and nothing that is right");
  same([...stockAfterCount(goods, lines)], [[1, 8], [2, 5]], "The stock after it");
  is(stockAfterCount([{ id: 1, stock: 7 }], [line(1, 10, 8, 5)]).get(1), 5, "Three were sold since it was counted: they stay sold");
  is(stockAfterCount([{ id: 1, stock: 1 }], [line(1, 10, 8, 5)]).get(1), 0, "Never below nothing");
}

console.log("\n8. Goods made from parts");
{
  const flour = product(1, 10, 12, { unit: "kg" });
  const sugar = product(2, 1, 9, { unit: "kg" });
  const bread = product(3, 0, 0, { sellPrice: 10, parts: [{ productId: 1, qty: 0.5 }, { productId: 2, qty: 0.1 }] });
  const shelf = [flour, sugar, bread];
  is(partsCost(bread.parts!, shelf), 6.9, "What the parts of one cost");
  is(canMake(bread.parts!, shelf), 10, "The sugar is for ten");
  is(canMake([{ productId: 1, qty: 0.1 }], [product(1, 0.3, 1)]), 3, "0.3 in tenths is three");
  is(canMake([], shelf), 0, "Made of nothing: none");
  const batches: Batch[] = [{ id: "B1", productId: 1, no: "F1", qty: 10, at: iso(0) }];
  const made = make(bread, 4, shelf, batches, at(2026, 12, 27))!;
  const stock = Object.fromEntries(made.products.map(p => [p.id, p.stock]));
  same(stock, { 1: 8, 2: 0.6, 3: 4 }, "The parts go, the bread comes");
  is(made.products[2].buyPrice, 6.9, "It costs what its parts cost");
  is(made.batches[0].qty, 8, "The batch of the flour gets smaller");
  const worth = (list: Product[]) => Math.round(list.reduce((sum, p) => sum + p.stock * p.buyPrice, 0) * 100) / 100;
  is(worth(made.products), worth(shelf), "The stock is worth what it was");
  is(make(bread, 99, shelf, [], 0)!.products[2].stock, 10, "No more than there are parts for");
  is(make(bread, 0, shelf, [], 0), null, "None at all is nothing");
  const more = make({ ...made.products[2], parts: bread.parts }, 1, [{ ...made.products[0], buyPrice: 20 }, made.products[1], made.products[2]], [], 0)!;
  is(Math.round(more.products[2].buyPrice * 100) / 100, 7.7, "Dearer flour raises the average");
}

console.log("\n9. What happened to an item");
{
  const item = product(5, 12, 10, { name: "Milo" });
  const sale = (id: string, t: number, qty: number, more: Partial<Sale> = {}) => ({ id, customer: "Ama", items: [{ name: "Milo", nameBn: "", productId: 5, qty, price: 20, discount: 0 }], createdAt: iso(t), ...more }) as Sale;
  const moves: StockMove[] = [{ id: "m1", at: iso(at(2026, 12, 24)), productId: 5, qty: -1, kind: "adjust", note: "Damaged" }, { id: "m2", at: iso(at(2026, 12, 24)), productId: 6, qty: 4, kind: "count" }];
  const dish = { id: 1, name: "Hot Milo", category: "", price: 15, available: true, recipe: [{ productId: 5, qty: 0.1 }] } as MenuItem;
  const lines = itemHistory(item, {
    sales: [
      sale("s2", at(2026, 12, 26), 3),
      sale("r1", at(2026, 12, 25), -1, { returnOf: "s1" }),
      sale("r2", at(2026, 12, 25, 13), -1, { returnOf: "s1", damaged: true }),
      { id: "d1", customer: "Table 2", items: [{ name: "Hot Milo", nameBn: "", menuItemId: 1, qty: 5, price: 15, discount: 0 }], createdAt: iso(at(2026, 12, 23)) } as Sale,
      sale("s1", at(2026, 12, 22), 2),
    ],
    purchases: [{ id: "p1", supplier: "Nestlé", items: [{ product: "milo", qty: 10, cost: 10 }], createdAt: iso(at(2026, 12, 21)) } as Purchase],
    moves,
    menuItems: [dish],
  });
  same(lines.map(l => [l.key, l.qty, l.after]), [["s2", -3, 12], ["r1", 1, 15], ["m1", -1, 14], ["d1", -0.5, 15], ["s1", -2, 15.5], ["p1", 10, 17.5]], "Each with what was left after it, back from today", lines);
  is(lines[1].kind, "return", "A return is one");
  is(lines[2].text, "Damaged", "The reason of a change by hand");
  const short = itemHistory(product(5, 1, 10, { name: "Milo" }), { sales: [], purchases: [{ id: "p2", supplier: "X", items: [{ product: "Milo", qty: 10, cost: 1 }], createdAt: iso(at(2026, 12, 21)) } as Purchase, { id: "p1", supplier: "X", items: [{ product: "Milo", qty: 5, cost: 1 }], createdAt: iso(at(2026, 12, 1)) } as Purchase], moves: [], menuItems: [] });
  same(short.map(l => l.after), [1, undefined], "Before the records are complete nothing is claimed");
}

console.log("\n10. Hours at work");
{
  const e = (id: string, employeeId: number, from: number, to?: number): TimeEntry => ({ id, employeeId, in: iso(from), ...(to ? { out: iso(to) } : {}) });
  const list = [e("c", 1, at(2026, 12, 27, 8)), e("b", 1, at(2026, 12, 26, 20), at(2026, 12, 27, 2)), e("a", 2, at(2026, 12, 26, 9), at(2026, 12, 26, 17, 30))];
  const now = at(2026, 12, 27, 10, 15);
  is(atWork(list, 1)?.id, "c", "At work now");
  is(atWork(list, 2), undefined, "Gone home");
  is(hoursText(workedIn(list, 1, null, now)), "8 h 15 min", "All of it, up to now");
  is(hoursText(workedIn(list, 1, { start: at(2026, 12, 26, 0), end: at(2026, 12, 27, 0) }, now)), "6 h", "A night shift belongs to the day it began");
  is(hoursText(workedIn(list, null, null, now)), "16 h 45 min", "Everybody");
  is(hoursText(35 * 60000), "35 min", "Under an hour");
  is(hoursText(0), "0 min", "Nothing");
  is(timeOn(at(2026, 12, 26), "08:05"), at(2026, 12, 26, 8, 5), "A time on a day");
  is(timeOn(at(2026, 12, 26), "02:00", at(2026, 12, 26, 20)), at(2026, 12, 27, 2), "Before it began: the next day");
  is(Number.isNaN(timeOn(at(2026, 12, 26), "25:00")), true, "Not a time");
  is(clockText(iso(at(2026, 12, 26, 8, 5))), "08:05", "The way a time field wants it");
}

console.log("\n11. The report of a shift");
{
  const count = (id: string, t: number, more: Partial<DrawerCount> = {}) => ({ id, at: iso(t), expected: 100, counted: 100, ...more }) as DrawerCount;
  const sale = (t: number, grandTotal: number, paid: number, paymentMethod: Sale["paymentMethod"], more: Partial<Sale> = {}) =>
    ({ id: `s${t}${grandTotal}`, customer: "", items: [], createdAt: iso(t), grandTotal, paid, due: grandTotal - paid, paymentMethod, discount: 0, ...more }) as Sale;
  const day = (h: number) => at(2026, 12, 27, h);
  const sales = [
    sale(day(8), 500, 500, "cash"),
    sale(day(10), 100, 100, "cash", { cashDiscount: 5, priceReduction: 2 }),
    sale(day(11), 60, 60, "bkash"),
    sale(day(12), 80, 30, "cash"),
    sale(day(13), 40, 0, "due"),
    sale(day(14), -25, -25, "cash", { returnOf: "x" }),
    sale(day(19), 999, 999, "cash"),
  ];
  const counts = [count("b", day(18), { counted: 95, in: 905, out: 230 }), count("a", day(9), { in: 700, out: 200 })];
  const r = shiftReport(counts[0], counts, sales);
  is(r.count, 4, "Four sales since the last count");
  is(r.total, 255, "What they came to, less what came back");
  is(r.returns, 25, "Returned");
  is(r.discounts, 7, "Discounts and prices cut");
  same(r.paid, [{ id: "cash", amount: 105 }, { id: "bkash", amount: 60 }, { id: "due", amount: 90 }], "By each way of paying, and what is owed");
  is(r.drawerIn, 205, "Into the drawer");
  is(r.drawerOut, 25, "Out of it, without the five that were missing");
  const first = shiftReport(counts[1], counts, sales);
  is(first.count, 1, "The first count: from the start of its day");
  is(first.drawerIn, undefined, "…what moved in the drawer before is not known");
}

console.log("\n--- Labels ---");
{
  is(labelCode({ barcode: " 5000159461122 ", sku: "SKU-1" }), "5000159461122", "The code that is on the pack");
  is(labelCode({ barcode: "", sku: "GRO-008" }), "GRO-008", "None on the pack: the shop's own number");
  is(labelCode({ barcode: undefined, sku: "" }), "", "Neither: a label with name and price only");
  is(labelCode({ barcode: "₵₵", sku: "GRO-008" }), "GRO-008", "A code that no stripes can be drawn for is passed over");
  for (const [name, paper] of Object.entries(PAPERS)) {
    const room = (paper.width / paper.across - 2) * paper.dots;
    for (const code of ["5000159461122", "89411000108", "GRO-008", "HC000003"]) {
      const bars = barsOf(code);
      const dots = stripeDots(bars, room);
      assert(dots >= 2 && (bars.length + 20) * dots <= room, `${code} fits on ${name} with light on both sides`, { dots, room });
      assert(dots / paper.dots >= 0.16, `${code} on ${name}: a stripe is wide enough for a scanner`, dots / paper.dots);
    }
  }
  is(stripeDots(barsOf("A".repeat(40)), 536), 0, "Too long for the label: no stripes rather than a blur");
  is(stripeDots("", 536), 0, "No code, no stripes");
}

console.log("\n--- The day goods are expected ---");
{
  is(dayKey(at(2026, 12, 29, 0)), "2026-12-29", "A day as it is kept");
  is(dayKey(at(2026, 12, 29, 23, 59)), "2026-12-29", "…late in the evening too");
  is(dayKey(keyDay("2027-01-01")), "2027-01-01", "There and back");
  is(new Date(keyDay("2026-12-29")).getDate(), 29, "Read as a day of this place, not of Greenwich");
}

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
