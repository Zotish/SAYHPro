/**
 * What the app asks the server for: signing in, letting phones in, and keeping
 * each shop the same on all of them. Works as a step in any Node server, so the
 * development server and the real one use the same code.
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import type { Server, Socket } from "node:net";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { gunzip, gzip } from "node:zlib";
import type { Op } from "../src/sync/ops.ts";
import type { Batch, SyncRequest } from "../src/sync/merge.ts";
import { isList, isSingle, RECORD_NAMES, ruleOf } from "../src/sync/records.ts";
import { fits, hashed, limits, newCode, openAccounts, readCode, type Account, type Accounts, type Phone } from "./accounts.ts";
import { takeFolder } from "./files.ts";
import { MOST_BATCHES, NoShop, openShops } from "./shops.ts";

/** An answer the app understands, other than "here you are". */
class Refuse extends Error {
  status: number;
  code: string;
  seconds?: number;
  constructor(status: number, code: string, seconds?: number) {
    super(code);
    this.status = status;
    this.code = code;
    this.seconds = seconds;
  }
}

const MB = 1024 * 1024;
const SMALL = 64 * 1024;
const WAIT_MS = 25_000;
const CODE_MS = 10 * 60_000;
const QUARTER_HOUR = 15 * 60_000;
const MIN_PASSWORD = 6;

// ---------- Reading what comes in ----------

const unzip = (data: Buffer, most: number) =>
  new Promise<Buffer>((resolve, reject) => gunzip(data, { maxOutputLength: most }, (e, out) => (e ? reject(new Refuse(413, "big")) : resolve(out))));

async function readBody(req: IncomingMessage, most: number): Promise<any> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > most) throw new Refuse(413, "big");
    parts.push(part);
  }
  const data = req.headers["content-encoding"] === "gzip" ? await unzip(Buffer.concat(parts), most) : Buffer.concat(parts);
  const text = data.toString("utf8");
  if (text.includes('"__proto__"')) throw new Refuse(400, "bad");
  try {
    const body = JSON.parse(text || "{}");
    if (typeof body === "object" && body !== null) return body;
  } catch {
    /* told below */
  }
  throw new Refuse(400, "bad");
}

const text = (value: unknown, most: number) => (typeof value === "string" ? value.trim().slice(0, most) : "");
const isFields = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A change the server does not understand is left out: refusing it would hold up everything after it. */
const isOp = (op: any): op is Op =>
  isFields(op) &&
  typeof op.c === "string" &&
  (isList(op.c) ? typeof op.id === "string" && op.id.length > 0 && op.id.length < 120 : isSingle(op.c) && !op.v && !op.del) &&
  (op.v === undefined || (isFields(op.v) && String(op.v.id) === op.id)) &&
  (op.set === undefined || isFields(op.set)) &&
  (op.unset === undefined || (Array.isArray(op.unset) && op.unset.every(k => typeof k === "string"))) &&
  (op.add === undefined || (isFields(op.add) && Object.entries(op.add).every(([k, n]) => Number.isFinite(n) && !!ruleOf(op.c as Op["c"]).adds?.includes(k)))) &&
  (op.rows === undefined || (isFields(op.rows) && Object.values(op.rows).every(r => isFields(r) && isRows(r.put) && (r.del === undefined || Array.isArray(r.del))))) &&
  (op.saw === undefined || (isFields(op.saw) && Number.isFinite(op.saw.stock) && Number.isFinite(op.saw.buyPrice)));
const isRows = (v: unknown): boolean => v === undefined || (Array.isArray(v) && v.every(r => isFields(r) && r.id !== undefined));

function readSync(body: any): SyncRequest {
  const batches: Batch[] = (Array.isArray(body.batches) ? body.batches : []).map((b: any) => {
    if (!Number.isSafeInteger(b?.id) || !Array.isArray(b.ops)) throw new Refuse(400, "bad");
    return { id: b.id, ops: b.ops.filter(isOp) };
  });
  if (!Number.isSafeInteger(body.rev) || batches.length > MOST_BATCHES) throw new Refuse(400, "bad");
  return { rev: body.rev, tag: text(body.tag, 20), batches, ...(isFields(body.tally) ? { tally: body.tally as SyncRequest["tally"] } : {}) };
}

function readRecords(body: any) {
  const records = isFields(body.records) ? body.records : {};
  for (const name of RECORD_NAMES) {
    const value = records[name];
    if (isList(name) && value !== undefined && !(Array.isArray(value) && isRows(value))) throw new Refuse(400, "bad");
  }
  if (!Array.isArray(records.products) || !isFields(records.settings)) throw new Refuse(400, "bad");
  return records;
}

