/**
 * Tests for the talk with one person: whose chat a page is asked for, what was
 * bought and paid between the messages, and the demo's own chats.
 */

import type { Purchase, Sale } from "../src/context/AppContext.tsx";
import { chatAsked, chatOf, customerDeals, onlyDay, supplierChat, supplierDeals, SUPPORT, SUPPORT_CHAT, talkOf, talkStart, type ChatMessage, type Deal } from "../src/utils/chats.ts";
import { DEMO_CHATS, demoTalk, unreadMessages } from "../src/utils/demoChats.ts";
import type { LedgerEntry } from "../src/utils/financialStatements.ts";
import type { PurchaseOrder } from "../src/utils/purchaseOrders.ts";
import { isPhoneNumber } from "../src/utils/auth.ts";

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
const same = (got: unknown, want: unknown, testName: string) => assert(JSON.stringify(got) === JSON.stringify(want), testName, { got, want });
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const iso = (t: number) => new Date(t).toISOString();

const abena = { id: 2, name: "Abena Osei", phone: "055 892 1234", due: 1200 };
const sale = (id: string, t: number, grandTotal: number, more: Partial<Sale> = {}) =>
  ({ id, customer: abena.name, createdAt: iso(t), date: "", grandTotal, paid: grandTotal, due: 0, items: [], ...more }) as unknown as Sale;
const entry = (kind: LedgerEntry["kind"], t: number, amount: number, ref: string, accountId?: string) =>
  ({ id: `LG-${kind}-${t}`, kind, amount, at: iso(t), ref, accountId }) as LedgerEntry;
const wrote = (id: string, t: number, from: "me" | "them" = "me"): ChatMessage => ({ id, chat: "customer-2", from, text: id, at: iso(t) });
const ids = (lines: Array<{ id: string }>) => lines.map(l => l.id);

console.log("\n--- Whose chat ---");
{
  same(chatAsked(SUPPORT_CHAT), SUPPORT, "0 is the chat with support");
  same(chatAsked(2), chatOf("customer", 2), "A customer by their number");
  same(chatAsked(supplierChat(2)), chatOf("supplier", 2), "A supplier with the same number is someone else");
  const made = Date.now() * 1000 + 999;
  same(chatAsked(supplierChat(made)), `supplier-${made}`, "The long number of a new record stays whole");
}

console.log("\n--- What a customer bought and paid ---");
{
  const sales = [
    sale("today", at(2026, 12, 29, 13, 39), 102),
    sale("someone else", at(2026, 12, 29, 9), 60, { customer: "Kwame Mensah" }),
    sale("credit", at(2026, 12, 28, 18, 9), 25, { paid: 0, due: 25 }),
    sale("part", at(2026, 12, 27, 10), 100, { paid: 60, due: 40 }),
    sale("back", at(2026, 12, 27, 11), -30, { paid: -30, returnOf: "part" }),
    sale("walk-in", at(2026, 12, 27, 12), 15, { customer: "Walk-in Customer" }),
    sale("by number", at(2026, 12, 26, 12), 18, { customer: "Abena O.", customerPhone: abena.phone }),
  ];
  const ledger = [
    entry("due_collected", at(2026, 12, 29, 14, 10), 500, "2", "bkash"),
    entry("due_collected", at(2026, 12, 29, 14, 11), 70, "1", "cash"),
    entry("credit_given", at(2026, 12, 28, 8), 200, "2"),
    entry("supplier_paid", at(2026, 12, 28, 9), 900, "2", "cash"),
    entry("bad_debt", at(2026, 12, 28, 10), 5, "2"),
  ];
  const deals = customerDeals(abena, sales, ledger);
  same(ids(deals), ["by number", "part", "back", ledger[2].id, "credit", "today", ledger[0].id], "Only their own, oldest first");
  const of = (id: string) => deals.find(d => d.id === id)!;
  same([of("today").credit, of("credit").credit, of("part").credit], [undefined, 25, 40], "What was taken on credit is known, in part too");
  same([of("back").what, of("back").amount, of("back").credit], ["returned", 30, undefined], "Goods brought back, with an amount above zero");
  same([of(ledger[0].id).what, of(ledger[0].id).amount, of(ledger[0].id).accountId], ["paid", 500, "bkash"], "A payment knows its account");
  same([of(ledger[2].id).what, of(ledger[2].id).credit, of(ledger[2].id).saleId], ["bought", 200, undefined], "A due written down by hand has no receipt");
  same(of("today").saleId, "today", "A sale does");
}

