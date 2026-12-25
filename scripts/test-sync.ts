/**
 * Tests for the cloud (src/sync, server): several phones sell, restock, collect
 * and change the same shop at the same time, some without a connection, with
 * answers that get lost and a server that stops halfway. In the end every phone
 * has the same records, nothing is lost or counted twice, and the books balance.
 */

import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, cpSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApi } from "../server/api.ts";
import { exchange, readLink, readOutbox, saveLink, saveRecords, type Ask, type CloudLink, type Kept } from "../src/sync/engine.ts";
import { mergeOne, sameTally, tallyOf } from "../src/sync/merge.ts";
import { applyOps, type Records } from "../src/sync/ops.ts";
import { isList, RECORD_NAMES, type RecordName, type Row } from "../src/sync/records.ts";
import { savedRecords } from "../src/sync/saved.ts";
import { booksOff } from "../src/sync/settle.ts";
import { emptyRecords } from "../src/utils/emptyShop.ts";
import { newId } from "../src/utils/ids.ts";
import { stockStatus } from "../src/utils/stock.ts";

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

// ---------- A server of our own ----------

const folder = mkdtempSync(path.join(tmpdir(), "haid-sync-"));
let server: Server;
let base = "";
async function startServer(dir = folder) {
  server = createServer(createApi({ folder: dir }));
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}
const stopServer = () =>
  new Promise<void>(r => {
    server.closeAllConnections();
    server.close(() => r());
  });

