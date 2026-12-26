/**
 * Phone-number sign-in (Ghana only for now), as far as this phone goes: the
 * session, the numbers used here, and the password for when there is no
 * connection. An account in the cloud is checked by the server (sync/cloud.ts).
 *
 * No text message is sent yet, and any 6-digit code is accepted: put an SMS
 * provider into sendCode and verifyCode. Until then a code proves nothing, so it
 * never opens an account in the cloud. A forgotten password it resets only on a
 * phone that is the owner's already; any other phone needs the recovery code.
 */

import { sha256Hex } from "./sha256.ts";

const SESSION_KEY = "haid-session";
const ACCOUNTS_KEY = "haid-accounts";
const LAST_PHONE_KEY = "haid-last-phone";
const pwKey = (p: string) => `haid-pw:${p}`;
const passkeyKey = (p: string) => `haid-passkey:${p}`;

// Mobile prefixes after +233 (MTN, Telecel, AirtelTigo, Glo)
const GH_PREFIXES = ["20", "23", "24", "25", "26", "27", "28", "50", "53", "54", "55", "56", "57", "59"];

/** Digits only, without +233 or the leading 0 → "244123456". */
export function normalizeGhPhone(input: string): string {
  let d = (input || "").replace(/\D/g, "");
  if (d.startsWith("233") && d.length > 9) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 9);
}

export function isValidGhMobile(input: string): boolean {
  const d = normalizeGhPhone(input);
  return d.length === 9 && GH_PREFIXES.includes(d.slice(0, 2));
}

/** Can this be called? A number of Ghana with all its digits, or one from abroad written with its +. */
export function isPhoneNumber(input: string): boolean {
  const d = (input || "").replace(/\D/g, "");
  if (input?.trim().startsWith("+") && !d.startsWith("233")) return d.length >= 8 && d.length <= 15;
  return /^(233|0)?[235]\d{8}$/.test(d);
}

/** "244123456" → "24 412 3456" (as typed so far). */
export function formatGhPhone(input: string): string {
  const d = normalizeGhPhone(input);
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 9)].filter(Boolean).join(" ");
}

/** For saving in shop settings: "024 412 3456". */
export function localGhPhone(input: string): string {
  const d = normalizeGhPhone(input);
  return `0${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5, 9)}`;
}

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* private mode — session lasts until reload */
  }
};

export const getSession = (): string | null => read(SESSION_KEY);
export const setSession = (phone: string) => {
  write(SESSION_KEY, normalizeGhPhone(phone));
  write(LAST_PHONE_KEY, normalizeGhPhone(phone));
};
/** Number last used on this device — the login screen opens on it. */
export const getLastPhone = (): string | null => read(LAST_PHONE_KEY);
export const clearSession = () => write(SESSION_KEY, null);

function accounts(): string[] {
  try {
    return JSON.parse(read(ACCOUNTS_KEY) || "[]");
  } catch {
    return [];
  }
}

/** Has any number signed up on this phone? */
export const hasAccounts = () => accounts().length > 0;

/** Known number = signed up before on this device, or the shop's own number. */
export function isKnownAccount(phone: string, shopPhone?: string): boolean {
  const p = normalizeGhPhone(phone);
  return accounts().includes(p) || (!!shopPhone && normalizeGhPhone(shopPhone) === p);
}

export function rememberAccount(phone: string) {
  const p = normalizeGhPhone(phone);
  const list = accounts();
  if (!list.includes(p)) write(ACCOUNTS_KEY, JSON.stringify([...list, p]));
}

export async function sendCode(_phone: string): Promise<void> {
  /* SMS provider goes here */
}

export async function verifyCode(_phone: string, code: string): Promise<boolean> {
  return /^\d{6}$/.test(code);
}

/* ---------------- Password ----------------
 * Kept as a salted SHA-256 hash on this device, to sign in without a connection.
 * The server has its own, slower hash (server/accounts.ts). */

const toHex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");

async function hashPassword(password: string, salt: string): Promise<string> {
  // Browsers leave crypto.subtle out on plain http, such as a phone that opens the app over the Wi-Fi
  if (!crypto.subtle) return sha256Hex(`${salt}:${password}`);
  return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${password}`)));
}

export const MIN_PASSWORD = 6;

export const hasPassword = (phone: string) => !!read(pwKey(normalizeGhPhone(phone)));

export async function savePassword(phone: string, password: string): Promise<void> {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)).buffer);
  write(pwKey(normalizeGhPhone(phone)), `${salt}:${await hashPassword(password, salt)}`);
}

export async function checkPassword(phone: string, password: string): Promise<boolean> {
  const stored = read(pwKey(normalizeGhPhone(phone)));
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  return (await hashPassword(password, salt)) === hash;
}

/* ---------------- Fingerprint (passkey / WebAuthn) ----------------
 * Uses the phone's own screen lock (fingerprint, face or PIN). The credential
 * id is kept per number on this device. Without a server the signature is not
 * verified — the OS check itself is what gates access here. */

const b64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, c => c.charCodeAt(0));
};
const challenge = () => crypto.getRandomValues(new Uint8Array(32));

// Browsers refuse passkeys on raw IP addresses (127.0.0.1, 192.168…): only real domains and "localhost"
const isIpHost = (host: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":");

/**
 * Can fingerprint login be turned on here?
 * - "insecure": opened on an IP address or plain http (browsers block passkeys there)
 * - "unavailable": this device has no fingerprint / face / PIN unlock
 */
export async function passkeyStatus(): Promise<"ok" | "insecure" | "unavailable"> {
  if (typeof window === "undefined") return "unavailable";
  if (!window.isSecureContext || isIpHost(window.location.hostname)) return "insecure";
  try {
    if (window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())) return "ok";
  } catch {
    /* treated as unavailable */
  }
  return "unavailable";
}

export const hasPasskey = (phone: string) => !!read(passkeyKey(normalizeGhPhone(phone)));

export type PasskeyResult = "ok" | "cancelled" | "failed" | "insecure" | "unavailable";

export async function registerPasskey(phone: string, displayName: string): Promise<PasskeyResult> {
  const p = normalizeGhPhone(phone);
  const status = await passkeyStatus();
  if (status !== "ok") return status;
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: challenge(),
        rp: { name: "HAID" }, // id defaults to this site's domain
        user: { id: new TextEncoder().encode(p), name: `+233${p}`, displayName: displayName || `+233 ${formatGhPhone(p)}` },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;
    if (!cred) return "failed";
    write(passkeyKey(p), b64url(cred.rawId));
    return "ok";
  } catch (e) {
    // NotAllowedError = the user closed the fingerprint prompt or it timed out
    return (e as DOMException)?.name === "NotAllowedError" ? "cancelled" : "failed";
  }
}

export async function loginWithPasskey(phone: string): Promise<boolean> {
  const id = read(passkeyKey(normalizeGhPhone(phone)));
  if (!id) return false;
  try {
    const cred = await navigator.credentials.get({
      publicKey: {
        challenge: challenge(),
        allowCredentials: [{ type: "public-key", id: fromB64url(id) }],
        userVerification: "required",
        timeout: 60000,
      },
    });
    return !!cred;
  } catch {
    return false;
  }
}
