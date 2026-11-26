import { useEffect, useState } from "react";
import { Share, SquarePlus } from "lucide-react";
import BottomSheet from "./BottomSheet";
import { OPEN_INSTALL_EVENT, promptInstall, useInstallMode } from "../utils/pwaInstall";

interface PWAInstallPromptProps {
  lang: "en" | "bn";
}

const SNOOZE_KEY = "haid-install-snoozed-at";
const SNOOZE_DAYS = 14;

const snoozed = () => {
  try {
    const at = Number(localStorage.getItem(SNOOZE_KEY) || 0);
    return Date.now() - at < SNOOZE_DAYS * 86400000;
  } catch {
    return false;
  }
};

/**
 * "Install HAID" sheet. Opens on its own a few seconds after the app loads
 * (at most once every two weeks), or from Settings → Install app.
 */
export default function PWAInstallPrompt({ lang }: PWAInstallPromptProps) {
  const isBn = lang === "bn";
  const mode = useInstallMode();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!mode || snoozed()) return;
    const t = window.setTimeout(() => setOpen(true), 4000);
    return () => window.clearTimeout(t);
  }, [mode]);

  useEffect(() => {
    const openNow = () => setOpen(true);
    window.addEventListener(OPEN_INSTALL_EVENT, openNow);
    return () => window.removeEventListener(OPEN_INSTALL_EVENT, openNow);
  }, []);

  const close = () => {
    setOpen(false);
    try {
      localStorage.setItem(SNOOZE_KEY, String(Date.now()));
    } catch {
      /* private mode — just close */
    }
  };

  const install = async () => {
    const ok = await promptInstall();
    setOpen(false);
    if (!ok) close();
  };

  if (!mode) return null;

  return (
    <BottomSheet
      open={open}
      onClose={close}
      title={isBn ? "Fa HAID hyɛ wo fon so" : "Install HAID"}
      footer={
        mode === "prompt" ? (
          <div className="grid grid-cols-2 gap-2">
            <button onClick={close} className="h-11 rounded-xl border border-nv-200 bg-white hover:bg-nv-50 text-sm font-semibold text-ink cursor-pointer">
              {isBn ? "Ɛnnɛ deɛ, daabi" : "Not now"}
            </button>
            <button onClick={install} className="h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer">
              {isBn ? "Fa hyɛ so" : "Install"}
            </button>
          </div>
        ) : (
          <button onClick={close} className="w-full h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer">
            {isBn ? "Mate" : "Got it"}
          </button>
        )
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <img src="/icons/icon-192.png" alt="" className="w-14 h-14 rounded-2xl flex-shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-ink">HAID</div>
            <div className="text-sm text-ink/60">{isBn ? "Bue no fi wo fon fie mfoni so" : "Opens from your home screen, works offline"}</div>
          </div>
        </div>

        {mode === "ios" && (
          <div className="rounded-xl border border-nv-200 divide-y divide-nv-100">
            <div className="flex items-center gap-3 px-3.5 py-3 text-sm text-ink">
              <span className="num w-6 h-6 rounded-full bg-white border border-nv-200 text-xs font-semibold flex items-center justify-center flex-shrink-0">1</span>
              <span className="flex-1">{isBn ? "Mia Share wɔ Safari ase" : "Tap Share in Safari"}</span>
              <Share size={18} className="text-ink/60" />
            </div>
            <div className="flex items-center gap-3 px-3.5 py-3 text-sm text-ink">
              <span className="num w-6 h-6 rounded-full bg-white border border-nv-200 text-xs font-semibold flex items-center justify-center flex-shrink-0">2</span>
              <span className="flex-1">{isBn ? "Paw Add to Home Screen" : "Choose Add to Home Screen"}</span>
              <SquarePlus size={18} className="text-ink/60" />
            </div>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
