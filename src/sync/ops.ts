/**
 * Changes, as they travel from one phone to another.
 *
 * A phone never sends its whole shop. It sends what changed: a new record, a
 * field with a new value, an amount that went up or down, a record taken out.
 * Amounts are sent as the difference, so two phones that sell from the same
 * item at the same moment both count.
 *
 * Everything here is a pure function of the records, so it is tested directly.
 */

import { asFields, fromFields, isList, RECORD_NAMES, ruleOf, type Fields, type RecordName, type Row } from "./records.ts";
import { idTime } from "../utils/ids.ts";
import { stockStatus } from "../utils/stock.ts";

export interface Op {
  /** Which list or setting it belongs to. */
  c: RecordName;
  /** Which record of the list. */
  id?: string;
  /** A new record, whole. */
  v?: Row;
  /** Fields with a new value. */
  set?: Fields;
  /** Fields taken out. */
  unset?: string[];
  /** Amounts that went up or down. */
  add?: Record<string, number>;
  /** Changes to a list kept inside the record, such as the costs of a crop. New ones go on top, or with `end` below the others. */
  rows?: Record<string, { put?: Row[]; del?: string[]; end?: true }>;
  /** The record was taken out. */
  del?: true;
  /** An item's stock and buying price as this phone knew them, when it changed one of them (see settle.ts). */
  saw?: { stock: number; buyPrice: number; type?: unknown };
}

/** The records of one shop. Not every list has to be there. */
export type Records = { [name in RecordName]?: unknown };

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const num = (n: unknown) => (typeof n === "number" && isFinite(n) ? n : 0);
const same = (a: unknown, b: unknown) =>
  a === b || (typeof a === "object" && typeof b === "object" && a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b));

/** A list of things that each have an id of their own. */
const isRows = (v: unknown): v is Row[] =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.every(x => typeof x === "object" && x !== null && (typeof x.id === "string" || typeof x.id === "number")) &&
  new Set(v.map(x => String(x.id))).size === v.length;

// ==========================================
// WHAT CHANGED
// ==========================================

type Change = Omit<Op, "c" | "id">;

function changeOf(before: Fields, after: Fields, adds: readonly string[] = []): Change | null {
  const change: Change = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = before[key];
    const b = after[key];
    if (same(a, b)) continue;
    if (b === undefined) (change.unset ??= []).push(key);
    else if (adds.includes(key) && typeof b === "number" && (typeof a === "number" || a === undefined)) (change.add ??= {})[key] = r6(num(b) - num(a));
    else if (isRows(a) && isRows(b)) {
      const was = new Map(a.map(r => [String(r.id), r]));
      const now = new Set(b.map(r => String(r.id)));
      const put = b.filter(r => !same(was.get(String(r.id)), r));
      const del = [...was.keys()].filter(id => !now.has(id));
      const end = !was.has(String(b[b.length - 1].id)) && was.has(String(b[0].id));
      (change.rows ??= {})[key] = { ...(put.length ? { put } : {}), ...(del.length ? { del } : {}), ...(end ? { end } : {}) };
    } else (change.set ??= {})[key] = b;
  }
  return Object.keys(change).length ? change : null;
}

const touchesStock = (change: Change) =>
  change.add?.stock !== undefined || ["stock", "buyPrice", "type"].some(k => (change.set && k in change.set) || change.unset?.includes(k));
const asSeen = (p: Row): Op["saw"] => ({ stock: num(p.stock), buyPrice: num(p.buyPrice), ...(p.type === undefined ? {} : { type: p.type }) });

function listOps(name: RecordName, before: Row[], after: Row[]): Op[] {
  const { adds, newestFirst } = ruleOf(name);
  const was = new Map(before.map(r => [String(r.id), r]));
  const ops: Op[] = [];
  const kept = new Set<string>();
  // Oldest first, so every phone puts them down in the same order
  for (const row of newestFirst ? [...after].reverse() : after) {
    const id = String(row.id);
    const a = was.get(id);
    kept.add(id);
    if (!a) ops.push({ c: name, id, v: row });
    else if (a !== row) {
      const change = changeOf(a, row, adds);
      if (!change) continue;
      ops.push({
        c: name,
        id,
        ...change,
        ...(name === "products" && touchesStock(change) ? { saw: asSeen(a) } : {}),
      });
    }
  }
  for (const [id, a] of was) {
    if (!kept.has(id)) ops.push({ c: name, id, del: true, ...(name === "products" ? { saw: asSeen(a) } : {}) });
  }
  return ops;
}

