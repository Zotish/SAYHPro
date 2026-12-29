/**
 * What is written in the demo's chats. Nobody answers there, so both sides are
 * here. Their days move along with today until the owner writes something: then
 * they are kept as they were (see Messaging).
 */

import type { ChatFile, ChatMessage } from "./chats.ts";

export interface DemoChat {
  id: string;
  type: "customer" | "supplier" | "other";
  /** For when they are not on record any more. */
  name: string;
  phone: string;
  /** How many are new to the owner. */
  unread?: number;
  /** Who, how many days ago, at what time, what. Oldest first. */
  said: Array<["me" | "them", number, string, string, ChatFile?]>;
}

export const DEMO_CHATS: DemoChat[] = [
  {
    id: "customer-1",
    type: "customer",
    name: "Kwame Mensah",
    phone: "024 412 3456",
    unread: 1,
    said: [
      ["them", 0, "10:40", "Hello Kofi, do you have fresh Frytol cooking oil 5L available?"],
      ["me", 0, "10:42", "Yes Kwame, fresh shipment of Frytol and Gino Jasmine rice arrived today!"],
      ["them", 0, "10:45", "Great! Please keep 1 gallon reserved for me, will pick up in evening."],
    ],
  },
  {
    id: "customer-2",
    type: "customer",
    name: "Abena Osei",
    phone: "055 892 1234",
    said: [
      ["me", 1, "15:00", "Dear Abena, your store ledger shows pending balance of ₵1,200.", { of: "account", title: "Due Ledger Statement", amount: 1200 }],
      ["them", 1, "15:20", "Received it Kofi. I will clear the ₵1,200 balance via MTN MoMo by tomorrow."],
    ],
  },
  {
    id: "customer-6",
    type: "customer",
    name: "Akosua Frimpong",
    phone: "027 554 8899",
    said: [
      ["me", 2, "14:10", "Your parcel has been handed to Yango Delivery. Tracking: YG-9941", { of: "account", title: "Invoice #INV-1002", amount: 320 }],
      ["them", 2, "17:35", "Thanks for delivering quickly to Airport Residential!"],
    ],
  },
  {
    id: "supplier-2",
    type: "supplier",
    name: "Nestlé Ghana Ltd",
    phone: "030 250 0700",
    unread: 1,
    said: [
      ["me", 1, "9:05", "Good morning, please confirm PO for 96 Ideal Milk 160g and 24 Milo Drink 400g.", { of: "order", title: "Order #PO-1001", amount: 1680 }],
      ["them", 0, "11:15", "Confirmed! Order dispatched with van to Osu today at 2 PM."],
    ],
  },
  {
    id: "supplier-1",
    type: "supplier",
    name: "Wilmar Africa Ltd (Frytol)",
    phone: "030 330 4560",
    said: [["them", 3, "9:20", "Updated wholesale price list for Frytol Vegetable Oil attached.", { of: "account", title: "Price list" }]],
  },
  {
    id: "staff-2",
    type: "other",
    name: "Abena Darko (Cashier)",
    phone: "055 330 2211",
    said: [
      ["them", 1, "22:15", "Closing cash count matched with system POS. Total cash in drawer: ₵4,235."],
      ["me", 1, "22:20", "Well done Abena, lock the safe."],
    ],
  },
  {
    id: "delivery-1",
    type: "other",
    name: "Yango Delivery Support",
    phone: "020 000 0999",
    said: [["them", 0, "9:30", "Rider is picking up 8 parcels from your outlet at 1:30 PM."]],
  },
];

const timeOf = (now: number, daysAgo: number, clock: string) => {
  const [h, m] = clock.split(":").map(Number);
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo, h, m).getTime();
};

/** A demo chat as it reads now, oldest first. Early in the day it is a day older: nothing is from later today. */
export function demoTalk(chat: DemoChat, now: number): ChatMessage[] {
  const [, last, clock] = chat.said[chat.said.length - 1];
  const early = timeOf(now, last, clock) > now ? 1 : 0;
  return chat.said.map(([from, daysAgo, time, text, file], i) => ({
    id: `${chat.id}-demo-${i + 1}`,
    chat: chat.id,
    from,
    text,
    at: new Date(timeOf(now, daysAgo + early, time)).toISOString(),
    ...(file ? { file } : {}),
  }));
}

/** How many of the demo's messages are still new, given the chats already opened. */
export const unreadMessages = (read: string[]) => DEMO_CHATS.reduce((n, c) => n + (read.includes(c.id) ? 0 : c.unread || 0), 0);
