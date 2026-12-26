/**
 * The cloud as the app uses it: signing in, letting phones in, and keeping the
 * shops on this phone up to date while the app is open. Without a server, or
 * without a connection, everything goes on working; what is new waits its turn.
 */

import { clearShop, dropAtStart, openShopId, phoneShops, recordsOf, savePhoneShop } from "../utils/shopStore";
import { clearSession } from "../utils/auth";
import { dropLink, exchange, readLink, readOutbox, saveLink, type Ask, type Hooks, type Kept } from "./engine";
import { tallyOf } from "./merge";

/** Where the server is. Empty: the same address as the app. */
const SERVER = String(import.meta.env.VITE_HAID_API || "").replace(/\/+$/, "");

// ==========================================
// ASKING THE SERVER
// ==========================================

/**
 * offline   no connection, or the server is not answering
 * none      there is no HAID server at this address
 * Any other word is the server's own (see server/api.ts).
 */
export class CloudError extends Error {
  code: string;
  /** How long to wait before trying again. */
  seconds?: number;
  constructor(code: string, seconds?: number) {
    super(code);
    this.code = code;
    this.seconds = seconds;
  }
}
export const problemOf = (e: unknown): string => (e instanceof CloudError ? e.code : "server");

const small = async (text: string): Promise<Blob | null> => {
  if (text.length < 2000 || typeof CompressionStream === "undefined") return null;
  return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
};

async function ask<T>(method: string, path: string, body?: unknown, token = "", { signal, wait = 60_000 }: { signal?: AbortSignal; wait?: number } = {}): Promise<T> {
  const stop = new AbortController();
  const timer = window.setTimeout(() => stop.abort(), wait);
  signal?.addEventListener("abort", () => stop.abort());
  try {
    const text = body === undefined ? undefined : JSON.stringify(body);
    const packed = text === undefined ? null : await small(text);
    const res = await fetch(`${SERVER}/api/${path}`, {
      method,
      cache: "no-store",
      signal: stop.signal,
      // Still sent when the app is closed right after
      keepalive: text !== undefined && (packed ? packed.size : text.length) < 50_000,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(text === undefined ? {} : { "content-type": "application/json" }),
        ...(packed ? { "content-encoding": "gzip" } : {}),
      },
      ...(text === undefined ? {} : { body: packed ?? text }),
    }).catch(() => {
      throw new CloudError("offline");
    });
    const answer = await res.json().catch(() => null);
    if (typeof answer !== "object" || answer === null) throw new CloudError(res.status >= 500 ? "offline" : "none");
    if (!res.ok) throw new CloudError(String(answer.error || "server"), Number(answer.seconds) || undefined);
    return answer as T;
  } finally {
    window.clearTimeout(timer);
  }
}

let found = false;
/** Is there a server? */
export async function cloudThere(): Promise<"yes" | "none" | "offline"> {
  if (found) return "yes";
  try {
    const answer = await ask<{ haid?: number }>("GET", "ping", undefined, "", { wait: 8000 });
    found = answer.haid === 1;
    return found ? "yes" : "none";
  } catch (e) {
    return problemOf(e) === "offline" ? "offline" : "none";
  }
}

// ==========================================
// THE OWNER'S ACCOUNT ON THIS PHONE
// ==========================================

interface Welcome {
  token: string;
  phone: string;
  owner: boolean;
  recovery: boolean;
  shops: Array<{ id: string; letter: string; name: string }>;
}

const accountKey = (phone: string) => `haid-cloud:${phone}`;
/** The key of this phone to the owner's account, if it has one. */
const accountToken = (phone: string | null): string => {
  try {
    return (phone && localStorage.getItem(accountKey(phone))) || "";
  } catch {
    return "";
  }
};
const keepToken = (phone: string, token: string) => {
  try {
    localStorage.setItem(accountKey(phone), token);
  } catch {
    /* asked for again next time */
  }
};

const linkOf = (shop: string) => readLink(recordsOf(shop));
/** What a shop on this phone is called on the server. */
export const shopOnServer = (shop: string) => linkOf(shop)?.shop;
/** Does this number have an account in the cloud, as far as this phone knows? */
export const inCloud = (phone: string) => !!accountToken(phone) || phoneShops().some(s => linkOf(s.id)?.phone === phone);

function deviceName(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? "Android phone" : "Android tablet";
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows computer";
  return "Computer";
}

const newShopId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, "0")).join("");