/** What turns `before` into `after`. Lists that are the same array are not looked at. */
export function diffRecords(before: Records, after: Records): Op[] {
  return RECORD_NAMES.flatMap(name => {
    const a = before[name];
    const b = after[name];
    if (a === b || b === undefined) return [];
    if (isList(name)) return listOps(name, (a as Row[]) || [], b as Row[]);
    const change = changeOf(a === undefined ? {} : asFields(name, a), asFields(name, b), ruleOf(name).adds);
    return change ? [{ c: name, ...change }] : [];
  });
}

// ==========================================
// BRINGING CHANGES IN
// ==========================================

function changed<T extends Fields>(row: T, op: Op, own: boolean): T {
  const next: Fields = { ...row, ...op.set };
  op.unset?.forEach(key => delete next[key]);
  // Amounts this phone sent itself are already in its own figures
  if (op.add && !own) for (const [key, n] of Object.entries(op.add)) next[key] = r6(num(next[key]) + n);
  for (const [key, { put = [], del = [], end }] of Object.entries(op.rows || {})) {
    const rows = Array.isArray(next[key]) ? (next[key] as Row[]) : [];
    const fresh = new Map(put.map(r => [String(r.id), r]));
    const left = rows.filter(r => !del.includes(String(r.id))).map(r => fresh.get(String(r.id)) ?? r);
    const known = new Set(left.map(r => String(r.id)));
    const added = put.filter(r => !known.has(String(r.id)));
    next[key] = end ? [...left, ...added] : [...added, ...left];
  }
  return next as T;
}

/** When a record was made, as far as it says. */
export const madeAt = (r: Row): number => Date.parse(String(r.createdAt ?? r.at ?? "")) || idTime(r.id) || 0;

/** What follows from the amounts, worked out again once they changed. */
function tidy(name: RecordName, r: Row): Row {
  if (name === "products") {
    const status = stockStatus(num(r.stock), num(r.min), r.type as "goods" | "service" | undefined);
    return status === r.status ? r : { ...r, status };
  }
  if (name === "customers") {
    const status = num(r.due) > 0 ? "due" : r.status === "due" ? "regular" : r.status;
    return status === r.status ? r : { ...r, status };
  }
  if (name === "purchases") {
    const status = num(r.due) <= 0 ? "paid" : num(r.paid) > 0 ? "partial" : "credit";
    return status === r.status ? r : { ...r, status };
  }
  return r;
}

function changeList(name: RecordName, list: Row[], ops: Op[], own: boolean): Row[] {
  const rows = new Map(list.map(r => [String(r.id), r]));
  const added = new Set<string>();
  for (const op of ops) {
    const id = op.id!;
    const row = rows.get(id);
    if (op.del) {
      rows.delete(id);
      added.delete(id);
    } else if (op.v) {
      if (row && own) continue;
      rows.set(id, tidy(name, op.v));
      if (!row) added.add(id);
    } else if (row) rows.set(id, tidy(name, changed(row, op, own)));
  }
  const kept = list.filter(r => rows.has(String(r.id)) && !added.has(String(r.id))).map(r => rows.get(String(r.id))!);
  const fresh = [...added].map(id => rows.get(id)!);
  if (!fresh.length) return kept;
  if (!ruleOf(name).newestFirst) return [...kept, ...fresh];
  // Each new record goes above the first one that is not newer
  const times = kept.map(madeAt);
  for (const r of fresh) {
    const t = madeAt(r);
    let at = times.findIndex(x => x <= t);
    if (at < 0) at = kept.length;
    kept.splice(at, 0, r);
    times.splice(at, 0, t);
  }
  return kept;
}

/**
 * The records with these changes in them. Lists nothing happened to stay the same array.
 * `own`: this phone made the changes, so its amounts already count them.
 */
export function applyOps<T extends Records>(records: T, ops: Op[], own = false): T {
  if (!ops.length) return records;
  const byName = new Map<RecordName, Op[]>();
  for (const op of ops) {
    const list = byName.get(op.c);
    if (list) list.push(op);
    else byName.set(op.c, [op]);
  }
  const next: Records = { ...records };
  for (const [name, list] of byName) {
    if (isList(name)) next[name] = changeList(name, (records[name] as Row[]) || [], list, own);
    else {
      const now = records[name] === undefined ? {} : asFields(name, records[name]);
      next[name] = fromFields(name, list.reduce((fields, op) => changed(fields, op, own), now));
    }
  }
  return next as T;
}
