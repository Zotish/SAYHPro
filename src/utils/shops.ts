/** Which number opens which shop on this phone, and how a new shop starts. */

import { demoStart } from "../context/AppContext";
import { putInCloud } from "../sync/cloud";
import { saveRecords } from "../sync/engine";
import type { Records } from "../sync/ops";
import { hasAccounts, isKnownAccount, normalizeGhPhone } from "./auth";
import { emptyRecords, type ShopProfile } from "./emptyShop";
import { clearShop, phoneShops, recordsOf, savePhoneShop, type PhoneShop } from "./shopStore";

const settingsOf = (shop: string): { shopName?: string; phone?: string } => {
  try {
    return JSON.parse(recordsOf(shop).getItem("dukan_settings") || "{}");
  } catch {
    return {};
  }
};

/** What a shop is called now. */
export const nameOfShop = (shop: PhoneShop): string => settingsOf(shop.id).shopName || shop.name;

/** Shops from before every shop had its owner's number: any number signed up here opens the first one. */
const opensFirst = (phone: string) => isKnownAccount(phone, settingsOf("").phone || "024 412 3456");

/** The shops this number opens on this phone. */
export const shopsFor = (phone: string | null): PhoneShop[] =>
  phone ? phoneShops().filter(s => (s.owner ? s.owner === normalizeGhPhone(phone) : opensFirst(phone))) : [];

/** Is only the untouched demo in the first place, with nobody's number on it? */
export const firstIsFree = (): boolean => !phoneShops().find(s => s.id === "")?.owner && recordsOf("").getItem("dukan_own") !== "1" && !hasAccounts();

/**
 * Starts a shop for this number, empty or with the demo in it. In the cloud too,
 * if the number has an account there. `more`: records it starts with, such as the
 * items of the owner's other shop.
 */
export function startShop(profile: ShopProfile, phone: string, demo = false, more: Records = {}): string {
  const id = firstIsFree() ? "" : Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, "0")).join("");
  const store = recordsOf(id);
  clearShop(id);
  if (demo) {
    for (const [key, value] of Object.entries(demoStart(profile))) store.setItem(key, value);
  } else {
    store.setItem("dukan_own", "1");
    const empty = emptyRecords(profile);
    saveRecords(store, { ...empty, ...more, settings: { ...(empty.settings as object), ...(more.settings as object | undefined) } });
    putInCloud(id, normalizeGhPhone(phone));
  }
  savePhoneShop({ id, name: profile.shopName, owner: normalizeGhPhone(phone) });
  return id;
}
