/**
 * Tests for the small rules a shop meets every day: days in words, who owes what
 * since when, what the till may sell, prices under cost, phone numbers, who sold
 * how much, VAT months and what staff may see.
 */

import { isPhoneNumber } from "../src/utils/auth.ts";
import { linesNow } from "../src/utils/cart.ts";
import { asPaid, customerAt, debtsByCustomer, isNamed, lastPaymentOf, lastSaleTo, OLD_DEBT, owesSince, paidLater, standing } from "../src/utils/debts.ts";
import { dayWithoutYear, priceCuts } from "../src/utils/erpCalculations.ts";
import { expenseName } from "../src/utils/expenseNames.ts";
import { itemsToSell, resellItemId } from "../src/utils/resell.ts";
import { salesBySeller } from "../src/utils/staffSales.ts";
import { wholeLeft } from "../src/utils/stock.ts";
import { demoVatMonths, demoVatSwitch, vatMonths } from "../src/utils/vatMonths.ts";
import { dayKept, dayText, rowTime, whenText, wordsTime } from "../src/utils/when.ts";
import type { CartItem, Product, ResellProduct, Sale } from "../src/context/AppContext.tsx";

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
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const iso = (t: number) => new Date(t).toISOString();

console.log("\n1. Days in words, worked out when they are read");
{
  const now = at(2026, 12, 26, 18);
  is(dayText(at(2026, 12, 26, 1), false, now), "Today", "This morning is today");
  is(dayText(at(2026, 12, 25, 23), false, now), "Yesterday", "Late last night is yesterday");
  is(dayText(at(2026, 12, 20), false, now), "Dec 20", "Older days have their date");
  is(dayText(at(2025, 12, 20), false, now), "Dec 20, 2025", "Another year is written out");
  is(dayText(NaN, false, now), "", "An unknown day says nothing");
  is(whenText(at(2026, 12, 26, 10, 41), false, now), "10:41 AM", "Today shows the time");
  is(whenText(at(2026, 12, 25, 10, 41), false, now), "Yesterday", "Yesterday shows the day");
  is(whenText(at(2026, 12, 25, 10, 41), false, at(2027, 1, 30)), "Dec 25, 2026", "The same record a month later is not \"yesterday\" any more");
  const wrote = at(2026, 12, 1);
  is(wordsTime("Today, 09:15 AM", wrote), at(2026, 12, 1, 9, 15), "Old words: today at a time");
  is(wordsTime("Yesterday", wrote), wrote - 86_400_000, "Old words: yesterday");
  is(wordsTime("3 days ago", wrote), wrote - 3 * 86_400_000, "Old words: days ago");
  is(wordsTime("2 min ago", wrote), wrote - 120_000, "Old words: minutes ago");
  assert(Number.isNaN(wordsTime(undefined, wrote)), "No words, no time");
  is(rowTime({ id: "x", at: iso(wrote), time: "Just now" }, 0), wrote, "The kept time counts before the words");
  is(dayKept(iso(wrote), 0, 0), wrote, "A day kept as a time");
  is(dayKept("Yesterday", at(2026, 11, 10), wrote), at(2026, 11, 9), "Words count from the day the record was made");
  is(dayWithoutYear("Dec 28", at(2026, 12, 26), true), new Date("Dec 28 2025").getTime(), "A past day is never ahead");
  is(dayWithoutYear("Jan 5", at(2026, 12, 26), false), new Date("Jan 5 2027").getTime(), "A coming day may be next year");
}

