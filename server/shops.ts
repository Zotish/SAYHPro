/**
 * The records of each shop, as the server keeps them: a whole copy, and after it
 * a list of every change since. A change is on the disk before the phone hears
 * that it arrived, so a power cut loses nothing.
 */

import { rename } from "node:fs/promises";
import path from "node:path";
import { applyOps, type Op, type Records } from "../src/sync/ops.ts";
import { sameTally, tallyOf, type SyncReply, type SyncRequest } from "../src/sync/merge.ts";
import { RECORD_NAMES } from "../src/sync/records.ts";
import { booksOff, settle } from "../src/sync/settle.ts";
import { newKey } from "./accounts.ts";
import { append, makeFolder, queues, readText, writeWhole } from "./files.ts";

/** One step in a shop's history. */
interface Step {
  rev: number;
  /** Tells it from a step with the same number in another copy of the shop. */
  tag: string;
  /** The phone it came from; "" when the server put something right. */
  from: string;
  /** The batch it was. */
  id: number;
  ops: Op[];
}

interface Shop {
  id: string;
  rev: number;
  tag: string;
  records: Records;
  /** The last batches each phone sent. One that is sent twice counts once, also when the phone has signed in anew. */
  got: Record<string, number[]>;
  /** The latest steps, kept for phones that have to catch up. */
  steps: Step[];
  /** Steps in the file since the whole copy was last written. */
  since: number;
  off: number;
  used: number;
  waiting: Set<() => void>;
}

/** A phone sends at most this many batches at once, so remembering twice as many is enough. */
export const MOST_BATCHES = 200;
const REMEMBER = MOST_BATCHES * 2;
const NEW_COPY_AFTER = 400;
const KEEP_STEPS = 1500;
const PUT_AWAY_AFTER = 15 * 60_000;

export class NoShop extends Error {}

