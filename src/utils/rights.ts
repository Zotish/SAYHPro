/**
 * Who may do what. The owner may do everything. Everyone else signs in with a
 * PIN of their own and opens only the pages their rights cover.
 */

import { sha256Hex } from "./sha256.ts";

export type Right =
  | "sell" | "prices" | "returns" | "drawer" | "customers" | "restaurant" | "jobs" | "delivery" | "marketing"
  | "stock" | "buying" | "money" | "reports" | "settings";

export const RIGHTS: ReadonlyArray<{ id: Right; label: string; labelBn: string }> = [
  { id: "sell", label: "Sell", labelBn: "Tɔn" },
  { id: "prices", label: "Sell below cost", labelBn: "Tɔn wɔ tɔ boɔ ase" },
  { id: "returns", label: "Take returns", labelBn: "Gye nneɛma san" },
  { id: "drawer", label: "Count the drawer", labelBn: "Kan sika adaka no" },
  { id: "customers", label: "Customers & dues", labelBn: "Atɔfoɔ ne aka" },
  { id: "restaurant", label: "Restaurant", labelBn: "Adidibea" },
  { id: "jobs", label: "Job orders", labelBn: "Adwuma" },
  { id: "delivery", label: "Delivery", labelBn: "Kɔmafoɔ" },
  { id: "marketing", label: "Marketing", labelBn: "Dawubɔ" },
  { id: "stock", label: "Stock", labelBn: "Akorae" },
  { id: "buying", label: "Purchases & suppliers", labelBn: "Nnoɔma a wɔatɔ" },
  { id: "money", label: "Money & expenses", labelBn: "Sika ne ka" },
  { id: "reports", label: "Reports & profit", labelBn: "Amanneɛbɔ" },
  { id: "settings", label: "Settings & staff", labelBn: "Nhyehyɛeɛ" },
];

const ALL = RIGHTS.map(r => r.id);

/** What a role usually needs. The owner can change it for each person. */
export function rightsOfRole(role: string): Right[] {
  if (/manager/i.test(role)) return ALL.filter(r => r !== "settings");
  if (/cashier/i.test(role)) return ["sell", "drawer", "customers"];
  if (/inventory|stock|store ?keeper/i.test(role)) return ["stock", "buying"];
  return ["sell", "customers"];
}

/** Any one of these opens the page: only what the owner has read on the list and ticked. A page that is not here is open to everyone. */
const PAGES: Record<string, Right[]> = {
  pos: ["sell"], "mobile-pos": ["sell"], sales: ["sell"], invoice: ["sell"],
  restaurant: ["restaurant"], jobs: ["jobs"], delivery: ["delivery"], marketing: ["marketing"],
  products: ["stock"], addproduct: ["stock"], inventory: ["stock"], farm: ["stock"], reselling: ["stock"], advisory: ["stock", "buying"],
  purchases: ["buying"], suppliers: ["buying"],
  customers: ["customers"], customerdetail: ["customers"], dues: ["customers"], messages: ["customers"],
  cash: ["money"], expenses: ["money"], fintech: ["money"],
  reports: ["reports"], profitloss: ["reports"], tax: ["reports"], analytics: ["reports"], stockvelocity: ["reports"], priceshock: ["reports"],
  volumesimulator: ["reports"], targetprofit: ["reports"], alerts: ["reports"], notifications: ["reports"],
  settings: ["settings"], employees: ["settings"], website: ["settings"],
};

export const mayOpen = (page: string, rights: readonly Right[]): boolean => !PAGES[page] || PAGES[page].some(r => rights.includes(r));

/** The shop's Home shows sales, profit and money, so it is for those who may see all of that. */
export const seesShopHome = (rights: readonly Right[]) => rights.includes("money") && rights.includes("reports");

/** The receipts someone may look up: all of them, or only their own. */
export const receiptsFor = <S extends { byId?: string | number }>(user: { id: string | number; rights: readonly Right[] } | null, sales: S[]): S[] =>
  !user || user.rights.some(r => r === "reports" || r === "money" || r === "returns") ? sales : sales.filter(s => s.byId === user.id);

// ---------- PIN ----------

export interface Pin {
  salt: string;
  hash: string;
}

export const PIN_LENGTH = 4;

export function makePin(pin: string): Pin {
  const salt = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, "0")).join("");
  return { salt, hash: sha256Hex(`${salt}:${pin}`) };
}

export const pinFits = (pin: string, kept?: Pin): boolean => !!kept && sha256Hex(`${kept.salt}:${pin}`) === kept.hash;

/** How long to wait (seconds) after so many wrong PINs in a row. */
export const waitAfter = (wrong: number) => (wrong < 5 ? 0 : Math.min(300, 30 * 2 ** Math.floor((wrong - 5) / 2)));
