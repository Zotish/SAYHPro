/**
 * Where the records of each shop are kept on this phone.
 *
 * The first shop uses the plain names this app always had ("dukan_sales"); any
 * other puts its own id in front. localStorage has room for about 5 MB, for all
 * shops together. When it is full the longest list moves to IndexedDB and a short
 * mark stays in its place, so a shop with years of sales can still be saved.
 */

/** A shop this phone can open. */
export interface PhoneShop {
  /** Goes in front of the names its records are saved under. The first shop has none. */
  id: string;
  name: string;
  /** The number it was opened with. Missing on the first shop: every number on this phone may open it. */
  owner?: string;
}

const SHOPS_KEY = "haid-shops";
const OPEN_KEY = "haid-shop";
/** Stands in localStorage for a value that moved to IndexedDB. */
const MOVED = "@db";
/** Changed whenever a moved value is saved, so other tabs hear of it. */
const MOVED_NEWS = "haid-db-news";

/** Is this one of a shop's own records, not something of the phone's? */
const isRecord = (key: string) => key.startsWith("dukan_") || key.startsWith("vgo_");
/** The same, for any shop's. */
const isSaved = (key: string) => isRecord(key.replace(/^s:[^:]+:/, ""));

const local = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

// ---------- IndexedDB, for what no longer fits ----------

let opening: Promise<IDBDatabase> | null = null;

const database = () =>
  (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const ask = indexedDB.open("haid", 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore("records");
    ask.onsuccess = () => resolve(ask.result);
    ask.onerror = () => reject(ask.error);
  }).catch(e => {
    opening = null;
    throw e;
  }));

async function inDatabase<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction("records", mode);
    const request = work(tx.objectStore("records"));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(tx.error || request.error);
  });
}

// ---------- Reading and writing ----------

/** What IndexedDB holds, ready to read at once. */
const moved = new Map<string, string>();
/** Saved on screen only: there was no room for it yet. */
const waiting = new Map<string, string>();
let making = false;
let full: (() => void) | null = null;

/** Called when the phone has no room left at all, so the owner can be told. */
export const onStorageFull = (tell: () => void) => {
  full = tell;
};

/** What is on its way to IndexedDB. */
const underway = new Set<Promise<void>>();

function saveMoved(key: string, value: string): Promise<void> {
  const saving = putMoved(key, value).finally(() => underway.delete(saving));
  underway.add(saving);
  return saving;
}

async function putMoved(key: string, value: string) {
  moved.set(key, value);
  await inDatabase("readwrite", store => store.put(value, key));
  if (moved.get(key) !== value) return;
  const store = local();
  if (store?.getItem(key) !== MOVED) store?.setItem(key, MOVED);
  store?.setItem(MOVED_NEWS, `${key} ${Date.now()}`);
}

/** Moves the longest list out of localStorage until everything that waits fits. */
async function makeRoom() {
  if (making) return;
  making = true;
  try {
    const store = local();
    while (store && waiting.size) {
      const sizes = Object.keys(store)
        .filter(k => isSaved(k) && !moved.has(k))
        .map(k => [k, (waiting.get(k) ?? store.getItem(k) ?? "").length] as const)
        .concat([...waiting].filter(([k]) => store.getItem(k) === null).map(([k, v]) => [k, v.length] as const));
      const longest = sizes.sort((a, b) => b[1] - a[1])[0];
      if (!longest) break;
      const key = longest[0];
      const value = waiting.get(key) ?? store.getItem(key) ?? "";
      await saveMoved(key, value);
      const newer = waiting.get(key);
      waiting.delete(key);
      if (newer !== undefined && newer !== value) await saveMoved(key, newer);
      for (const [k, v] of [...waiting]) {
        try {
          store.setItem(k, v);
          if (waiting.get(k) === v) waiting.delete(k);
        } catch {
          break;
        }
      }
    }
  } catch {
    full?.();
  } finally {
    making = false;
  }
}

function get(key: string): string | null {
  const now = waiting.get(key) ?? moved.get(key);
  if (now !== undefined) return now;
  const value = local()?.getItem(key) ?? null;
  return value === MOVED ? null : value;
}

function set(key: string, value: string) {
  if (moved.has(key)) {
    saveMoved(key, value).catch(() => full?.());
    return;
  }
  try {
    local()?.setItem(key, value);
    waiting.delete(key);
  } catch {
    waiting.set(key, value);
    void makeRoom();
  }
}

function remove(key: string) {
  waiting.delete(key);
  if (moved.delete(key)) void inDatabase("readwrite", store => store.delete(key)).catch(() => {});
  try {
    local()?.removeItem(key);
  } catch {
    /* nothing was saved */
  }
}

/** Gets the phone's records ready to read. Wait for this before the app is drawn. */
export async function openStore(): Promise<void> {
  const store = local();
  if (!store) return;
  await fetchMoved(store);
  const leave = get(LEAVE_KEY);
  if (!leave) return;
  (JSON.parse(leave) as string[]).forEach(dropPhoneShop);
  store.removeItem(LEAVE_KEY);
}

/** Fetches what has moved to IndexedDB. */
async function fetchMoved(store: Storage): Promise<void> {
  const keys = Object.keys(store).filter(k => store.getItem(k) === MOVED);
  if (!keys.length) return;
  await Promise.all(
    keys.map(async key => {
      const value = await inDatabase<string | undefined>("readonly", s => s.get(key));
      if (value !== undefined) moved.set(key, value);
    })
  ).catch(() => {});
}