interface Answer {
  status: number;
  body: any;
}
async function call(method: string, url: string, body?: unknown, token = "", raw?: string): Promise<Answer> {
  const res = await fetch(`${base}/api/${url}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" },
    ...(raw !== undefined ? { body: raw } : body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: await res.json() };
}

// ---------- Phones ----------

let seed = 20261225;
const random = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)];
const upTo = (n: number) => 1 + Math.floor(random() * n);
const r2 = (n: number) => Math.round(n * 100) / 100;
const at = () => new Date().toISOString();

const memory = (): Kept & { all: Map<string, string> } => {
  const all = new Map<string, string>();
  return { all, getItem: k => all.get(k) ?? null, setItem: (k, v) => void all.set(k, v), removeItem: k => void all.delete(k) };
};

/** A phone with the app open: `state` is what is on the screen, `kept` what is on the phone. A second tab shares its store. */
class Phone {
  store: ReturnType<typeof memory>;
  kept: ReturnType<typeof savedRecords>;
  state: Records = {};
  online = true;
  /** How often an answer gets lost on its way back. */
  loses = 0;
  name: string;
  constructor(name: string, store = memory()) {
    this.name = name;
    this.store = store;
    this.kept = savedRecords(store);
    this.open();
  }
  get link(): CloudLink {
    return readLink(this.store)!;
  }
  ask: Ask = async (method, url, body) => {
    if (!this.online) throw new Error("offline");
    const { status, body: answer } = await call(method, url, body, this.link.token);
    if (this.loses && random() < this.loses) throw new Error("lost");
    if (status !== 200) throw new Error(`${status} ${answer.error}`);
    return answer;
  };
  /** What is on the phone, on the screen. */
  open() {
    this.kept = savedRecords(this.store);
    this.state = Object.fromEntries(RECORD_NAMES.map(n => [n, this.kept.open(n)] as const).filter(([, value]) => value !== undefined)) as Records;
  }
  save = () => {
    this.kept.save(this.state);
    this.draw();
  };
  /** Like the open app: what is on the screen may have moved on since it was saved. */
  draw() {
    for (const { name, was, is } of this.kept.news()) this.state = { ...this.state, [name]: mergeOne(name, was, this.state[name], is) };
  }
  show = (news: Records) => {
    this.kept.took(news);
    this.draw();
  };
  /** The word of what the other tab saved gets here. */
  hear() {
    RECORD_NAMES.forEach(this.kept.look);
    this.draw();
  }
  async sync(check = false) {
    this.save();
    for (let i = 0; i < 50; i++) {
      const more = await exchange(this.store, this.ask, { save: this.save, show: this.show, ...(check ? { check: tallyOf } : {}) });
      if (!more) return;
    }
    throw new Error("never done");
  }
  /** Closes the app and opens it again: only what was saved is left. */
  reopen() {
    this.save();
    this.open();
  }
  change(what: (s: Records) => Partial<Records>) {
    const next = what(this.state);
    if (next.products) next.products = (next.products as any[]).map(p => (p.status === stockStatus(p.stock, p.min, p.type) ? p : { ...p, status: stockStatus(p.stock, p.min, p.type) }));
    this.state = { ...this.state, ...next };
  }
}

const rows = (s: Records, name: RecordName) => (s[name] as any[]) || [];
const edit = (list: any[], id: unknown, change: (r: any) => object) => list.map(r => (r.id === id ? { ...r, ...change(r) } : r));
const ledger = (s: Records, kind: string, amount: number, more: object = {}) =>
  Math.abs(amount) < 0.000001 ? rows(s, "ledger") : [{ id: `LG-${newId()}`, at: at(), kind, amount, ...more }, ...rows(s, "ledger")];

const made = { sales: 0, sold: new Map<number, number>(), came: new Map<number, number>(), expenses: 0 };

/** What people do in a shop. Each keeps the books in balance on the phone it is done on, as the app does. */
const deeds: Record<string, (p: Phone) => void> = {
  sell(p) {
    const stocked = rows(p.state, "products").filter(x => x.stock > 0 && x.type !== "service");
    if (!stocked.length) return;
    const item = pick(stocked);
    const qty = Math.min(item.stock, upTo(3));
    const total = r2(qty * item.sellPrice);
    const customer = random() < 0.35 ? pick(rows(p.state, "customers")) : null;
    const paid = customer ? r2(total * Math.floor(random() * 3) * 0.5) : total;
    const account = pick(["cash", "bkash"]);
    made.sales++;
    made.sold.set(item.id, (made.sold.get(item.id) || 0) + qty);
    p.change(s => ({
      products: edit(rows(s, "products"), item.id, x => ({ stock: x.stock - qty })),
      sales: [
        {
          id: `sale-${newId()}`, invoiceNo: `INV-${newId()}`, customer: customer?.name || "Walk-in Customer", grandTotal: total, paid, due: r2(total - paid),
          items: [{ id: item.id, qty, price: item.sellPrice, buyPrice: item.buyPrice }], cogs: qty * item.buyPrice, date: "Dec 25, 2026", createdAt: at(),
        },
        ...rows(s, "sales"),
      ],
      ...(paid ? { accounts: edit(rows(s, "accounts"), account, a => ({ balance: a.balance + paid, in: a.in + paid })) } : {}),
      ...(customer
        ? { customers: edit(rows(s, "customers"), customer.id, c => ({ due: c.due + total - paid, visits: c.visits + 1, totalPurchases: c.totalPurchases + total, status: c.due + total - paid > 0 ? "due" : "regular" })) }
        : {}),
      transactions: [{ id: `TX-${newId()}`, amount: paid, time: "Today", createdAt: at() }, ...rows(s, "transactions")],
    }));
  },
  restock(p) {
    const item = pick(rows(p.state, "products"));
    const supplier = pick(rows(p.state, "suppliers"));
    if (!item || item.type === "service") return;
    const qty = upTo(12);
    const price = random() < 0.4 ? r2(item.buyPrice * (0.9 + random() * 0.3)) : item.buyPrice;
    const total = r2(qty * price);
    const cash = rows(p.state, "accounts").find(a => a.id === "cash");
    const paid = random() < 0.5 ? r2(Math.min(total, Math.max(0, cash.balance))) : 0;
    made.came.set(item.id, (made.came.get(item.id) || 0) + qty);
    p.change(s => ({
      products: edit(rows(s, "products"), item.id, x => ({ stock: x.stock + qty, buyPrice: price })),
      batches: [{ id: `B-${newId()}`, productId: item.id, no: `L${upTo(99)}`, expiry: "2027-06-30", qty, at: at() }, ...rows(s, "batches")],
      ledger: ledger(s, "stock_adjust", (item.stock + qty) * price - item.stock * item.buyPrice - total, { note: "Buying price changed" }),
      purchases: [{ id: `PUR-${newId()}`, supplier: supplier.name, items: [], total, paid, due: r2(total - paid), date: "Dec 25, 2026", createdAt: at(), status: total - paid <= 0 ? "paid" : paid > 0 ? "partial" : "credit" }, ...rows(s, "purchases")],
      suppliers: edit(rows(s, "suppliers"), supplier.id, x => ({ due: x.due + r2(total - paid), paid: x.paid + paid, totalPurchases: x.totalPurchases + total })),
      ...(paid ? { accounts: edit(rows(s, "accounts"), "cash", a => ({ balance: a.balance - paid, out: a.out + paid })) } : {}),
    }));
  },
  collect(p) {
    const owes = rows(p.state, "customers").filter(c => c.due > 0);
    if (!owes.length) return;
    const c = pick(owes);
    const amount = random() < 0.6 ? c.due : r2(c.due / 2);
    p.change(s => ({
      customers: edit(rows(s, "customers"), c.id, x => ({ due: x.due - amount, status: x.due - amount > 0 ? "due" : "regular", lastPayment: at() })),
      accounts: edit(rows(s, "accounts"), "cash", a => ({ balance: a.balance + amount, in: a.in + amount })),
      ledger: ledger(s, "due_collected", amount, { ref: String(c.id) }),
    }));
  },
  spend(p) {
    const amount = r2(5 + random() * 60);
    const from = pick(["cash", "bkash"]);
    const acc = rows(p.state, "accounts").find(a => a.id === from);
    const own = Math.min(amount, Math.max(0, acc.balance));
    made.expenses++;
    p.change(s => ({
      expenses: [{ id: `E-${newId()}`, category: pick(["Rent", "Transport", "Light"]), amount, date: "Dec 25, 2026", createdAt: at(), type: "operational", method: from }, ...rows(s, "expenses")],
      accounts: edit(rows(s, "accounts"), from, a => ({ balance: a.balance - own, out: a.out + own })),
      ledger: ledger(s, "capital_in", amount - own, { accountId: from, note: "Owner covered an expense" }),
    }));
  },
  price(p) {
    const item = pick(rows(p.state, "products"));
    p.change(s => ({ products: edit(rows(s, "products"), item.id, () => ({ sellPrice: r2(item.buyPrice * (1.1 + random() * 0.4)), min: upTo(9) })) }));
  },
  count(p) {
    const item = pick(rows(p.state, "products").filter(x => x.type !== "service"));
    const stock = Math.max(0, item.stock + upTo(5) - 3);
    p.change(s => ({
      products: edit(rows(s, "products"), item.id, () => ({ stock })),
      ledger: ledger(s, "stock_adjust", (stock - item.stock) * item.buyPrice, { note: "Counted" }),
    }));
  },
  customer(p) {
    p.change(s => ({ customers: [{ id: newId(), name: `Customer ${upTo(1e6)}`, due: 0, totalPurchases: 0, visits: 0, status: "new", createdAt: at() }, ...rows(s, "customers")] }));
  },
  item(p) {
    const stock = upTo(20);
    const buyPrice = upTo(50);
    p.change(s => ({
      products: [{ id: newId(), name: `Item ${upTo(1e6)}`, sku: "", stock, min: 3, buyPrice, sellPrice: buyPrice * 1.3, status: "x" }, ...rows(s, "products")],
      ledger: ledger(s, "capital_kind", stock * buyPrice, { note: "Goods the owner had" }),
    }));
  },
  drop(p) {
    const list = rows(p.state, "products");
    if (list.length < 4 || random() < 0.7) return;
    const item = pick(list);
    p.change(s => ({ products: rows(s, "products").filter(x => x.id !== item.id), ledger: ledger(s, "stock_adjust", -(item.type === "service" ? 0 : item.stock * item.buyPrice), { note: "Removed" }) }));
  },
  unspend(p) {
    const e = pick(rows(p.state, "expenses"));
    if (!e || random() < 0.5) return;
    p.change(s => ({
      expenses: rows(s, "expenses").filter(x => x.id !== e.id),
      accounts: edit(rows(s, "accounts"), e.method, a => ({ balance: a.balance + e.amount, out: a.out - e.amount })),
    }));
  },
  settings(p) {
    p.change(s => ({ settings: { ...(s.settings as object), [pick(["address", "branch", "ownerName"])]: `Text ${upTo(99)}` } }));
  },
  crop(p) {
    const crops = rows(p.state, "farmCrops");
    if (!crops.length) return p.change(s => ({ farmCrops: [{ id: `FC-${newId()}`, crop: "Maize", costs: [], createdAt: at() }, ...rows(s, "farmCrops")] }));
    const c = pick(crops);
    p.change(s => ({ farmCrops: edit(rows(s, "farmCrops"), c.id, x => ({ costs: [{ id: `C-${newId()}`, name: "Seed", amount: upTo(50) }, ...x.costs] })) }));
  },
  message(p) {
    p.change(s => ({ messagesRead: [...(s.messagesRead as string[]), `m${upTo(500)}`], smsBalance: (s.smsBalance as number) - 1 }));
  },
};
const act = (p: Phone) => deeds[random() < 0.45 ? "sell" : pick(Object.keys(deeds))](p);

/** For comparing: rounded, and every list in the order of its ids. */
const sorted = (records: Records) => {
  const round = (v: unknown): unknown =>
    typeof v === "number" ? Math.round(v * 1000) / 1000 + 0
    : Array.isArray(v) ? v.map(round).sort((a: any, b: any) => (a?.id && b?.id ? (String(a.id) < String(b.id) ? -1 : 1) : 0))
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, round(x)]))
    : v;
  return Object.fromEntries(
    RECORD_NAMES.map(name => {
      const value = records[name];
      if (name === "messagesRead") return [name, [...new Set(value as string[])].sort()];
      return [name, round(isList(name) ? [...((value as Row[]) || [])].sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1)) : value)];
    })
  );
};
/** The first list two copies disagree about. */
const apart = (a: Records, b: Records): string | null => {
  const x = sorted(a) as Record<string, unknown>;
  const y = sorted(b) as Record<string, unknown>;
  for (const name of RECORD_NAMES) {
    if (JSON.stringify(x[name]) === JSON.stringify(y[name])) continue;
    if (!isList(name)) return `${name}: ${JSON.stringify(x[name])} / ${JSON.stringify(y[name])}`;
    const other = new Map((y[name] as Row[]).map(r => [r.id, r]));
    const row = (x[name] as Row[]).find(r => JSON.stringify(other.get(r.id)) !== JSON.stringify(r));
    return `${name} (${(x[name] as Row[]).length}/${(y[name] as Row[]).length}): ${JSON.stringify(row)} / ${JSON.stringify(row && other.get(row.id))}`;
  }
  return null;
};
const onServer = (shop: string, dir = folder): Records => {
  // As it is on the disk: the whole copy and the steps after it
  const copy = JSON.parse(readFileSync(path.join(dir, "shops", shop, "copy.json"), "utf8"));
  let steps = "";
  try {
    steps = readFileSync(path.join(dir, "shops", shop, "steps.jsonl"), "utf8");
  } catch {
    /* none yet */
  }
  return steps.split("\n").filter(Boolean).map(l => JSON.parse(l)).filter(s => s.rev > copy.rev).reduce((r, s) => applyOps(r, s.ops), copy.records);
};

const newShop = () => {
  const records = emptyRecords({ shopName: "Test shop", ownerName: "Ama", phone: "244000001" }) as Records;
  const product = (id: number, buyPrice: number, stock: number, more: object = {}) => ({ id, name: `P${id}`, sku: `S${id}`, category: "Grocery", buyPrice, sellPrice: buyPrice * 1.25, stock, min: 5, unit: "pcs", status: "in-stock", ...more });
  records.products = [product(1, 10, 12), product(2, 4.5, 40), product(3, 120, 3), product(4, 25, 0), product(5, 7.35, 9), product(6, 0, 0, { type: "service", sellPrice: 15 })];
  records.customers = [1, 2, 3].map(id => ({ id, name: `C${id}`, due: id * 10, totalPurchases: 0, visits: 0, status: "due" }));
  records.suppliers = [1, 2].map(id => ({ id, name: `S${id}`, due: 0, paid: 0, totalPurchases: 0 }));
  records.books = { openingCapital: 0, openedAt: "2026-12-01T00:00:00.000Z" };
  records.books = { openingCapital: booksOff(records), openedAt: "2026-12-01T00:00:00.000Z" };
  return records;
};

/** Puts a shop on a phone and says how it is tied to the server. */
const give = (p: Phone, records: Records, link: Partial<CloudLink>) => {
  saveLink(p.store, { shop: "", token: "", phone: "244000001", owner: true, letter: "", rev: -1, tag: "", at: 0, sure: 0, ...link });
  saveRecords(p.store, records);
  p.open();
};

const SHOP = "a1b2c3d4e5f6a1b2c3d4e5f6";

async function main() {
  await startServer();

  console.log("\n1. An account, and the first phone's shop goes up");
  const up = await call("POST", "signup", { phone: "244000001", password: "correct horse", device: "Phone A" });
  assert(up.status === 200 && up.body.token && up.body.owner && up.body.shops.length === 0, "An owner signs up", up);
  assert((await call("POST", "signup", { phone: "244000001", password: "another one" })).status === 409, "The same number cannot sign up again");
  assert((await call("POST", "signup", { phone: "244000002", password: "123" })).body.error === "password", "A short password is refused");
  assert((await call("POST", "signin", { phone: "244000001", password: "wrong horse" })).status === 401, "A wrong password is refused");
  assert((await call("POST", "signin", { phone: "244999999", password: "wrong horse" })).body.error === "wrong", "An unknown number gets the same answer");
  assert((await call("GET", "me")).status === 401, "Without a key nothing is told");
  const a = new Phone("A");
  give(a, newShop(), { shop: SHOP, token: up.body.token, rev: 0 });
  deeds.spend(a);
  a.save();
  assert(readOutbox(a.store).length === 1, "A bill before the first upload waits in the outbox");
  await a.sync();
  assert(a.link.rev === 1 && readOutbox(a.store).length === 0, "The shop is up, and that bill is not counted twice", { link: a.link, out: readOutbox(a.store) });
  assert(apart(a.state, onServer(SHOP)) === null, "The server has what the phone has", apart(a.state, onServer(SHOP)));

  console.log("\n2. Other phones");
  const second = await call("POST", "signin", { phone: "244000001", password: "correct horse", device: "Phone B" });
  assert(second.body.shops[0]?.id === SHOP && second.body.shops[0].letter === "B" && second.body.shops[0].name === "Test shop", "The owner signs in on a second phone and finds the shop", second.body);
  const b = new Phone("B");
  give(b, {}, { shop: SHOP, token: second.body.token, letter: "B" });
  await b.sync();
  assert(apart(a.state, b.state) === null && b.state.settings !== undefined, "It has every record", apart(a.state, b.state));
  const code = await call("POST", `shops/${SHOP}/code`, {}, up.body.token);
  assert(/^[2-9A-Z]{8}$/.test(code.body.code), "The owner gets a code for a staff phone", code);
  const joined = await call("POST", "link", { code: ` ${code.body.code.slice(0, 4).toLowerCase()} ${code.body.code.slice(4)}`, device: "Phone C" });
  assert(joined.status === 200 && joined.body.owner === false && joined.body.shops[0].letter === "C", "A staff phone gets in with it", joined);
  assert((await call("POST", "link", { code: code.body.code })).status === 404, "The code works once");
  assert((await call("GET", "phones", undefined, joined.body.token)).status === 403, "A staff phone cannot see the phones");
  assert((await call("POST", `shops/${SHOP}/code`, {}, joined.body.token)).status === 403, "…nor let another one in");
  assert((await call("POST", "shops", { id: "ffffffffffffffffffffffff", records: newShop() }, joined.body.token)).status === 403, "…nor add a shop");
  const c = new Phone("C");
  give(c, {}, { shop: SHOP, token: joined.body.token, letter: "C", owner: false });
  await c.sync();

  console.log("\n3. The last ones sold twice");
  {
    const one = (p: Phone, id: number) => rows(p.state, "products").find(x => x.id === id);
    const sellAll = (p: Phone) => {
      const item = one(p, 3);
      const total = item.stock * item.sellPrice;
      const qty = item.stock;
      p.change(s => ({
        products: edit(rows(s, "products"), 3, () => ({ stock: 0 })),
        sales: [{ id: `sale-${newId()}`, grandTotal: total, paid: total, due: 0, items: [{ id: 3, qty, price: item.sellPrice, buyPrice: item.buyPrice }], cogs: qty * item.buyPrice, date: "Dec 25, 2026", createdAt: at() }, ...rows(s, "sales")],
        accounts: edit(rows(s, "accounts"), "cash", x => ({ balance: x.balance + total, in: x.in + total })),
      }));
      made.sales++;
      return total;
    };
    const cash = (p: Phone) => rows(p.state, "accounts").find(x => x.id === "cash").balance;
    const had = cash(a);
    const taken = sellAll(a) + sellAll(b);
    await a.sync();
    await b.sync();
    await a.sync();
    assert(one(a, 3).stock === 0 && one(b, 3).stock === 0, "Nothing is left, and not less than nothing", [one(a, 3), one(b, 3)]);
    assert(taken === 900 && Math.abs(cash(a) - had - taken) < 0.01, "Both sales brought their money in", [had, taken, cash(a)]);
    assert(Math.abs(booksOff(a.state)) < 0.05, "The books balance", booksOff(a.state));
    assert(one(b, 3).status === "out-of-stock", "It shows as out of stock");
  }

  console.log("\n4. One pays from a drawer that another has emptied");
  {
    const empty = (p: Phone) => {
      const cash = rows(p.state, "accounts").find(x => x.id === "cash").balance;
      p.change(s => ({
        expenses: [{ id: `E-${newId()}`, category: "Rent", amount: cash, date: "Dec 25, 2026", createdAt: at(), type: "operational", method: "cash" }, ...rows(s, "expenses")],
        accounts: edit(rows(s, "accounts"), "cash", x => ({ balance: 0, out: x.out + cash })),
      }));
      made.expenses++;
      return cash;
    };
    await b.sync();
    empty(a);
    const cash = empty(b);
    await a.sync();
    await b.sync();
    await a.sync();
    assert(rows(a.state, "accounts").find(x => x.id === "cash").balance === 0, "The drawer is empty, not below", rows(a.state, "accounts")[0]);
    const covered = rows(a.state, "ledger").find(l => l.kind === "capital_in" && /two phones/.test(l.note));
    assert(!!covered && Math.abs(covered.amount - cash) < 0.01, "The rest is booked as the owner's", [cash, rows(a.state, "ledger").slice(0, 3)]);
    assert(Math.abs(booksOff(b.state)) < 0.05, "The books balance", booksOff(b.state));
  }

  console.log("\n5. The same field on two phones: the last word counts");
  {
    a.change(s => ({ settings: { ...(s.settings as object), shopName: "From A", address: "Osu" } }));
    b.change(s => ({ settings: { ...(s.settings as object), shopName: "From B" } }));
    b.save();
    await a.sync();
    await b.sync();
    await a.sync();
    const name = (p: Phone) => (p.state.settings as { shopName: string; address: string });
    assert(name(a).shopName === "From B" && name(b).shopName === "From B" && name(b).address === "Osu", "Both end with the later one, and keep the other field", [name(a), name(b)]);
  }

  console.log("\n5b. Two tabs of one browser save before either has heard of the other");
  {
    const tab = new Phone("tab", a.store);
    const [cash, sales, stock] = [(p: Phone) => rows(p.state, "accounts").reduce((n, x) => n + x.balance, 0), (p: Phone) => rows(p.state, "sales").length, (p: Phone) => rows(p.state, "products").reduce((n, x) => n + x.stock, 0)];
    const before = [cash(a), sales(a), stock(a)];
    deeds.sell(a);
    deeds.sell(tab);
    deeds.spend(tab);
    const both = [cash(a) + cash(tab) - before[0], sales(a) + sales(tab) - before[1], stock(a) + stock(tab) - before[2]].map(r2);
    a.save();
    tab.save();
    assert([cash(tab), sales(tab), stock(tab)].map(r2).join() === both.join(), "The second tab shows both sales", [cash(tab), sales(tab), stock(tab), both]);
    a.hear();
    assert([cash(a), sales(a), stock(a)].map(r2).join() === both.join() && apart(a.state, tab.state) === null, "…and the first one too", apart(a.state, tab.state));
    a.reopen();
    assert(apart(a.state, tab.state) === null, "Both are saved");
    await tab.sync();
    a.hear();
    await a.sync(true);
    assert(apart(a.state, onServer(SHOP)) === null && apart(tab.state, onServer(SHOP)) === null && Math.abs(booksOff(a.state)) < 0.05, "The server has each of them once", apart(a.state, onServer(SHOP)));
  }

  console.log("\n6. A long busy day");
  {
    // The first phone has the app open twice
    const tab = new Phone("A, second tab", a.store);
    const phones = [a, b, c, tab];
    phones.forEach(p => (p.loses = 0.15));
    let restarts = 0;
    let reopened = 0;
    for (let i = 0; i < 1400; i++) {
      const p = pick(phones);
      const luck = random();
      if (random() < 0.2) pick([a, tab]).hear();
      if (luck < 0.62) {
        act(p);
        if (random() < 0.7) p.save();
      } else if (luck < 0.9) {
        // While the question is on its way, people go on
        const going = p.sync(random() < 0.2).catch(e => {
          if (!/offline|lost/.test(String(e))) throw e;
        });
        if (random() < 0.5) act(p);
        await going;
      } else if (luck < 0.95) p.online = !p.online;
      else if (luck < 0.985) {
        p.reopen();
        reopened++;
      } else if (restarts < 8) {
        await stopServer();
        // The power went out in the middle of a line
        const file = path.join(folder, "shops", SHOP, "steps.jsonl");
        if (random() < 0.5) writeFileSync(file, `${readFileSync(file, "utf8")}{"rev":99999,"fr`);
        await startServer();
        restarts++;
      }
    }
    phones.forEach(p => {
      p.online = true;
      p.loses = 0;
    });
    for (let i = 0; i < 2; i++) for (const p of phones) await p.sync();
    for (const p of phones) await p.sync();
    a.hear();
    tab.hear();
    const there = onServer(SHOP);
    for (const p of phones) assert(apart(p.state, there) === null, `Phone ${p.name} has what the server has`, apart(p.state, there));
    assert(phones.every(p => sameTally(tallyOf(p.state), tallyOf(there))), "Their totals agree");
    assert(rows(there, "sales").length === made.sales && new Set(rows(there, "sales").map(s => s.id)).size === made.sales, `All ${made.sales} sales are there, each once`, rows(there, "sales").length);
    assert(Math.abs(booksOff(there)) < 0.05, "The books balance", booksOff(there));
    assert(rows(there, "products").every(p => p.stock >= 0) && rows(there, "accounts").every(x => x.balance > -0.01), "Nothing is below zero", rows(there, "accounts").map(x => x.balance));
    assert(restarts > 2 && reopened > 10, `The server stopped ${restarts} times, an app was reopened ${reopened} times`);
    for (const p of phones) await p.sync(true);
    assert(phones.every(p => p.link.sure > 0 && apart(p.state, there) === null), "Comparing the totals changes nothing");
  }

  console.log("\n7. A phone that was away for a long time");
  {
    b.online = false;
    for (let i = 0; i < 12; i++) deeds.sell(b);
    b.save();
    for (let i = 0; i < 2300; i++) {
      deeds[i % 3 ? "price" : "settings"](a);
      a.save();
      if (i % 90 === 0) await a.sync();
    }
    await a.sync();
    const lines = readFileSync(path.join(folder, "shops", SHOP, "steps.jsonl"), "utf8").split("\n").length;
    assert(lines < 2000, "The server lets old steps go", lines);
    b.online = true;
    await b.sync();
    await a.sync();
    assert(apart(a.state, b.state) === null, "It gets the whole shop, and its own sales are in it", apart(a.state, b.state));
    assert(rows(a.state, "sales").length === made.sales, "No sale is missing", [rows(a.state, "sales").length, made.sales]);
    assert(Math.abs(booksOff(a.state)) < 0.05, "The books balance", booksOff(a.state));
  }

  console.log("\n8. A sale the phone could not even put in the outbox");
  {
    await b.sync(true);
    const link = b.store.getItem("dukan_cloud");
    await new Promise(r => setTimeout(r, 5));
    deeds.sell(b);
    b.save();
    b.store.removeItem("dukan_outbox");
    b.store.setItem("dukan_cloud", link!);
    await b.sync(true);
    await a.sync();
    assert(rows(a.state, "sales").length === made.sales, "It is found when the totals are compared", [rows(a.state, "sales").length, made.sales]);
    assert(apart(a.state, b.state) === null && Math.abs(booksOff(a.state)) < 0.05, "With its stock and its money", apart(a.state, b.state));
  }

  console.log("\n8b. A phone signs in anew while an answer was on its way");
  {
    await a.sync();
    deeds.sell(a);
    a.loses = 1;
    await a.sync().catch(() => {});
    a.loses = 0;
    const again = await call("POST", "signin", { phone: "244000001", password: "correct horse", device: "Phone A" });
    saveLink(a.store, { ...a.link, token: again.body.token, letter: again.body.shops[0].letter });
    await a.sync(true);
    await b.sync(true);
    assert(rows(b.state, "sales").length === made.sales && apart(a.state, b.state) === null && Math.abs(booksOff(a.state)) < 0.05, "The sale it had sent counts once", [rows(b.state, "sales").length, made.sales, apart(a.state, b.state)]);
    const phones = await call("GET", "phones", undefined, a.link.token);
    await call("DELETE", `phones/${up.body.phoneId}`, undefined, a.link.token);
    assert(phones.body.length === 4 && again.body.shops[0].letter === "D", "It gives out numbers with a letter of its own from now on", again.body.shops);
  }

  console.log("\n9. The server goes back to an older copy");
  {
    const older = mkdtempSync(path.join(tmpdir(), "haid-older-"));
    await stopServer();
    cpSync(folder, older, { recursive: true });
    await startServer();
    for (let i = 0; i < 25; i++) {
      act(a);
      a.save();
      act(b);
      b.save();
      if (i % 5 === 0) {
        await a.sync();
        await b.sync();
      }
    }
    await a.sync();
    await b.sync();
    await a.sync();
    const full = a.state;
    await stopServer();
    await startServer(older);
    // Less behind than the phones think: the numbers alone would not tell
    await a.sync();
    await b.sync();
    await a.sync();
    assert(apart(a.state, b.state) === null, "Both phones agree again", apart(a.state, b.state));
    assert(rows(a.state, "sales").length === rows(full, "sales").length && rows(a.state, "expenses").length >= rows(full, "expenses").length, "What it had lost is back");
    assert(Math.abs(booksOff(a.state)) < 0.05, "The books balance", booksOff(a.state));
    await stopServer();
    await startServer();
    rmSync(older, { recursive: true, force: true });
    await a.sync();
    await b.sync();
    await a.sync();
    assert(apart(a.state, b.state) === null, "And after that too", apart(a.state, b.state));
  }

  console.log("\n10. Who may do what");
  {
    assert((await call("POST", "known", { phone: "244000001" })).body.known === true && (await call("POST", "known", { phone: "244000003" })).body.known === false, "The login page can tell a new number from a known one");
    const other = await call("POST", "signup", { phone: "244000003", password: "someone else" });
    assert((await call("POST", `shops/${SHOP}/sync`, { rev: -1, batches: [] }, other.body.token)).status === 410, "Another owner cannot open the shop");
    assert((await call("POST", "shops", { id: SHOP, records: newShop() }, other.body.token)).status === 403, "…nor claim it by its id");
    assert((await call("POST", "shops", { id: "../../accounts/x", records: newShop() }, other.body.token)).status === 400, "An id that is a path is refused");
    const phones = await call("GET", "phones", undefined, a.link.token);
    assert(phones.body.length === 3 && phones.body.filter((p: any) => p.me).length === 1 && !JSON.stringify(phones.body).includes("secret"), "The owner sees three phones and no keys", phones.body);
    assert(new Set(phones.body.map((p: any) => p.name)).size === 3 && phones.body.every((p: any) => p.name), "Phones of one kind have different names", phones.body.map((p: any) => p.name));
    const staff = phones.body.find((p: any) => !p.owner);
    const rev = (await call("GET", `shops/${SHOP}/wait?rev=-1`, undefined, c.link.token)).body.rev;
    const started = Date.now();
    const asleep = call("GET", `shops/${SHOP}/wait?rev=${rev}`, undefined, c.link.token);
    await new Promise(r => setTimeout(r, 60));
    await call("DELETE", `phones/${staff.id}`, undefined, a.link.token);
    const woken = await asleep;
    assert(woken.status === 410 && woken.body.error === "removed" && Date.now() - started < 2000, "A removed phone that waits for news hears it at once", [woken, Date.now() - started]);
    const gone = await call("POST", `shops/${SHOP}/sync`, { rev: -1, batches: [] }, c.link.token);
    assert(gone.status === 410 && gone.body.error === "removed", "A removed phone is told so and gets nothing", gone);
    assert((await call("GET", "me", undefined, `${a.link.token.slice(0, -4)}0000`)).status === 401, "A wrong key is not the same as a removed phone");
    const [accountId, , secret] = a.link.token.split(".");
    const never = await call("GET", "me", undefined, `${accountId}.0123456789ab.${secret}`);
    assert(never.status === 401 && never.body.error === "signin", "A phone this server never heard of has to sign in again, not to wipe itself", never);
    assert((await call("POST", "prove", { password: "wrong horse" }, a.link.token)).body.error === "wrong", "A wrong password is not proven");
    assert((await call("POST", "prove", { password: "correct horse" }, a.link.token)).status === 200, "The right one is");
    const guest = await call("POST", "link", { code: (await call("POST", `shops/${SHOP}/code`, {}, a.link.token)).body.code });
    assert(guest.body.owner === false && (await call("POST", "prove", { password: "correct horse" }, guest.body.token)).status === 200, "A phone let in with a code can check the owner's password");
    const kept = await Promise.all([
      call("POST", "password", { password: "taken over" }, guest.body.token), call("POST", "recovery", {}, guest.body.token),
      call("GET", "phones", undefined, guest.body.token), call("POST", `shops/${SHOP}/code`, {}, guest.body.token),
    ]);
    assert(kept.every(k => k.status === 403), "It can change nothing about the account", kept.map(k => k.status));
    assert((await call("POST", "signout", {}, guest.body.token)).status === 200 && (await call("GET", "me", undefined, guest.body.token)).body.error === "removed", "It can leave");
    assert((await call("POST", "password", { password: "correct horse 2" }, a.link.token)).status === 200, "The owner sets a new password from their own phone");
    assert((await call("POST", "signin", { phone: "244000001", password: "correct horse 2" })).status === 200, "It works from then on");
    const rec = await call("POST", "recovery", {}, a.link.token);
    assert(/^[2-9A-Z]{12}$/.test(rec.body.code), "The owner gets a recovery code");
    assert((await call("POST", "recover", { phone: "244000001", code: "AAAABBBBCCCC", password: "new password" })).status === 401, "A wrong recovery code is refused");
    const back = await call("POST", "recover", { phone: "244000001", code: rec.body.code, password: "new password" });
    assert(back.status === 200 && back.body.shops[0].id === SHOP && back.body.recovery === false, "The right one sets a new password and opens the shop", back);
    assert((await call("POST", "recover", { phone: "244000001", code: rec.body.code, password: "third password" })).status === 401, "It works once");
    assert((await call("POST", "signin", { phone: "244000001", password: "correct horse 2" })).status === 401, "The old password is out");
    let blocked = 0;
    for (let i = 0; i < 14; i++) if ((await call("POST", "signin", { phone: "244000003", password: `guess ${i}` })).status === 429) blocked++;
    assert(blocked >= 3, "Guessing is stopped after ten tries", blocked);
    const files = readdirSync(path.join(folder, "accounts")).filter(f => f.endsWith(".json")).map(f => readFileSync(path.join(folder, "accounts", f), "utf8")).join("");
    assert(!files.includes("new password") && !files.includes(a.link.token.split(".")[2]) && !files.includes(rec.body.code), "No password, key or code is kept as it is");
  }

  console.log("\n11. Nonsense");
  {
    const token = a.link.token;
    const bad = (body: unknown, raw?: string) => call("POST", `shops/${SHOP}/sync`, body, token, raw);
    assert((await bad(undefined, "{not json")).status === 400, "Text that is not JSON");
    assert((await bad(undefined, '{"rev":1,"batches":[],"__proto__":{"x":1}}')).status === 400, "A prototype");
    assert((await bad({ rev: "x", batches: [] })).status === 400, "A step that is no number");
    const before = onServer(SHOP);
    const odd = await bad({ rev: a.link.rev, tag: a.link.tag, batches: [{ id: 1e6, ops: [{ c: "secrets", id: "1", v: { id: "1" } }, { c: "products", id: "1", add: { price: 5 } }, { c: "products", id: 5 }, null] }] });
    assert(odd.status === 200 && odd.body.got[0] === 1e6 && apart(before, onServer(SHOP)) === null, "Changes it does not know are left out and hold up nothing", odd);
    assert((await call("GET", "nothing", undefined, token)).status === 404, "A question it does not know");
    const signin = await fetch(`${base}/api/signin`, { method: "POST", body: "x".repeat(70_000) });
    assert(signin.status === 413, "A sign-in the size of a book", signin.status);
  }

  console.log("\n12. A shop is taken off the server");
  {
    const token = a.link.token;
    assert((await call("POST", `shops/${SHOP}/remove`, { password: "correct horse" }, token)).status === 401, "Not without the password");
    assert((await call("POST", `shops/${SHOP}/remove`, { password: "new password" }, token)).status === 200, "With it");
    assert((await call("POST", `shops/${SHOP}/sync`, { rev: 1, batches: [] }, token)).body.error === "no-shop", "It is gone for every phone");
    assert(readdirSync(path.join(folder, "shops", "removed")).length === 1, "The files are put aside, not wiped");
  }
}

try {
  await main();
} catch (e) {
  failed++;
  console.error("  ✗ FAIL: the test stopped", e);
}
await stopServer();
rmSync(folder, { recursive: true, force: true });
console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
