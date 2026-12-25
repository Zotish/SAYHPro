/** A shop's whole records as one file, and back. */

import type { Records } from "../sync/ops.ts";
import { isList, isSingle, RECORD_NAMES } from "../sync/records.ts";

export interface Backup {
  records: Records;
  shopName: string;
  /** When it was made (ISO). Empty when the file does not say. */
  at: string;
}

export const backupText = (records: Records) => JSON.stringify({ app: "HAID", exportDate: new Date().toISOString(), ...records });

export const backupName = (shopName: string) =>
  `${(shopName || "shop").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "shop"}-backup-${new Date().toISOString().slice(0, 10)}.json`;

const isRecord = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v);

/** What is in the file, or null when it is no backup of a shop. Files from before every list was in them work too. */
export function readBackup(text: string): Backup | null {
  let file: Record<string, unknown>;
  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(file) || !Array.isArray(file.products) || !isRecord(file.settings)) return null;
  const records: Records = {};
  for (const name of RECORD_NAMES) {
    const value = file[name];
    if (value === undefined || value === null) continue;
    if (isList(name)) {
      if (!Array.isArray(value) || !value.every(r => isRecord(r) && (typeof r.id === "string" || typeof r.id === "number"))) return null;
    } else if (isSingle(name) && !(name === "smsBalance" ? typeof value === "number" : name === "messagesRead" ? Array.isArray(value) : isRecord(value))) return null;
    records[name] = value;
  }
  return { records, shopName: String((file.settings as { shopName?: unknown }).shopName || ""), at: typeof file.exportDate === "string" ? file.exportDate : "" };
}
