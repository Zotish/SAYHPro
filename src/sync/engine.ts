/**
 * Keeps a shop on this phone the same as on the server. Works from what is saved
 * on the phone, so it goes on where it was after the app was closed, and does the
 * same for a shop that is not open.
 *
 *   A change on this phone goes into the records and, as the difference, into the
 *   outbox. `exchange` sends the outbox and brings in what other phones changed.
 *   A change leaves the outbox once the server says it has it.
 */

import { bringIn, inBatches, type Batch, type SyncReply, type SyncRequest, type Tally } from "./merge.ts";
import { applyOps, diffRecords, madeAt, type Op, type Records } from "./ops.ts";
import { keyOf, RECORD_NAMES, type RecordName } from "./records.ts";

/** One shop's place on the phone (see recordsOf in utils/shopStore). */
export interface Kept {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  /** Does something that saves to it while no other tab does. Missing where there is only one. */
  inTurn?(work: () => void): Promise<void>;
}

async function inTurn<T>(store: Kept, work: () => T): Promise<T> {
  let made!: T;
  const now = () => void (made = work());
  await (store.inTurn ? store.inTurn(now) : now());
  return made;
}

/** What ties a shop on this phone to the one on the server. */
export interface CloudLink {
  /** The shop's id on the server. */
  shop: string;
  token: string;
  /** The number the shop's account has: nine digits. */
  phone: string;
  /** A phone of the owner opens all shops of the account. Any other was let in to this one. */
  owner: boolean;
  /** Ends the numbers given out on this phone: INV-1086-B. */
  letter: string;
  /** The last change brought in, and its mark. 0: not sent up yet. -1: still to be fetched. */
  rev: number;
  tag: string;
  /** When all of this phone's changes were last on the server (epoch ms). */
  at: number;
  /** When both sides were last compared and found to be the same. */
  sure: number;
}

const LINK = "dukan_cloud";
const OUTBOX = "dukan_outbox";

const parse = <T>(text: string | null, otherwise: T): T => {
  try {
    return text === null ? otherwise : (JSON.parse(text) as T);
  } catch {
    return otherwise;
  }
};

export const readLink = (store: Kept): CloudLink | null => parse<CloudLink | null>(store.getItem(LINK), null);
export const saveLink = (store: Kept, link: CloudLink) => store.setItem(LINK, JSON.stringify(link));
export const dropLink = (store: Kept) => {
  store.removeItem(LINK);
  store.removeItem(OUTBOX);
};

export const readOutbox = (store: Kept): Batch[] => parse<Batch[]>(store.getItem(OUTBOX), []);
const saveOutbox = (store: Kept, outbox: Batch[]) => (outbox.length ? store.setItem(OUTBOX, JSON.stringify(outbox)) : store.removeItem(OUTBOX));

export function readRecords(store: Kept, names: Iterable<RecordName> = RECORD_NAMES): Records {
  const records: Records = {};
  for (const name of names) {
    const value = parse<unknown>(store.getItem(keyOf(name)), undefined);
    if (value !== undefined) records[name] = value;
  }
  return records;
}

export function saveRecords(store: Kept, records: Records) {
  for (const name of Object.keys(records) as RecordName[]) if (records[name] !== undefined) store.setItem(keyOf(name), JSON.stringify(records[name]));
}

/**
 * Saves the parts of a shop that changed. What goes to the server is written
 * first: it matters more than what is on this phone.
 */
export function saveChange(store: Kept, before: Records, after: Records) {
  if (readLink(store)) {
    const ops = diffRecords(before, after);
    if (ops.length) saveOutbox(store, [...readOutbox(store), ...inBatches(ops)]);
  }
  saveRecords(store, after);
}

/** Changes a shop that is not open. */
export function changeKept(store: Kept, names: RecordName[], change: (records: Records) => Records) {
  const before = readRecords(store, names);
  saveChange(store, before, change(before));
}