/** Ties a shop on this phone to the owner's account. It goes up with the next exchange. */
export function putInCloud(shop: string, phone: string): boolean {
  const token = accountToken(phone);
  if (!token) return false;
  saveLink(recordsOf(shop), { shop: newShopId(), token, phone, owner: true, letter: "", rev: 0, tag: "", at: 0, sure: 0 });
  return true;
}

/** Puts the account's shops on this phone. `free`: the first place, when only the demo is in it. */
async function takeShops(w: Welcome, free: boolean): Promise<void> {
  if (w.owner) keepToken(w.phone, w.token);
  for (const s of w.shops) {
    const known = phoneShops().find(p => linkOf(p.id)?.shop === s.id);
    const link = known && linkOf(known.id);
    if (known && link) {
      // A phone of the owner stays one, also when a code for staff is used on it
      if (link.owner && !w.owner) continue;
      saveLink(recordsOf(known.id), { ...link, token: w.token, phone: w.phone, owner: w.owner, letter: s.letter });
      savePhoneShop({ ...known, owner: w.phone });
      continue;
    }
    const id = free ? "" : s.id;
    const store = recordsOf(id);
    clearShop(id);
    saveLink(store, { shop: s.id, token: w.token, phone: w.phone, owner: w.owner, letter: s.letter, rev: -1, tag: "", at: 0, sure: 0 });
    try {
      await exchange(store, askFor(store));
    } catch (e) {
      clearShop(id);
      throw e;
    }
    store.setItem("dukan_own", "1");
    savePhoneShop({ id, name: s.name, owner: w.phone });
    free = false;
  }
}

/** Is this phone one of the owner's already? Then a forgotten password can be set anew from here. */
export const isOwnersPhone = (phone: string) => !!accountToken(phone);
/** A new password for the account, from a phone of the owner, without the old one. */
export const resetPassword = (phone: string, password: string) => ask("POST", "password", { password }, accountToken(phone));

/** Is there an account for this number? */
export const hasAccount = async (phone: string) => (await ask<{ known: boolean }>("POST", "known", { phone }, "", { wait: 12_000 })).known;
/** An account for this number. The shop goes up once there is one (putInCloud). */
export async function signUp(phone: string, password: string): Promise<void> {
  const w = await ask<Welcome>("POST", "signup", { phone, password, device: deviceName() });
  keepToken(phone, w.token);
}
export async function signIn(phone: string, password: string, free: boolean): Promise<void> {
  // A phone that is signed in already stays the phone it is: only the password is checked
  const mine = accountToken(phone);
  if (mine) {
    try {
      await ask("POST", "prove", { password }, mine);
      return await takeShops({ ...(await ask<Welcome>("GET", "me", undefined, mine)), token: mine }, free);
    } catch (e) {
      if (problemOf(e) !== "signin" && problemOf(e) !== "removed") throw e;
    }
  }
  await takeShops(await ask<Welcome>("POST", "signin", { phone, password, device: deviceName() }), free);
}
/** With the recovery code instead of the password, which is set anew. */
export const recover = async (phone: string, code: string, password: string, free: boolean): Promise<void> =>
  takeShops(await ask<Welcome>("POST", "recover", { phone, code, password, device: deviceName() }), free);
/** With a code from the owner: this phone opens that one shop. The number it belongs to comes back. */
export async function join(code: string, free: boolean): Promise<string> {
  const w = await ask<Welcome>("POST", "link", { code, device: deviceName() });
  await takeShops(w, free);
  return w.phone;
}

const token = () => {
  const link = linkOf(openShopId());
  if (!link) throw new CloudError("signin");
  return link.token;
};

export interface CloudPhone {
  id: string;
  name: string;
  owner: boolean;
  /** The shops it was let in to, by their id on the server. The owner's phones open all of them. */
  shops?: string[];
  added: string;
  seen: string;
  me: boolean;
}
export const phones = () => ask<CloudPhone[]>("GET", "phones", undefined, token());
export const removePhone = (id: string) => ask("DELETE", `phones/${id}`, undefined, token());
export const renamePhone = (id: string, name: string) => ask("POST", `phones/${id}`, { name }, token());
/** A code that lets one more phone into the shop now open. `near`: the server's address on the Wi-Fi, if the app was opened without one ("": it has none). */
export const phoneCode = () => ask<{ code: string; seconds: number; near?: string }>("POST", `shops/${linkOf(openShopId())?.shop}/code`, {}, token());
export const hasRecovery = async () => (await ask<Welcome>("GET", "me", undefined, token())).recovery;
export const newRecovery = async () => (await ask<{ code: string }>("POST", "recovery", {}, token())).code;
export const newPassword = (password: string) => ask("POST", "password", { password }, token());
/** Is this the password of the account the open shop belongs to? For a phone that was let in with a code. */
export const isPassword = async (password: string): Promise<boolean> => {
  try {
    await ask("POST", "prove", { password }, token());
    return true;
  } catch (e) {
    if (problemOf(e) === "wrong") return false;
    throw e;
  }
};