export function openShops(folder: string) {
  const open = new Map<string, Shop>();
  const inTurn = queues();
  const folderOf = (id: string) => path.join(folder, id);

  const remember = (shop: Shop, phone: string, id: number) => {
    const list = (shop.got[phone] ??= []);
    list.push(id);
    if (list.length > REMEMBER) list.splice(0, list.length - REMEMBER);
  };

  async function load(id: string): Promise<Shop> {
    const ready = open.get(id);
    if (ready) {
      ready.used = Date.now();
      return ready;
    }
    const text = await readText(path.join(folderOf(id), "copy.json"));
    if (text === null) throw new NoShop(id);
    const copy = JSON.parse(text) as { rev: number; tag: string; records: Records; got: Record<string, number[]> };
    const shop: Shop = { id, ...copy, steps: [], since: 0, off: 0, used: Date.now(), waiting: new Set() };
    const log = (await readText(path.join(folderOf(id), "steps.jsonl"))) || "";
    const lines = log.split("\n");
    // A line cut short by a power cut was never confirmed to the phone, which sends it again
    const cut = lines.pop();
    for (const line of lines) {
      if (!line) continue;
      const step = JSON.parse(line) as Step;
      shop.steps.push(step);
      if (step.rev <= shop.rev) continue;
      shop.records = applyOps(shop.records, step.ops);
      shop.rev = step.rev;
      shop.tag = step.tag;
      shop.since++;
      if (step.from) remember(shop, step.from, step.id);
    }
    if (cut) await writeWhole(path.join(folderOf(id), "steps.jsonl"), lines.map(l => `${l}\n`).join(""));
    shop.off = booksOff(shop.records);
    open.set(id, shop);
    return shop;
  }

  const writeCopy = (shop: Shop) =>
    writeWhole(path.join(folderOf(shop.id), "copy.json"), JSON.stringify({ rev: shop.rev, tag: shop.tag, got: shop.got, records: shop.records }));

  /** A new whole copy; older steps are let go once it is on the disk. */
  async function newCopy(shop: Shop) {
    await writeCopy(shop);
    shop.since = 0;
    shop.steps = shop.steps.slice(-KEEP_STEPS);
    await writeWhole(path.join(folderOf(shop.id), "steps.jsonl"), shop.steps.map(s => `${JSON.stringify(s)}\n`).join(""));
  }

  /** Changes from one phone, and whatever they make necessary, on the disk and in the records. */
  async function take(shop: Shop, phone: string, batches: SyncRequest["batches"]) {
    const known = new Set(Object.values(shop.got).flat());
    const fresh = batches.filter(b => !known.has(b.id));
    if (!fresh.length) return;
    const before = shop.records;
    let records = before;
    let rev = shop.rev;
    const steps: Step[] = [];
    for (const b of fresh) {
      records = applyOps(records, b.ops);
      steps.push({ rev: ++rev, tag: newKey(4), from: phone, id: b.id, ops: b.ops });
    }
    const fixes = settle(before, records, fresh.flatMap(b => b.ops), shop.off);
    if (fixes.length) {
      records = applyOps(records, fixes);
      steps.push({ rev: ++rev, tag: newKey(4), from: "", id: 0, ops: fixes });
    }
    await append(path.join(folderOf(shop.id), "steps.jsonl"), steps.map(s => `${JSON.stringify(s)}\n`).join(""));
    shop.records = records;
    shop.rev = rev;
    shop.tag = steps[steps.length - 1].tag;
    shop.steps.push(...steps);
    shop.since += steps.length;
    shop.off = booksOff(records);
    for (const b of fresh) remember(shop, phone, b.id);
    for (const tell of shop.waiting) tell();
    if (shop.since >= NEW_COPY_AFTER) await newCopy(shop);
  }

  return {
    /**
     * A shop that comes up from a phone for the first time. Asked again, because the
     * answer got lost, it stays as it is. `got`: the phone's changes already in the records.
     */
    create: (id: string, phone: string, records: Records, got: number[]): Promise<{ rev: number; tag: string }> =>
      inTurn(id, async () => {
        if (open.has(id) || (await readText(path.join(folderOf(id), "copy.json"))) !== null) return { rev: 1, tag: "" };
        await makeFolder(folderOf(id));
        const kept = Object.fromEntries(RECORD_NAMES.filter(name => records[name] !== undefined).map(name => [name, records[name]])) as Records;
        const shop: Shop = {
          id, rev: 1, tag: newKey(4), records: kept, got: { [phone]: got.slice(-REMEMBER) }, steps: [], since: 0, off: booksOff(kept),
          used: Date.now(), waiting: new Set(),
        };
        await writeCopy(shop);
        open.set(id, shop);
        return { rev: 1, tag: shop.tag };
      }),

    sync: (id: string, phone: string, ask: SyncRequest): Promise<SyncReply> =>
      inTurn(id, async () => {
        const shop = await load(id);
        // The phone knows of changes this copy does not have
        const mark = ask.rev === shop.rev ? shop.tag : shop.steps.find(s => s.rev === ask.rev)?.tag;
        if (ask.rev > shop.rev || (ask.tag && mark && mark !== ask.tag)) return { rev: shop.rev, tag: shop.tag, got: [], records: shop.records, lost: true };
        await take(shop, phone, ask.batches);
        const got = new Set(Object.values(shop.got).flat());
        const sent = new Set(ask.batches.map(b => b.id));
        const reply: SyncReply = { rev: shop.rev, tag: shop.tag, got: ask.batches.map(b => b.id).filter(b => got.has(b)) };
        const oldest = shop.steps.length ? shop.steps[0].rev : shop.rev + 1;
        if (ask.rev < oldest - 1) reply.records = shop.records;
        else if (ask.rev < shop.rev) reply.news = shop.steps.filter(s => s.rev > ask.rev).map(s => (sent.has(s.id) ? { own: s.id } : { ops: s.ops }));
        else if (ask.tally && !sameTally(ask.tally, tallyOf(shop.records))) reply.records = shop.records;
        return reply;
      }),

    /** Answers when the shop has moved past `rev`, or after a while anyway. */
    async wait(id: string, rev: number, most: number, gone: AbortSignal): Promise<number> {
      const shop = await load(id);
      if (shop.rev !== rev || gone.aborted) return shop.rev;
      await new Promise<void>(resolve => {
        const done = () => {
          clearTimeout(timer);
          shop.waiting.delete(done);
          gone.removeEventListener("abort", done);
          resolve();
        };
        const timer = setTimeout(done, most);
        shop.waiting.add(done);
        gone.addEventListener("abort", done);
      });
      shop.used = Date.now();
      return shop.rev;
    },

    /** Runs with the shop as it is now. */
    look: async <T>(id: string, see: (records: Records) => T): Promise<T> => see((await load(id)).records),

    /** Out of use, but still on the disk. */
    remove: (id: string): Promise<void> =>
      inTurn(id, async () => {
        const shop = open.get(id);
        open.delete(id);
        await makeFolder(path.join(folder, "removed"));
        await rename(folderOf(id), path.join(folder, "removed", `${id}-${Date.now()}`)).catch(() => {});
        for (const tell of shop?.waiting || []) tell();
      }),

    /** Shops nobody has used for a while leave the memory. */
    tidy() {
      const now = Date.now();
      for (const [id, shop] of open) {
        if (now - shop.used < PUT_AWAY_AFTER || shop.waiting.size) continue;
        void inTurn(id, async () => {
          if (Date.now() - shop.used < PUT_AWAY_AFTER) return;
          if (shop.since) await newCopy(shop);
          open.delete(id);
        }).catch(() => {});
      }
    },
  };
}