const readPhone = (value: unknown): string => {
  const digits = text(value, 20).replace(/\D/g, "");
  if (digits.length !== 9) throw new Refuse(400, "phone");
  return digits;
};
const readPassword = (value: unknown): string => {
  if (typeof value !== "string" || value.length < MIN_PASSWORD || value.length > 200) throw new Refuse(400, "password");
  return value;
};

/**
 * Opened as "localhost", the app has an address no other phone can use. This is
 * the one on the Wi-Fi, or "" when the server listens to this computer only.
 */
function nearOf(req: IncomingMessage): { near?: string } {
  const local = /^(?:localhost|127\.0\.0\.1)(:\d+)?$/.exec(String(req.headers.host || ""));
  if (!local) return {};
  const at = (req.socket as Socket & { server?: Server }).server?.address();
  if (at && typeof at === "object" && /^(127\.|::1$)/.test(at.address)) return { near: "" };
  const own = Object.entries(networkInterfaces())
    .flatMap(([name, list = []]) => list.filter(a => a.family === "IPv4" && !a.internal).map(a => ({ name, address: a.address })))
    .sort((a, b) => Number(/^(en|wl|eth)/.test(b.name)) - Number(/^(en|wl|eth)/.test(a.name)))[0];
  return { near: own ? `http://${own.address}${local[1] || ""}` : "" };
}

// ---------- Answering ----------

function send(req: IncomingMessage, res: ServerResponse, status: number, body: unknown) {
  const json = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  if (json.length < 1400 || !/\bgzip\b/.test(String(req.headers["accept-encoding"] || ""))) return void res.end(json);
  gzip(json, (e, small) => {
    if (e) return void res.end(json);
    res.setHeader("content-encoding", "gzip");
    res.setHeader("vary", "accept-encoding");
    res.end(small);
  });
}

export interface ApiOptions {
  /** Where everything is kept. */
  folder: string;
  /** Other sites the app may be opened from, when it is not served from here. */
  origins?: string[];
  /** It stands behind a proxy, which says who is asking. Without one that header could be anybody's word. */
  proxy?: boolean;
}

type Step = (req: IncomingMessage, res: ServerResponse, next?: () => void) => void;