console.log("\n2. Who owes what, since when");
{
  const ama = { id: 7, name: "Ama Serwaa", phone: "024 331 9988", due: 0 };
  const sale = (id: string, day: number, due: number, more = {}) => ({ id, customer: "Ama Serwaa", customerPhone: "024 331 9988", due, paid: 0, createdAt: iso(at(2026, 12, day)), ...more });
  const sales = [sale("c", 20, 50), sale("b", 10, 30), sale("a", 1, 20)];
  is(owesSince({ ...ama, due: 0 }, sales, []), undefined, "Owes nothing: no day");
  is(owesSince({ ...ama, due: 100 }, sales, []), at(2026, 12, 1), "Nothing paid: since the first sale");
  is(owesSince({ ...ama, due: 70 }, sales, []), at(2026, 12, 10), "A payment clears the oldest first");
  is(owesSince({ ...ama, due: 40 }, sales, []), at(2026, 12, 20), "Then only the newest is open");
  assert(Number.isNaN(owesSince({ ...ama, due: 140 }, sales, [])!), "More than the sales tell: from before the records");
  const later = paidLater([{ ...ama, due: 70 }], sales, []);
  is(later.get("a"), 20, "The oldest sale was paid later");
  is(later.get("b"), 10, "The next one in part");
  is(later.get("c"), undefined, "The newest not at all");
  is(asPaid(sales[1], later).due, 20, "Its receipt says what is still owed");
  is(asPaid(sales[1], later).paid, 10, "and what was paid");
  is(asPaid(sales[0], later), sales[0], "A sale without a payment stays as it was");
  const now = standing([{ ...ama, due: 70 }], sales, []);
  is(now(sales[1]).paid, 10, "Asked from the record");
  is(now(now(sales[1])).paid, 10, "Asked twice, a payment still counts once");
  is(now(now(sales[1])).due, 20, "and so does what is owed");
  const back = [...sales, sale("r", 21, -50, { returnOf: "c" })];
  is(debtsByCustomer([{ ...ama, due: 50 }], back, []).get(7)!.debts.length, 2, "A sale that came back is no debt");
  const noted = [{ kind: "opening_adjust", note: OLD_DEBT, amount: 200, at: iso(at(2026, 11, 2)), ref: "7" }];
  is(owesSince({ ...ama, due: 250 }, sales, noted), at(2026, 11, 2), "An old debt counts from the day it was noted");
  is(lastSaleTo(ama, sales), at(2026, 12, 20), "Last visit is the newest sale");
  is(lastPaymentOf(ama, [{ kind: "due_collected", amount: 30, at: iso(at(2026, 12, 22)), ref: "7" }]), at(2026, 12, 22), "Last payment from the books");
  is(customerAt([ama], { customer: "ama serwaa" }), 0, "Found by name, capitals or not");
  is(customerAt([ama], { customer: "Ama S.", customerPhone: "024 331 9988" }), 0, "Found by number when the name was corrected");
  assert(!isNamed({ customer: "Walk-in Customer", due: 0 }) && isNamed({ customer: "Walk-in Customer", due: 5 }), "A walk-in is on record only with a debt");
}

console.log("\n3. What the till may sell");
{
  is(wholeLeft({ stock: 23.99 }), 24, "23.99 is shown as 24, so 24 can be sold");
  is(wholeLeft({ stock: 23.4 }), 23, "23.4 is 23 whole ones");
  is(wholeLeft({ stock: 0.95 }), 1, "0.95 is shown as 1");
  is(wholeLeft({ stock: 0.4 }), 0, "Less than one cannot be sold");
  is(wholeLeft({ stock: -2 }), 0, "Below zero is none");
  is(wholeLeft({ stock: 0, type: "service" }), Infinity, "A service has no end");
  const item = { id: 1, name: "Milo", nameBn: "", sellPrice: 55, buyPrice: 42, stock: 23.99, min: 5, type: "goods" } as Product;
  const line = { id: 1, name: "Milo", nameBn: "", qty: 24, price: 55, originalPrice: 55, discount: 0, freeQty: 0 } as CartItem;
  is(linesNow([line], [item])[0]?.qty, 24, "The cart keeps the 24th");
  const resell = [
    { id: "RS-104", name: "Fan", nameBn: "", category: "Home", wholesalePrice: 100, suggestedRetailPrice: 150, mySellingPrice: 160, stock: 9, supplier: "Tema Depot", isAddedToStore: true },
    { id: "RS-105", name: "Iron", nameBn: "", category: "Home", wholesalePrice: 80, suggestedRetailPrice: 120, stock: 9, supplier: "Tema Depot", isAddedToStore: false },
  ] as ResellProduct[];
  const all = itemsToSell([item], resell);
  is(all.length, 2, "What is in \"My store\" can be sold, what is not cannot");
  is(all[1].id, resellItemId(resell[0]), "It is found by its own number");
  assert(all[1].id < 0, "That is never the number of an item on the shelf");
  is(all[1].sellPrice, 160, "At the owner's price");
  is(all[1].buyPrice, 100, "and it costs the wholesale price");
  assert(itemsToSell([item], []).length === 1, "Without resale items only the shelf");
}