/** The server's answer to a question of this shop. */
export type Ask = <T>(method: "GET" | "POST", path: string, body?: unknown) => Promise<T>;

export interface Hooks {
  /** Saves what the open app has not saved yet. */
  save?: () => void;
  /** Puts the new records on the screen. Called right after they were saved. */
  show?: (records: Records) => void;
  /** Also compare what both sides add up to. */
  check?: (records: Records) => Tally;
}

/** The most that goes in one request. */
const MOST = 100;

/** One question to the server and what follows from its answer. True when there is more to send. */
export async function exchange(store: Kept, ask: Ask, hooks: Hooks = {}): Promise<boolean> {
  const { check } = hooks;
  const link = readLink(store);
  if (!link) return false;
  const outbox = readOutbox(store);

  if (link.rev === 0) {
    const made = await ask<{ rev: number; tag: string; letter: string }>("POST", "shops", {
      id: link.shop, records: readRecords(store), got: outbox.map(b => b.id),
    });
    return inTurn(store, () => {
      const now = readLink(store);
      if (now?.shop === link.shop && now.rev === 0) saveLink(store, { ...now, rev: made.rev, tag: made.tag, letter: made.letter, at: Date.now() });
      return true;
    });
  }

  const request: SyncRequest = { rev: link.rev, tag: link.tag, batches: outbox.slice(0, MOST) };
  if (check && !outbox.length) request.tally = check(readRecords(store));
  const reply = await ask<SyncReply>("POST", `shops/${link.shop}/sync`, request);
  return inTurn(store, () => workIn(store, link, request, reply, hooks));
}

/** Works the server's answer into the records. Nothing else runs in between. */
function workIn(store: Kept, link: CloudLink, request: SyncRequest, reply: SyncReply, { save, show }: Hooks): boolean {
  save?.();
  const now = readLink(store);
  // Another tab was quicker, or the shop was taken off this phone
  if (!now || now.shop !== link.shop || now.rev !== link.rev || now.tag !== link.tag) return !!now;
  const waiting = readOutbox(store);
  const next: CloudLink = { ...now, rev: reply.rev, tag: reply.tag };

  let left: Batch[];
  let before: Records = {};
  let after: Records = {};
  if (reply.records) {
    before = readRecords(store);
    const merged = bringIn(before, waiting, reply);
    after = merged.state;
    left = merged.outbox;
    // Made here since both sides were the same, and not on its way: the phone went out before it was in the outbox
    const forgotten = link.rev > 0 ? diffRecords(after, before).filter(op => op.v && madeAt(op.v) > link.sure) : [];
    if (reply.lost || (forgotten.length && reply.rev === link.rev)) {
      // Everything this phone has and the server does not goes up. Nothing is taken out
      const ops = diffRecords(reply.records, before).filter(op => !op.del);
      after = applyOps(reply.records, ops);
      left = inBatches(ops);
    } else if (forgotten.length) {
      after = applyOps(after, forgotten);
      left = [...left, ...inBatches(forgotten)];
    }
  } else {
    const names = new Set((reply.news || []).flatMap(n => ("ops" in n ? n.ops.map(op => op.c) : [])));
    if (names.size) {
      before = readRecords(store, names);
      const only = (ops: Op[]) => ops.filter(op => names.has(op.c));
      after = bringIn(before, waiting.map(b => ({ id: b.id, ops: only(b.ops) })), reply).state;
    }
    const got = new Set(reply.got);
    left = waiting.filter(b => !got.has(b.id));
  }

  if (!left.length) next.at = Date.now();
  if (request.tally || reply.records) next.sure = Date.now();
  saveOutbox(store, left);
  saveLink(store, next);
  const changed = Object.fromEntries((Object.keys(after) as RecordName[]).filter(name => after[name] !== before[name]).map(name => [name, after[name]])) as Records;
  if (Object.keys(changed).length) {
    saveRecords(store, changed);
    show?.(changed);
  }
  return left.length > 0;
}