export function createApi({ folder, origins = [], proxy = false }: ApiOptions): Step {
  // Opened by the first question, so a server that nobody asks anything makes no folder
  let opening: Promise<{ accounts: Accounts; shops: ReturnType<typeof openShops> }> | null = null;
  const open = () =>
    (opening ??= (async () => {
      takeFolder(folder);
      const accounts = await openAccounts(path.join(folder, "accounts"));
      const shops = openShops(path.join(folder, "shops"));
      setInterval(shops.tidy, 60_000).unref();
      return { accounts, shops };
    })().catch(e => {
      opening = null;
      throw e;
    }));

  /** Wrong passwords: from one place for one number, for one number from anywhere, and from one place. */
  const byBoth = limits(10, QUARTER_HOUR);
  const byNumber = limits(40, QUARTER_HOUR);
  const byPlace = limits(60, QUARTER_HOUR);
  const signups = limits(20, 60 * 60_000);
  const looks = limits(60, QUARTER_HOUR);
  const codes = new Map<string, { account: string; shop: string; until: number }>();

  /** Phones that wait for news, by their id. */
  const asleep = new Map<string, Set<AbortController>>();
  /** Signs phones out. One that waits for news hears it at once. */
  const signOut = async (accounts: Accounts, account: Account, which: (phone: Phone) => boolean) => {
    const gone = account.phones.filter(which);
    await accounts.dropPhones(account, p => gone.includes(p));
    for (const p of gone) asleep.get(p.id)?.forEach(call => call.abort());
  };

  /** Where a question comes from. */
  const placeOf = (req: IncomingMessage) => (proxy && String(req.headers["x-forwarded-for"] || "").split(",").pop()?.trim()) || req.socket.remoteAddress || "";
  const hold = (seconds: number) => {
    if (seconds) throw new Refuse(429, "wait", seconds);
  };

  async function answer(req: IncomingMessage, res: ServerResponse, url: URL): Promise<unknown> {
    const [, , part, id, deed] = url.pathname.split("/");
    const ask = `${req.method} ${part}${id ? "/:" : ""}${deed ? `/${deed}` : ""}`;
    if (ask === "GET ping") return { haid: 1 };
    const { accounts, shops } = await open();
    const place = placeOf(req);

    const nameOf = (shop: string) => shops.look(shop, r => String((r.settings as { shopName?: string } | undefined)?.shopName || "")).catch(() => "");
    const welcome = async (account: Account, phone: Phone, token?: string) => ({
      ...(token ? { token } : {}),
      phoneId: phone.id,
      phone: account.phone,
      owner: !phone.shops,
      recovery: !!account.recovery,
      shops: await Promise.all((await accounts.shopsOf(account, phone)).map(async s => ({ ...s, name: await nameOf(s.id) }))),
    });
    /** The account, when the password is right. */
    const prove = async (number: string, password: unknown, kept: (a: Account) => Account["password"] | undefined, what: string) => {
      const both = `${number} ${place}`;
      hold(byBoth.wait(both) || byNumber.wait(number) || byPlace.wait(place));
      const account = accounts.byPhone(number);
      if (!(await fits(String(password ?? "").slice(0, 200), account && kept(account)))) {
        byBoth.miss(both);
        byNumber.miss(number);
        byPlace.miss(place);
        throw new Refuse(401, what);
      }
      byBoth.clear(both);
      return account!;
    };

    // ---------- Before signing in ----------
    switch (ask) {
      // Whether to ask for a password or offer to sign up. Signing up tells the same, so this gives nothing away
      case "POST known": {
        const number = readPhone((await readBody(req, SMALL)).phone);
        hold(looks.wait(place));
        looks.miss(place);
        return { known: !!accounts.byPhone(number) };
      }
      case "POST signup": {
        const body = await readBody(req, SMALL);
        const number = readPhone(body.phone);
        const password = readPassword(body.password);
        hold(signups.wait(place));
        if (accounts.byPhone(number)) throw new Refuse(409, "taken");
        signups.miss(place);
        const account = await accounts.create(number, await hashed(password));
        if (!account) throw new Refuse(409, "taken");
        const { phone, token } = await accounts.addPhone(account, text(body.device, 60));
        return welcome(account, phone, token);
      }
      case "POST signin": {
        const body = await readBody(req, SMALL);
        const account = await prove(readPhone(body.phone), body.password, a => a.password, "wrong");
        const { phone, token } = await accounts.addPhone(account, text(body.device, 60));
        return welcome(account, phone, token);
      }
      case "POST recover": {
        const body = await readBody(req, SMALL);
        const password = readPassword(body.password);
        const account = await prove(readPhone(body.phone), readCode(body.code), a => a.recovery, "code");
        account.password = await hashed(password);
        delete account.recovery;
        const { phone, token } = await accounts.addPhone(account, text(body.device, 60));
        return welcome(account, phone, token);
      }
      case "POST link": {
        const body = await readBody(req, SMALL);
        hold(byPlace.wait(place));
        const code = readCode(body.code);
        const found = codes.get(code);
        const account = found && found.until > Date.now() ? accounts.byId(found.account) : undefined;
        if (!found || !account?.shops.some(s => s.id === found.shop)) {
          byPlace.miss(place);
          throw new Refuse(404, "code");
        }
        codes.delete(code);
        const { phone, token } = await accounts.addPhone(account, text(body.device, 60), [found.shop]);
        return welcome(account, phone, token);
      }
    }

    // ---------- Who is asking ----------
    const who = accounts.who(String(req.headers.authorization || "").replace(/^Bearer /, ""));
    if (who === "removed") throw new Refuse(410, "removed");
    if (!who) throw new Refuse(401, "signin");
    const { account, phone } = who;
    const now = Date.now();
    if (now - Date.parse(phone.seen) > 60 * 60_000) {
      phone.seen = new Date(now).toISOString();
      void accounts.save(account);
    } else phone.seen = new Date(now).toISOString();

    const ownerOnly = () => {
      if (phone.shops) throw new Refuse(403, "owner");
    };

    // ---------- One shop ----------
    if (part === "shops" && id) {
      if (!account.shops.some(s => s.id === id) || (phone.shops && !phone.shops.includes(id))) throw new Refuse(410, "no-shop");
      switch (ask) {
        case "POST shops/:/sync":
          return shops.sync(id, phone.id, readSync(await readBody(req, 24 * MB)));
        case "GET shops/:/wait": {
          const call = new AbortController();
          res.once("close", () => call.abort());
          const calls = asleep.get(phone.id) || new Set();
          asleep.set(phone.id, calls.add(call));
          const rev = await shops.wait(id, Number(url.searchParams.get("rev")) || 0, WAIT_MS, call.signal).finally(() => {
            calls.delete(call);
            if (!calls.size) asleep.delete(phone.id);
          });
          if (!account.phones.includes(phone)) throw new Refuse(410, "removed");
          return { rev };
        }
        case "POST shops/:/code": {
          ownerOnly();
          for (const [c, x] of codes) if (x.until < now || (x.account === account.id && x.shop === id)) codes.delete(c);
          const code = newCode(8);
          codes.set(code, { account: account.id, shop: id, until: now + CODE_MS });
          return { code, seconds: CODE_MS / 1000, ...nearOf(req) };
        }
        case "POST shops/:/remove": {
          ownerOnly();
          const body = await readBody(req, SMALL);
          await prove(account.phone, body.password, a => a.password, "wrong");
          account.shops = account.shops.filter(s => s.id !== id);
          // A phone that was let in for this shop alone has nothing left to open
          await signOut(accounts, account, p => !!p.shops && p.shops.every(s => s === id));
          await shops.remove(id);
          return {};
        }
      }
      throw new Refuse(404, "unknown");
    }

    // ---------- The account ----------
    switch (ask) {
      case "GET me":
        return welcome(account, phone);
      case "POST signout":
        await signOut(accounts, account, p => p === phone);
        return {};
      case "POST shops": {
        ownerOnly();
        const body = await readBody(req, 96 * MB);
        const shop = text(body.id, 40);
        if (!/^[a-z0-9]{12,40}$/.test(shop)) throw new Refuse(400, "bad");
        const records = readRecords(body);
        // Someone who was once let into a shop knows its id; that does not make it theirs
        if ((accounts.ofShop(shop) ?? account) !== account) throw new Refuse(403, "owner");
        const got = (Array.isArray(body.got) ? body.got : []).filter(Number.isSafeInteger);
        const made = await shops.create(shop, phone.id, records, got);
        if (!account.shops.some(s => s.id === shop)) await accounts.addShop(account, phone, shop);
        return { ...made, letter: phone.letters[shop] ?? "" };
      }
      case "GET phones":
        ownerOnly();
        return account.phones.map(p => ({ id: p.id, name: p.name, owner: !p.shops, shops: p.shops, added: p.added, seen: p.seen, me: p === phone }));
      case "POST phones/:": {
        ownerOnly();
        const body = await readBody(req, SMALL);
        const other = account.phones.find(p => p.id === id);
        if (!other) return {};
        if (body.name !== undefined) other.name = text(body.name, 60) || other.name;
        await accounts.save(account);
        return {};
      }
      case "DELETE phones/:":
        ownerOnly();
        await signOut(accounts, account, p => p.id === id && p !== phone);
        return {};
      case "POST prove": {
        const body = await readBody(req, SMALL);
        await prove(account.phone, body.password, a => a.password, "wrong");
        return {};
      }
      // A phone of the owner may do these two without the old password, which is often what was forgotten:
      // the app asks for the phone's own screen lock first
      case "POST password": {
        ownerOnly();
        const body = await readBody(req, SMALL);
        account.password = await hashed(readPassword(body.password));
        await accounts.save(account);
        return {};
      }
      case "POST recovery": {
        ownerOnly();
        const code = newCode(12);
        account.recovery = await hashed(code);
        await accounts.save(account);
        return { code };
      }
    }
    throw new Refuse(404, "unknown");
  }

  return (req, res, next) => {
    const url = new URL(req.url || "/", "http://haid");
    if (!url.pathname.startsWith("/api/")) return next ? next() : send(req, res, 404, { error: "unknown" });
    const origin = String(req.headers.origin || "");
    if (origin && origins.includes(origin)) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("vary", "origin");
      if (req.method === "OPTIONS") {
        res.setHeader("access-control-allow-headers", "authorization, content-type, content-encoding");
        res.setHeader("access-control-allow-methods", "GET, POST, DELETE");
        res.setHeader("access-control-max-age", "86400");
        res.statusCode = 204;
        return void res.end();
      }
    }
    answer(req, res, url).then(
      body => send(req, res, 200, body),
      e => {
        if (e instanceof Refuse) return send(req, res, e.status, { error: e.code, ...(e.seconds ? { seconds: e.seconds } : {}) });
        if (e instanceof NoShop) return send(req, res, 410, { error: "no-shop" });
        // What went wrong is for the one who runs the server, not for whoever asked
        console.error("[haid]", e instanceof Error ? e.message : e);
        send(req, res, 503, { error: "server" });
      }
    );
  };
}