console.log("\n--- What was bought from a supplier ---");
{
  const wilmar = { id: 1, name: "Wilmar Africa Ltd (Frytol)" };
  const bought = (id: string, date: string, total: number, paid: number, more: Partial<Purchase> = {}) => ({ id, supplier: wilmar.name, date, total, paid, due: total - paid, items: [], ...more }) as unknown as Purchase;
  const deals = supplierDeals(
    wilmar,
    [bought("P3", "Dec 19, 2026", 4400, 4400), bought("P2", "Dec 1, 2026", 800, 800, { paidUpfront: 300 }), bought("P1", "Oct 16, 2026", 7550, 5410), bought("other", "Dec 20, 2026", 10, 10, { supplier: "Nestlé Ghana Ltd" })],
    [
      { id: "PO-1", supplier: wilmar.name, at: iso(at(2026, 12, 18, 9)), items: [{ product: "Oil", qty: 10, cost: 9.5 }] },
      { id: "PO-2", supplier: "Nestlé Ghana Ltd", at: iso(at(2026, 12, 18, 9)), items: [{ product: "Milk", qty: 1, cost: 5 }] },
    ] as PurchaseOrder[],
    [entry("supplier_paid", at(2026, 12, 10, 10), 500, "1", "bkash"), entry("due_collected", at(2026, 12, 11), 60, "1", "cash")]
  );
  same(ids(deals), ["P1", "P2", deals.find(d => d.what === "paid")!.id, "PO-1", "P3"], "Orders, goods and payments of this supplier, oldest first");
  same([deals[0].credit, deals[1].credit, deals[4].credit], [2140, 500, undefined], "On credit is what was not paid that day, though it was paid since");
  same(deals[3].amount, 95, "An order is worth its lines");
  same([onlyDay(deals[0].at), onlyDay(deals[2].at)], [true, false], "Of older purchases only the day is known");
}

console.log("\n--- Messages and deals together ---");
{
  const deal = (id: string, t: number): Deal => ({ id, what: "bought", at: t, amount: 10 });
  const deals = [deal("d1", at(2026, 12, 20)), deal("d2", at(2026, 12, 28, 11, 32)), deal("d3", at(2026, 12, 28, 18, 9)), deal("d4", at(2026, 12, 29, 13, 39))];
  const talk = [wrote("m1", at(2026, 12, 28, 15)), wrote("m2", at(2026, 12, 28, 15, 20), "them")];
  const now = at(2026, 12, 29, 16);
  /** As the chat shows it when it is opened now. */
  const opened = (messages: ChatMessage[], done: Deal[]) => ids(talkOf(messages, done, talkStart(messages, done, now)));
  same(opened(talk, deals), ["m1", "m2", "d3", "d4"], "What happened since the first message stands between the messages");
  same(opened([], deals), ["d4"], "A chat without messages shows the last one");
  same(opened([wrote("new", at(2026, 12, 29, 15))], deals), ["d4", "new"], "The first message leaves it there");
  same(opened([wrote("old", at(2026, 12, 1))], deals), ["old", "d1", "d2", "d3", "d4"], "With an old message all of them are there");
  same(opened(talk, []), ["m1", "m2"], "Someone who bought nothing");
  same(opened([], []), [], "Nothing at all");
  const later = deal("d5", at(2026, 12, 29, 16, 5));
  same(ids(talkOf([], [...deals, later], talkStart([], deals, now))), ["d4", "d5"], "What happens while it is open takes no older line away");
  same(ids(talkOf([], [later], talkStart([], [], now))), ["d5"], "…and shows for someone new as well");
  same(opened([wrote("a", now), wrote("b", now)], [deal("c", now)]), ["a", "b", "c"], "In the same moment the messages keep their order");
}

console.log("\n--- The demo's chats ---");
{
  const evening = at(2026, 12, 29, 20);
  const read = DEMO_CHATS.map(c => demoTalk(c, evening));
  assert(read.flat().every(m => Date.parse(m.at) <= evening), "Nothing is from later than now");
  same(iso(at(2026, 12, 29, 10, 45)), read[0].at(-1)!.at, "In the evening the morning's messages are from today");
  for (const h of [0, 6, 9, 10, 11, 14, 23]) {
    const now = at(2027, 1, 1, h, 41);
    const all = DEMO_CHATS.map(c => demoTalk(c, now));
    assert(all.flat().every(m => Date.parse(m.at) <= now), `Nothing is from later than ${h}:41, on the first of the year either`);
    assert(all.every(c => c.every((m, i) => !i || Date.parse(c[i - 1].at) < Date.parse(m.at))), "…and each chat keeps its order");
  }
  assert(new Set(read.flat().map(m => m.id)).size === read.flat().length, "No two messages share an id");
  assert(read.every((c, i) => c.every(m => m.chat === DEMO_CHATS[i].id)), "Each is in its own chat");
  assert(DEMO_CHATS.every(c => isPhoneNumber(c.phone)), "Everyone there can be called", DEMO_CHATS.filter(c => !isPhoneNumber(c.phone)));
  assert(DEMO_CHATS.every(c => (c.unread || 0) <= [...c.said].reverse().findIndex(([from]) => from === "me") || c.said.every(([from]) => from === "them") || !c.unread), "Only what came after the owner's last message is new");
  same(unreadMessages([]), 2, "Two are new at first");
  same(unreadMessages(["customer-1"]), 1, "One when the first was opened");
  same(unreadMessages(DEMO_CHATS.map(c => c.id)), 0, "None when all were");
}

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