console.log("\n4. Under the list price, under cost");
{
  const one = (price: number, more = {}) => ({ items: [{ name: "Oil", nameBn: "", qty: 2, price, originalPrice: 300, buyPrice: 250, discount: 0, ...more }] });
  is(priceCuts(one(300)).off, 0, "List price: nothing off");
  is(priceCuts(one(280)).off, 40, "Two at 20 less");
  is(priceCuts(one(280)).underCost, 0, "Still above cost");
  is(priceCuts(one(240)).underCost, 20, "Two at 10 under cost");
  is(priceCuts(one(300, { freeQty: 1 })).underCost, 150, "A free one costs money too");
  is(priceCuts({ ...one(260), discount: 50 }).underCost, 30, "A discount on the bill can take it under cost");
  is(priceCuts(one(320)).off, 0, "Sold for more: nothing off");
}

console.log("\n5. Numbers that can be called");
{
  for (const good of ["024 412 3456", "0244123456", "+233 24 412 3456", "233244123456", "030 277 1234", "+44 20 7946 0958"]) assert(isPhoneNumber(good), `${good} is a number`);
  for (const bad of ["", "12345", "Kofi", "024 412 345", "0244123456789", "+12"]) assert(!isPhoneNumber(bad), `"${bad}" is not`);
}

console.log("\n6. Who sold how much");
{
  const s = (id: string, total: number, byId: number | "owner" | undefined, more = {}) => ({ id, grandTotal: total, byId, by: byId === 3 ? "Esi" : byId === "owner" ? "Kofi" : undefined, createdAt: iso(at(2026, 12, 20)), ...more }) as unknown as Sale;
  const sales = [s("1", 100, 3), s("2", 40, "owner"), s("r", -30, "owner", { returnOf: "1" }), s("0", 500, undefined, { createdAt: iso(at(2026, 11, 2)) })];
  const rows = salesBySeller(sales, null);
  is(rows.find(r => r.id === "3")!.total, 70, "A return comes off the one who sold it");
  is(rows.find(r => r.id === "3")!.count, 1, "and is not a sale of theirs");
  is(rows.find(r => r.id === "owner")!.total, 40, "not off the one who took it back");
  is(rows.reduce((n, r) => n + r.total, 0), 610, "All of them add up to the sales");
  is(salesBySeller(sales, { start: at(2026, 12, 1), end: at(2027, 1, 1) } as never).length, 2, "Only the days asked for");
}

console.log("\n7. VAT, month by month");
{
  const now = new Date(2026, 11, 26, 12);
  const sale = (m: number, vat: number) => ({ grandTotal: vat * 6, createdAt: iso(at(2026, m, 10)), tax: { total: vat } }) as never;
  const sales = [sale(12, 30), sale(11, 20), sale(10, 10)];
  const [dec, nov, oct] = vatMonths(sales, [], now);
  is(vatMonths(sales, [], now).length, 3, "Every month since the first sale, none before");
  assert(!!dec.running && dec.status === "due", "This month runs on, nothing to pay yet");
  is(nov.left, 20, "Last month is to be paid");
  is(oct.left, 10, "and the one before");
  const paid = vatMonths(sales, [{ kind: "vat_paid", amount: 20, ref: nov.id }], now);
  is(paid[1].status, "paid", "Paying a month settles that month");
  is(paid[2].status, "due", "and no other");
  is(vatMonths(sales, [{ kind: "vat_paid", amount: 10 }], now)[2].status, "paid", "A payment without a month pays the oldest");
  const demoSales = Array.from({ length: 60 }, (_, i) => ({ grandTotal: 600, createdAt: iso(at(2026, 12, 25) - i * 86_400_000) })) as never[];
  assert(demoVatMonths(demoSales, [], false, now).every(m => m.status === "paid" && m.left === 0), "The demo without VAT owes nothing");
  const on = demoVatSwitch(true, demoSales, [], now);
  is(on.length, 1, "Switching VAT on leaves one month to pay");
  const books = [{ kind: "vat_due", amount: on[0].amount, ref: on[0].id }];
  is(demoVatMonths(demoSales, books, true, now).filter(m => !m.running && m.left > 0).length, 1, "and the page shows that month");
  is(demoVatSwitch(false, demoSales, books, now)[0].amount, -on[0].amount, "Off again, it is taken back");
}

console.log("\n8. Names of expenses");
{
  is(expenseName("Miscellaneous"), "Other", "A plain word for the last one");
  is(expenseName("Salary", true), "Akatua (Salary)", "In Twi");
  is(expenseName("Generator fuel"), "Generator fuel", "The owner's own word stays");
}

console.log(`\nResults: ${passed} passed, ${failed} failed.\n`);
if (failed > 0) process.exit(1);