// ---------- One tab at a time ----------

/** Another tab sees a moment later what this one has saved (ms). It takes longer for what is in IndexedDB. */
const SEEN_AFTER = 100;
const MOVED_SEEN_AFTER = 300;
/** A tab that fell asleep during its turn is not waited for any longer than this (ms). */
const PATIENCE = 1000;
/** The shops whose turn this tab has now, and until when. */
const turns = new Map<string, number>();

const pause = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/**
 * Saves to a shop while no other tab does. Two tabs that save at the same moment
 * would both add to the same old list, and the later one would wipe out what the
 * other had added.
 */
async function inTurn(shop: string, work: () => void): Promise<void> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!locks) return work();
  const mine = () => {
    turns.set(shop, performance.now() + (moved.size ? MOVED_SEEN_AFTER : SEEN_AFTER));
    work();
  };
  if (turns.has(shop)) return mine();
  await new Promise<void>((done, failed) => {
    let over = false;
    const once = (go: () => void) => {
      if (over) return;
      over = true;
      clearTimeout(patience);
      try {
        go();
        done();
      } catch (e) {
        failed(e);
      }
    };
    const patience = setTimeout(() => once(work), PATIENCE);
    locks
      .request(`haid-save:${shop}`, async () => {
        if (over) return;
        once(mine);
        await Promise.allSettled([...underway]);
        for (let left; (left = (turns.get(shop) ?? 0) - performance.now()) > 0; ) await pause(left);
        turns.delete(shop);
      })
      .catch(() => once(work));
  });
}

// ---------- The shops on this phone ----------

const readList = (): PhoneShop[] => {
  try {
    return JSON.parse(get(SHOPS_KEY) || "[]");
  } catch {
    return [];
  }
};

/** The first shop is always there, also before anything was saved about it. */
export function phoneShops(): PhoneShop[] {
  const list = readList();
  return list.some(s => s.id === "") ? list : [{ id: "", name: "" }, ...list];
}

let open = get(OPEN_KEY) || "";
/** How often a shop was opened, so opening the same one again starts it anew too. */
let opened = 0;
const watchers = new Set<() => void>();

export const openShopId = () => open;
export const openShopKey = () => `${opened}:${open}`;
export const watchOpenShop = (tell: () => void) => {
  watchers.add(tell);
  return () => void watchers.delete(tell);
};

/** Shows this shop's records from now on, as they are saved. */
export function openShop(id: string) {
  open = id;
  opened++;
  set(OPEN_KEY, id);
  watchers.forEach(tell => tell());
}

export const savePhoneShop = (shop: PhoneShop) => {
  const list = phoneShops();
  const at = list.findIndex(s => s.id === shop.id);
  if (at < 0) list.push(shop);
  else list[at] = { ...list[at], ...shop };
  set(SHOPS_KEY, JSON.stringify(list));
};

const keyIn = (shop: string, key: string) => (shop ? `s:${shop}:${key}` : key);

/** Wipes a shop's records from this phone. */
export function clearShop(id: string) {
  const store = local();
  const names = store ? Object.keys(store) : [];
  for (const key of [...names, ...moved.keys(), ...waiting.keys()]) {
    if (id ? key.startsWith(`s:${id}:`) : isRecord(key)) remove(key);
  }
}

/** Takes a shop off this phone, records and all. */
function dropPhoneShop(id: string) {
  clearShop(id);
  set(SHOPS_KEY, JSON.stringify(phoneShops().filter(s => s.id !== id)));
  if (open === id) {
    open = "";
    set(OPEN_KEY, "");
  }
}

/** Shops to take off this phone the next time the app starts: an open one would save itself again. */
const LEAVE_KEY = "haid-leave";
export const dropAtStart = (ids: string[]) => set(LEAVE_KEY, JSON.stringify(ids));

/** One shop's records by name, whichever shop that is. Used like localStorage. */
export const recordsOf = (shop: string) => ({
  getItem: (key: string) => get(keyIn(shop, key)),
  setItem: (key: string, value: string) => set(keyIn(shop, key), value),
  removeItem: (key: string) => remove(keyIn(shop, key)),
  /** For whatever saves to it: only one tab does at a time. */
  inTurn: (work: () => void) => inTurn(shop, work),
});

/** The records of the shop now open. */
export const shopStore = {
  getItem: (key: string) => get(keyIn(open, key)),
  setItem: (key: string, value: string) => set(keyIn(open, key), value),
  removeItem: (key: string) => remove(keyIn(open, key)),
};

/** Tells which record of the shop now open another tab has just saved. */
export function watchOtherTabs(saved: (key: string) => void): () => void {
  const mine = keyIn(open, "");
  const tell = (key: string) => {
    const name = key.slice(mine.length);
    if (key.startsWith(mine) && isRecord(name)) saved(name);
  };
  const onStorage = async (e: StorageEvent) => {
    if (e.storageArea !== local() || !e.key) return;
    if (e.key === MOVED_NEWS) {
      const key = (e.newValue || "").split(" ")[0];
      const value = await inDatabase<string | undefined>("readonly", s => s.get(key)).catch(() => undefined);
      if (value === undefined) return;
      moved.set(key, value);
      tell(key);
    } else if (e.newValue !== null && e.newValue !== MOVED) tell(e.key);
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}
