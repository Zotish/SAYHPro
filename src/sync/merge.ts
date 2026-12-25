/** How a phone brings in what the server answers, and what both sides say to each other. */

import { applyOps, diffRecords, type Op, type Records } from "./ops.ts";
import { LIST_NAMES, ruleOf, type RecordName, type Row } from "./records.ts";

/** One change on one phone, on its way. The server takes each only once, and knows it by its id. */
export interface Batch {
  id: number;
  ops: Op[];
}

export interface SyncRequest {
  /** The last change this phone has brought in. -1 asks for the whole shop. */
  rev: number;
  /** The mark that change had. Another one in its place means the server went back to an older copy. */
  tag: string;
  batches: Batch[];
  /** What the phone's records add up to, sent now and then when nothing is waiting. */
  tally?: Tally;
}

export interface SyncReply {
  rev: number;
  tag: string;
  /** Which of the phone's batches the server now has. */
  got: number[];
  /** What happened since `rev`, in order. Batches the phone just sent come back as their id only. */
  news?: Array<{ own: number } | { ops: Op[] }>;
  /** The whole shop, when it was asked for or the phone is too far behind. */
  records?: Records;
  /** The server is missing changes it had confirmed: what the phone has goes up again. */
  lost?: true;
}

/**
 * The records after the server's answer. `outbox`: what this phone changed and
 * the server had not confirmed, oldest first; `state` already has it in it.
 */
export function bringIn(state: Records, outbox: Batch[], reply: SyncReply): { state: Records; outbox: Batch[] } {
  const got = new Set(reply.got);
  const left = outbox.filter(b => !got.has(b.id));
  if (reply.records) return { state: left.reduce((s, b) => applyOps(s, b.ops), reply.records), outbox: left };
  const news = reply.news || [];
  if (!news.some(n => "ops" in n)) return { state, outbox: left };
  // Everything in the server's order, so the last word on a field is the same on every phone
  const mine = new Map(outbox.map(b => [b.id, b.ops]));
  let next = state;
  for (const n of news) next = "ops" in n ? applyOps(next, n.ops) : applyOps(next, mine.get(n.own) || [], true);
  for (const b of left) next = applyOps(next, b.ops, true);
  return { state: next, outbox: left };
}

/** One list that changed on this phone (`was` → `now`) while the server's news made `fresh` out of `was`. */
export const mergeOne = (name: RecordName, was: unknown, now: unknown, fresh: unknown): unknown =>
  now === was ? fresh : applyOps({ [name]: fresh }, diffRecords({ [name]: was }, { [name]: now }))[name];

/** For each list: how many records, and what their amounts add up to. */
export type Tally = Record<string, number[]>;

const SUMS: Partial<Record<RecordName, string[]>> = { sales: ["grandTotal", "due"], expenses: ["amount"], ledger: ["amount"] };

export function tallyOf(records: Records): Tally {
  const tally: Tally = {};
  for (const name of LIST_NAMES) {
    const rows = (records[name] as Row[] | undefined) || [];
    const fields = SUMS[name] || ruleOf(name).adds || [];
    tally[name] = [rows.length, ...fields.map(f => rows.reduce((sum, r) => sum + (typeof r[f] === "number" ? (r[f] as number) : 0), 0))];
  }
  return tally;
}

export const sameTally = (a: Tally, b: Tally): boolean =>
  LIST_NAMES.every(name => {
    const x = a[name] || [0];
    const y = b[name] || [0];
    return x[0] === y[0] && (x[0] === 0 || (x.length === y.length && x.every((n, i) => Math.abs(n - y[i]) < 0.02)));
  });

const newBatchId = () => Math.floor(Math.random() * Number.MAX_SAFE_INTEGER);

/** Cuts a long list of changes into batches that travel well. */
export function inBatches(ops: Op[], most = 200_000): Batch[] {
  const batches: Batch[] = [];
  let now: Op[] = [];
  let size = 0;
  for (const op of ops) {
    const length = JSON.stringify(op).length;
    if (now.length && size + length > most) {
      batches.push({ id: newBatchId(), ops: now });
      now = [];
      size = 0;
    }
    now.push(op);
    size += length;
  }
  if (now.length) batches.push({ id: newBatchId(), ops: now });
  return batches;
}
