import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import { LimitAlert, useApp } from "../context/AppContext";

/** Picked up by Reports to open on the Discounts tab. */
export const REPORTS_TAB_KEY = "haid-reports-tab";

const COPY: Record<LimitAlert["key"], { en: string; bn: string; screen: string; tab?: string }> = {
  cashDiscount: { en: "Cash discounts", bn: "Sika teɛ", screen: "reports", tab: "discounts" },
  nonCashDiscount: { en: "Free items", bn: "Nnoɔma kwa", screen: "reports", tab: "discounts" },
  nonOpExpense: { en: "Personal spending", bn: "Abusua & ankorankoro ka", screen: "expenses" },
};

/**
 * Shows on top of any screen (Sell included) the moment a monthly limit hits
 * 80% or 100% — once per limit per month, same as the bell notification.
 */
export default function LimitAlertPopup({ setScreen }: { setScreen: (s: string) => void }) {
  const { limitAlert, dismissLimitAlert, formatTaka, tNum, lang } = useApp();
  const isBn = lang === "bn";

  useEffect(() => {
    if (!limitAlert) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && dismissLimitAlert();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [limitAlert, dismissLimitAlert]);

  if (!limitAlert) return null;
  const c = COPY[limitAlert.key];
  const what = isBn ? c.bn : c.en;
  const title = limitAlert.reached
    ? isBn ? `${what}: botae no aduru` : `${what} limit reached`
    : isBn ? `${what}: ɛrebɛn botae no` : `${what} near the limit`;
  const left = Math.max(0, limitAlert.limit - limitAlert.total);

  const openDetails = () => {
    if (c.tab) {
      try {
        sessionStorage.setItem(REPORTS_TAB_KEY, c.tab);
      } catch {
        /* Reports still opens */
      }
    }
    dismissLimitAlert();
    setScreen(c.screen);
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-5 bg-black/50 backdrop-blur-xs" onClick={dismissLimitAlert}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="limit-alert-title"
        onClick={e => e.stopPropagation()}
        className="bg-white w-full max-w-sm rounded-2xl shadow-2xl p-5 space-y-4"
      >
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-full bg-white border border-nv-200 text-ink flex items-center justify-center flex-shrink-0">
            <AlertTriangle size={20} />
          </span>
          <div className="min-w-0">
            <h2 id="limit-alert-title" className="font-display font-bold text-base text-ink leading-tight">
              {title}
            </h2>
            <div className="text-xs text-ink/55 mt-0.5">{isBn ? "Bosome yi" : "This month"}</div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="w-full h-2 bg-nv-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${limitAlert.reached ? "bg-ink" : "bg-em-600"}`}
              style={{ width: `${Math.min(100, limitAlert.pct)}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-4 text-xs text-ink/55">
            <span>
              {isBn ? "Wɔde adi dwuma" : "Used"} <span className="num font-bold text-ink">{formatTaka(Math.round(limitAlert.total))}</span>
            </span>
            <span>
              {isBn ? "Botae" : "Limit"} <span className="num font-bold text-ink">{formatTaka(Math.round(limitAlert.limit))}</span>
            </span>
          </div>
          <div className="text-sm text-ink">
            {limitAlert.reached
              ? isBn ? `Woatra so ${tNum(Math.round(limitAlert.pct))}%.` : `You are at ${tNum(Math.round(limitAlert.pct))}%.`
              : isBn ? `Aka ${formatTaka(Math.round(left))} nko ara.` : `Only ${formatTaka(Math.round(left))} left.`}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={dismissLimitAlert}
            className="h-11 rounded-xl border border-nv-200 bg-white hover:bg-nv-50 text-sm font-bold text-ink cursor-pointer"
          >
            {isBn ? "Mate" : "OK"}
          </button>
          <button
            onClick={openDetails}
            className="h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer"
          >
            {isBn ? "Hwɛ mu" : "See details"}
          </button>
        </div>
      </div>
    </div>
  );
}
