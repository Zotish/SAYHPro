/**
 * The screen turned to the customer: another window of the app on the same
 * computer, moved to a second screen. The till writes there what is in the cart,
 * but only while such a window is open.
 */

const KEY = "haid-display";
const OPEN = "haid-display-open";

export interface OnDisplay {
  shop: string;
  lang: "en" | "bn";
  lines: Array<{ name: string; qty: string; amount: string }>;
  total: string;
  /** What came off the price, when something did. */
  saved?: string;
  /** The sale is made: thanks, what was paid now (nothing on credit), and the change to give back. */
  done?: { paid?: string; change?: string };
}

const DISPLAY_URL = "/?display=1";
export const isDisplayPage = () => new URLSearchParams(window.location.search).has("display");

/** Opens that window, with the shop's name on it until something is sold. False when the browser does not let it. */
export function openDisplay(shop: string, lang: OnDisplay["lang"]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ shop, lang, lines: [], total: "" } satisfies OnDisplay));
  } catch {
    /* it greets without the name */
  }
  return !!window.open(DISPLAY_URL, "haid-display", "popup,width=960,height=640");
}

export function showCustomer(state: OnDisplay) {
  try {
    if (localStorage.getItem(OPEN)) localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* no room: the display stays as it was */
  }
}

/** Follows what the till shows. Returns the way to stop. */
export function watchDisplay(onChange: (state: OnDisplay | null) => void): () => void {
  const read = () => {
    try {
      onChange(JSON.parse(localStorage.getItem(KEY) || "null"));
    } catch {
      onChange(null);
    }
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) read();
  };
  const open = () => localStorage.setItem(OPEN, "1");
  const gone = () => localStorage.removeItem(OPEN);
  open();
  read();
  window.addEventListener("storage", onStorage);
  window.addEventListener("pageshow", open);
  window.addEventListener("pagehide", gone);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("pageshow", open);
    window.removeEventListener("pagehide", gone);
    gone();
  };
}
