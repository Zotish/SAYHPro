/**
 * Owners, their phones and their shops. A phone proves itself with a long secret
 * it was given once; the server keeps only the hash of it. Passwords are hashed
 * with scrypt and a salt of their own.
 */

import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { makeFolder, queues, readText, writeWhole } from "./files.ts";

interface Hashed {
  salt: string;
  hash: string;
}

export interface Phone {
  id: string;
  name: string;
  secret: string;
  /** Missing on the owner's own phones, which open every shop. A linked phone opens these. */
  shops?: string[];
  /** Ends the numbers this phone gives out in each shop: INV-1086-B. The first phone has none. */
  letters: Record<string, string>;
  added: string;
  seen: string;
}

export interface Account {
  id: string;
  /** Nine digits, without +233 or the 0. */
  phone: string;
  password: Hashed;
  recovery?: Hashed;
  shops: Array<{ id: string; letters: number }>;
  phones: Phone[];
  /** Phones that were sent away. Any other unknown phone only has to sign in again: this copy may be an older one. */
  removed?: string[];
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const newKey = (bytes: number) => randomBytes(bytes).toString("hex");

// ---------- Passwords: slow on purpose, a few at a time ----------

let busy = 0;
const line: Array<() => void> = [];
async function slowHash(password: string, salt: string): Promise<string> {
  if (busy >= 3) await new Promise<void>(go => line.push(go));
  busy++;
  try {
    return await new Promise((resolve, reject) =>
      scrypt(password.normalize("NFKC"), salt, 32, { N: 16384, r: 8, p: 1 }, (e, key) => (e ? reject(e) : resolve(key.toString("hex"))))
    );
  } finally {
    busy--;
    line.shift()?.();
  }
}
export async function hashed(password: string): Promise<Hashed> {
  const salt = newKey(16);
  return { salt, hash: await slowHash(password, salt) };
}
const NOBODY: Hashed = { salt: "00", hash: "0".repeat(64) };
/** Takes as long when there is nothing to compare with, so it does not tell which numbers have an account. */
export async function fits(password: string, kept: Hashed | undefined): Promise<boolean> {
  const { salt, hash } = kept || NOBODY;
  return same(await slowHash(password, salt), hash) && !!kept;
}

// ---------- Codes that are read out or typed ----------

/** Without 0, O, 1, I and L, which look alike. */
const LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const newCode = (length: number) => Array.from({ length }, () => LETTERS[randomInt(LETTERS.length)]).join("");
export const readCode = (text: unknown) => String(text ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** 1 → "", 2 → "B", … 26 → "Z", 27 → "AA" */
export function letterOf(n: number): string {
  if (n <= 1) return "";
  let text = "";
  for (let k = n; k > 0; k = Math.floor((k - 1) / 26)) text = String.fromCharCode(65 + ((k - 1) % 26)) + text;
  return text;
}

// ---------- Too many tries ----------

/** Counts wrong tries by name and says how long to wait (seconds) once there were too many. */
export function limits(most: number, span: number) {
  const tries = new Map<string, { n: number; until: number }>();
  return {
    wait(name: string): number {
      const t = tries.get(name);
      if (!t || t.until <= Date.now()) return 0;
      return t.n >= most ? Math.ceil((t.until - Date.now()) / 1000) : 0;
    },
    miss(name: string) {
      const t = tries.get(name);
      if (t && t.until > Date.now()) t.n++;
      else tries.set(name, { n: 1, until: Date.now() + span });
      if (tries.size > 20_000) for (const [k, v] of tries) if (v.until <= Date.now()) tries.delete(k);
    },
    clear: (name: string) => void tries.delete(name),
  };
}

// ---------- The accounts themselves ----------

export async function openAccounts(folder: string) {
  await makeFolder(folder);
  const accounts = new Map<string, Account>();
  const byPhone = new Map<string, Account>();
  const inTurn = queues();
  for (const file of await readdir(folder)) {
    if (!file.endsWith(".json")) continue;
    const account = JSON.parse((await readText(path.join(folder, file))) || "null") as Account | null;
    if (!account) continue;
    accounts.set(account.id, account);
    byPhone.set(account.phone, account);
  }
  const save = (account: Account) => inTurn(account.id, () => writeWhole(path.join(folder, `${account.id}.json`), JSON.stringify(account)));

  return {
    save,
    byPhone: (phone: string) => byPhone.get(phone),
    byId: (id: string) => accounts.get(id),
    /** Whose shop this is. */
    ofShop: (shop: string) => [...accounts.values()].find(a => a.shops.some(s => s.id === shop)),
    async create(phone: string, password: Hashed): Promise<Account | null> {
      if (byPhone.has(phone)) return null;
      const account: Account = { id: newKey(8), phone, password, shops: [], phones: [] };
      byPhone.set(phone, account);
      accounts.set(account.id, account);
      await save(account);
      return account;
    },
    /** Lets a phone in and gives it its secret, which is told only this once. */
    async addPhone(account: Account, name: string, shops?: string[]): Promise<{ phone: Phone; token: string }> {
      const secret = newKey(32);
      const now = new Date().toISOString();
      // Two of a kind are told apart
      const base = name || "Phone";
      name = base;
      for (let n = 2; account.phones.some(p => p.name === name); n++) name = `${base} ${n}`;
      const phone: Phone = { id: newKey(6), name, secret: sha256(secret), ...(shops ? { shops } : {}), letters: {}, added: now, seen: now };
      account.phones.push(phone);
      await save(account);
      return { phone, token: `${account.id}.${phone.id}.${secret}` };
    },
    async dropPhones(account: Account, which: (phone: Phone) => boolean) {
      const gone = account.phones.filter(which);
      account.phones = account.phones.filter(p => !gone.includes(p));
      account.removed = [...gone.map(p => p.id), ...(account.removed || [])].slice(0, 200);
      await save(account);
    },
    /** A new shop. The phone it comes from gives out plain numbers there. */
    async addShop(account: Account, phone: Phone, id: string) {
      account.shops.push({ id, letters: 1 });
      phone.letters[id] = "";
      await save(account);
    },
    /** The shops this phone may open. The first time, each gets its letter there. */
    async shopsOf(account: Account, phone: Phone): Promise<Array<{ id: string; letter: string }>> {
      let fresh = false;
      const list = account.shops
        .filter(s => !phone.shops || phone.shops.includes(s.id))
        .map(s => {
          if (phone.letters[s.id] === undefined) {
            phone.letters[s.id] = letterOf(++s.letters);
            fresh = true;
          }
          return { id: s.id, letter: phone.letters[s.id] };
        });
      if (fresh) await save(account);
      return list;
    },
    /** Who is asking. `null`: never heard of it. `"removed"`: it was let in once and sent away since. */
    who(token: string): { account: Account; phone: Phone } | "removed" | null {
      const [accountId, phoneId, secret] = token.split(".");
      const account = accounts.get(accountId || "");
      if (!account || !phoneId || !secret) return null;
      const phone = account.phones.find(p => p.id === phoneId);
      if (!phone) return account.removed?.includes(phoneId) ? "removed" : null;
      return same(phone.secret, sha256(secret)) ? { account, phone } : null;
    },
  };
}

export type Accounts = Awaited<ReturnType<typeof openAccounts>>;
