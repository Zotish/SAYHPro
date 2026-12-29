/**
 * The talk with one person: what was written, and between it what they bought,
 * brought back and paid, each where it happened.
 */

import type { Purchase, Sale } from "../context/AppContext";
import { customerOf } from "./debts.ts";
import { recordTime } from "./erpCalculations.ts";
import type { LedgerEntry } from "./financialStatements.ts";
import { orderTotal, type PurchaseOrder } from "./purchaseOrders.ts";

/** What takes a message to the other phone. */
export type Way = "whatsapp" | "sms";

/** What hangs on a message: something of the person's own account, or an order. */
export interface ChatFile {
  of: "account" | "order";
  title: string;
  amount?: number;
}

export interface ChatMessage {
  id: string;
  /** The chat it is in, see chatOf. */
  chat: string;
  from: "me" | "them";
  text: string;
  /** ISO */
  at: string;
  /** Missing for what stays inside the app. */
  way?: Way;
  file?: ChatFile;
}

// ---------- Whose chat ----------

export const SUPPORT = "support";
export const chatOf = (kind: "customer" | "supplier", id: number) => `${kind}-${id}`;

/** A page is opened for one record by its number. For a chat: a customer's own, a supplier's below zero, 0 for support. */
export const SUPPORT_CHAT = 0;
export const supplierChat = (id: number) => -id;
export const chatAsked = (focus: number) => (focus === SUPPORT_CHAT ? SUPPORT : focus > 0 ? chatOf("customer", focus) : chatOf("supplier", -focus));

// ---------- What happened between the messages ----------

export interface Deal {
  id: string;
  what: "bought" | "returned" | "paid" | "ordered";
  at: number;
  amount: number;
  /** The part of it taken on credit. */
  credit?: number;
  /** The account that was paid into, or from. */
  accountId?: string;
  /** The sale it is, for its receipt. */
  saleId?: string;
}

const cents = (n: number) => Math.round(n * 100) / 100;
const dated = (deals: Deal[]) => deals.filter(d => d.at > 0 && d.amount > 0).sort((a, b) => a.at - b.at);
const paid = (e: LedgerEntry): Deal => ({ id: e.id, what: "paid", at: Date.parse(e.at), amount: e.amount, accountId: e.accountId });

/** What a customer took, brought back and paid, oldest first. */
export function customerDeals(customer: { id: number; name: string; phone: string; due: number }, sales: Sale[], ledger: LedgerEntry[]): Deal[] {
  const deals: Deal[] = [];
  for (const s of sales) {
    if (!customerOf([customer], s)) continue;
    deals.push({ id: s.id, what: s.returnOf ? "returned" : "bought", at: recordTime(s), amount: Math.abs(s.grandTotal), saleId: s.id, ...(!s.returnOf && s.due > 0 ? { credit: s.due } : {}) });
  }
  for (const e of ledger) {
    if (e.ref !== String(customer.id)) continue;
    if (e.kind === "due_collected") deals.push(paid(e));
    // A due written down by hand
    else if (e.kind === "credit_given") deals.push({ id: e.id, what: "bought", at: Date.parse(e.at), amount: e.amount, credit: e.amount });
  }
  return dated(deals);
}

/** What was ordered and bought from a supplier, and what they were paid, oldest first. */
export function supplierDeals(supplier: { id: number; name: string }, purchases: Purchase[], orders: PurchaseOrder[], ledger: LedgerEntry[]): Deal[] {
  const deals: Deal[] = [];
  for (const p of purchases) {
    if (p.supplier !== supplier.name) continue;
    const credit = cents(p.total - (p.paidUpfront ?? p.paid));
    deals.push({ id: p.id, what: "bought", at: recordTime(p), amount: p.total, ...(credit > 0 ? { credit } : {}) });
  }
  for (const o of orders) if (o.supplier === supplier.name) deals.push({ id: o.id, what: "ordered", at: Date.parse(o.at), amount: orderTotal(o.items) });
  for (const e of ledger) if (e.kind === "supplier_paid" && e.ref === String(supplier.id)) deals.push(paid(e));
  return dated(deals);
}

/** Only the day of it is known, not the time. */
export const onlyDay = (at: number) => new Date(at).setHours(0, 0, 0, 0) === at;

// ---------- Both together ----------

export type TalkLine = { id: string; at: number; message: ChatMessage; deal?: undefined } | { id: string; at: number; deal: Deal; message?: undefined };

/** Where the talk starts: at the first message, or at the last deal when that is older. What was before is on the person's card. */
export const talkStart = (messages: ChatMessage[], deals: Deal[], now: number) => Math.min(now, Date.parse(messages[0]?.at) || now, deals.at(-1)?.at ?? now);

/** Messages and deals (both oldest first) since then, in the order they happened. */
export function talkOf(messages: ChatMessage[], deals: Deal[], start: number): TalkLine[] {
  return [
    ...messages.map((message): TalkLine => ({ id: message.id, at: Date.parse(message.at) || 0, message })),
    ...deals.filter(d => d.at >= start).map((deal): TalkLine => ({ id: deal.id, at: deal.at, deal })),
  ].sort((a, b) => a.at - b.at);
}