/** The cloud lets go of the shop now open; the records stay on this phone. */
export async function takeOutOfCloud(password: string): Promise<void> {
  await ask("POST", `shops/${linkOf(openShopId())?.shop}/remove`, { password }, token());
  dropLink(recordsOf(openShopId()));
  tell();
}

/** This phone leaves the account: its shops go off this phone. Not while something here is not in the cloud yet. */
export async function leaveCloud(): Promise<void> {
  const mine = token();
  const stores = phoneShops().map(s => recordsOf(s.id)).filter(store => readLink(store)?.token === mine);
  for (const store of stores) while (await exchange(store, askFor(store)));
  await ask("POST", "signout", {}, mine);
  goAway(mine);
}

// ==========================================
// KEEPING THE OPEN SHOP UP TO DATE
// ==========================================

export interface CloudState {
  /** off: this shop is only on this phone. signin: the server wants the password again. */
  status: "off" | "busy" | "saved" | "offline" | "signin";
  /** The number of the account, and whether this is one of the owner's phones. */
  phone: string;
  owner: boolean;
  /** Changes on this phone that the server does not have yet. */
  waiting: number;
  /** When all of them were last there (epoch ms). */
  at: number;
}

interface Open {
  shop: string;
  store: Kept;
  hooks: Pick<Hooks, "save" | "show">;
  over: boolean;
  busy: boolean;
  again: boolean;
  trouble: "" | "offline" | "signin";
  failures: number;
  checked: number;
  timer: number;
  waits: AbortController | null;
}

const CHECK_EVERY = 15 * 60_000;
const OTHERS_EVERY = 10 * 60_000;
let open: Open | null = null;
let othersAt = 0;

let state: CloudState = { status: "off", phone: "", owner: false, waiting: 0, at: 0 };
const watchers = new Set<() => void>();
export const cloudState = () => state;
export const watchCloud = (hear: () => void) => {
  watchers.add(hear);
  return () => void watchers.delete(hear);
};

function tell() {
  const link = open && readLink(open.store);
  const waiting = open && link ? readOutbox(open.store).length : 0;
  const next: CloudState =
    open && link
      ? { status: open.trouble || (open.busy || waiting || link.rev < 1 ? "busy" : "saved"), phone: link.phone, owner: link.owner, waiting, at: link.at }
      : { status: "off", phone: "", owner: false, waiting: 0, at: 0 };
  if (JSON.stringify(next) === JSON.stringify(state)) return;
  state = next;
  watchers.forEach(hear => hear());
}

function askFor(store: Kept, signal?: AbortSignal): Ask {
  return (method, path, body) => ask(method, path, body, readLink(store)?.token, { signal, wait: 180_000 });
}

/** The server no longer lets this phone into some shops: they go off it when the app starts again. */
function goAway(lostToken: string) {
  const gone = phoneShops().filter(s => linkOf(s.id)?.token === lostToken);
  try {
    localStorage.setItem("haid-left", gone.map(s => s.name).filter(Boolean).join(", "));
    for (const s of gone) localStorage.removeItem(accountKey(s.owner || ""));
  } catch {
    /* it is only what the next page says */
  }
  dropAtStart(gone.map(s => s.id));
  clearSession();
  window.location.replace(window.location.pathname);
}

/** The shop is gone from the server, or this phone from the account. */
function lost(store: Kept, code: string) {
  const link = readLink(store);
  if (!link) return;
  if (code === "no-shop" && link.owner) dropLink(store);
  else goAway(link.token);
}

