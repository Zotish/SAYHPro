import { useEffect, useState } from "react";

/**
 * Tracks whether HAID can be installed as an app.
 * - Chrome / Edge / Android fire `beforeinstallprompt`; we keep it and show our own button.
 * - iPhone / iPad Safari never fire it, so there we show "Share → Add to Home Screen" steps.
 * Imported from main.tsx so the listener is in place before the browser fires the event.
 */
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export type InstallMode = "prompt" | "ios" | null;

let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    emit();
  });
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isIOS(): boolean {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function getInstallMode(): InstallMode {
  if (typeof window === "undefined" || installed || isStandalone()) return null;
  if (deferred) return "prompt";
  if (isIOS()) return "ios";
  return null;
}

/** Opens the browser's install dialog. Resolves true when the user installs. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null;
  emit();
  await e.prompt();
  const choice = await e.userChoice;
  return choice.outcome === "accepted";
}

export function useInstallMode(): InstallMode {
  const [mode, setMode] = useState<InstallMode>(getInstallMode);
  useEffect(() => {
    const update = () => setMode(getInstallMode());
    listeners.add(update);
    update();
    return () => {
      listeners.delete(update);
    };
  }, []);
  return mode;
}

/** Ask the install sheet to open (used by the Settings row). */
export const OPEN_INSTALL_EVENT = "haid:open-install";
