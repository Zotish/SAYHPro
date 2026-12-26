import { useEffect, useState } from "react";
import { Share, SquarePlus } from "lucide-react";
import BottomSheet from "./BottomSheet";
import { plain } from "./PlainPage";
import { mainButton } from "./SheetKit";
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
          <div className="flex gap-2">
            <button onClick={close} className={plain.side}>
              {isBn ? "Ɛnnɛ deɛ, daabi" : "Not now"}
            </button>
            <button onClick={install} className={`${mainButton} flex-1`}>
              {isBn ? "Fa hyɛ so" : "Install"}
            </button>
          </div>
        ) : (
          <button onClick={close} className={mainButton}>
            {isBn ? "Mate" : "Got it"}
          </button>
        )
      }
    >
      <div className="flex items-center gap-3 pt-1 pb-2">
        <img src="/icons/icon-192.png" alt="" className="w-14 h-14 rounded-2xl flex-shrink-0" />
        <div className="min-w-0 text-[15px] text-ink">{isBn ? "Bue no fi wo fon fie mfoni so" : "Opens from your home screen, works offline"}</div>
      </div>
      {mode === "ios" ? (
        <>
          {[
            { text: isBn ? "Mia Share wɔ Safari ase" : "Tap Share in Safari", icon: Share },
            { text: isBn ? "Paw Add to Home Screen" : "Choose Add to Home Screen", icon: SquarePlus },
          ].map(({ text, icon: Icon }, i) => (
            <div key={text} className="flex items-center gap-3 min-h-[47px] border-t border-nv-100 text-[15px] text-ink">
              <span className="num w-4 text-ink/55">{i + 1}</span>
              <span className="flex-1">{text}</span>
              <Icon size={19} strokeWidth={1.8} className="text-em-700" aria-hidden />
            </div>
          ))}
        </>
      ) : null}
    </BottomSheet>
  );
}