async function run(me: Open): Promise<void> {
  window.clearTimeout(me.timer);
  if (me.over || !readLink(me.store)) return tell();
  if (me.busy) return void (me.again = true);
  me.busy = true;
  me.waits?.abort();
  tell();
  try {
    const askNow = askFor(me.store);
    // What was typed just now goes along. An app that is being closed has saved it already, and cannot wait
    if (document.visibilityState === "visible") await me.store.inTurn?.(() => me.hooks.save?.());
    do {
      me.again = false;
      while (!me.over && (await exchange(me.store, askNow, me.hooks))) tell();
      if (!me.over && Date.now() - me.checked > CHECK_EVERY) {
        me.checked = Date.now();
        me.again = await exchange(me.store, askNow, { ...me.hooks, check: tallyOf });
      }
    } while (me.again && !me.over);
    me.failures = 0;
    me.trouble = "";
  } catch (e) {
    trouble(me, e);
  }
  me.busy = false;
  tell();
  if (me.trouble) return;
  void listen(me);
  if (Date.now() - othersAt > OTHERS_EVERY) void syncOthers();
}

function trouble(me: Open, e: unknown) {
  const code = problemOf(e);
  if (code === "removed" || code === "no-shop") return lost(me.store, code);
  if (code === "signin") return void (me.trouble = "signin");
  if (code === "server" && !(e instanceof CloudError)) console.error("[haid]", e);
  me.trouble = "offline";
  me.failures++;
  me.timer = window.setTimeout(() => void run(me), Math.min(60, 5 * 2 ** (me.failures - 1)) * 1000);
}

/** Waits for another phone to change something, as long as the app is in front. */
async function listen(me: Open): Promise<void> {
  const link = readLink(me.store);
  if (me.over || me.busy || !link || link.rev < 1 || document.visibilityState === "hidden") return;
  me.waits?.abort();
  const stop = (me.waits = new AbortController());
  const since = Date.now();
  try {
    const { rev } = await ask<{ rev: number }>("GET", `shops/${link.shop}/wait?rev=${link.rev}`, undefined, link.token, { signal: stop.signal, wait: 40_000 });
    if (me.over || stop.signal.aborted) return;
    // A server that answers at once every time is not asked in a circle
    if (Date.now() - since < 500) await new Promise(r => window.setTimeout(r, 500));
    if (me.over || stop.signal.aborted) return;
    void (rev === readLink(me.store)?.rev ? listen(me) : run(me));
  } catch (e) {
    if (me.over || stop.signal.aborted) return;
    trouble(me, e);
    tell();
  }
}

/**
 * Keeps the open shop the same here and on the server, until the function that
 * comes back is called. `save` and `show` tie it to what is on the screen.
 */
export function keepInSync(shop: string, hooks: Pick<Hooks, "save" | "show">): () => void {
  const me: Open = { shop, store: recordsOf(shop), hooks, over: false, busy: false, again: false, trouble: "", failures: 0, checked: 0, timer: 0, waits: null };
  open = me;
  tell();
  void run(me);
  const onSwitch = () => {
    if (document.visibilityState === "visible") return void run(me);
    // The app may be closed next: whatever is new goes now
    hooks.save?.();
    if (readOutbox(me.store).length) void run(me);
    else me.waits?.abort();
  };
  const onLine = () => void run(me);
  document.addEventListener("visibilitychange", onSwitch);
  window.addEventListener("online", onLine);
  return () => {
    me.over = true;
    me.waits?.abort();
    window.clearTimeout(me.timer);
    document.removeEventListener("visibilitychange", onSwitch);
    window.removeEventListener("online", onLine);
    if (open === me) open = null;
  };
}

/** Something was saved: it goes up in a moment, together with what follows right after. */
export function pushSoon() {
  const me = open;
  if (!me || me.over) return;
  tell();
  if (me.trouble === "signin") return;
  window.clearTimeout(me.timer);
  me.timer = window.setTimeout(() => void run(me), 700);
}

/** Tries again at once. */
export const syncNow = () => {
  if (open) void run(open);
};

/** Shops the owner has started on another phone since: they come onto this one. */
async function takeNewShops(): Promise<void> {
  const link = linkOf(openShopId());
  if (!link?.owner) return;
  const w = await ask<Welcome>("GET", "me", undefined, link.token);
  const known = phoneShops().map(s => linkOf(s.id)?.shop);
  const fresh = w.shops.filter(s => !known.includes(s.id));
  if (fresh.length) await takeShops({ ...w, shops: fresh, token: link.token }, false);
}

/** Brings the shops that are not open up to date. */
export async function syncOthers(): Promise<void> {
  othersAt = Date.now();
  await takeNewShops().catch(() => {});
  for (const s of phoneShops()) {
    if (s.id === openShopId()) continue;
    const store = recordsOf(s.id);
    try {
      while (await exchange(store, askFor(store)));
    } catch (e) {
      const code = problemOf(e);
      if (code === "removed" || code === "no-shop") lost(store, code);
      if (code === "offline") return;
    }
  }
}
