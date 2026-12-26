import { LimitAlert, useApp } from "../context/AppContext";
import { plain } from "./PlainPage";
import PlainSheet, { Ends, Hero, Stack, mainButton } from "./SheetKit";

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
    <PlainSheet
      isBn={isBn}
      onClose={dismissLimitAlert}
      title={title}
      footer={
        <div className="flex gap-2.5">
          <button onClick={dismissLimitAlert} className={`${plain.side} flex-1`}>
            {isBn ? "Mate" : "OK"}
          </button>
          <button onClick={openDetails} className={`${mainButton} flex-1`}>
            {isBn ? "Hwɛ mu" : "See details"}
          </button>
        </div>
      }
    >
      <Hero label={limitAlert.reached ? (isBn ? "Wɔde adi dwuma" : "Used") : isBn ? "Aka" : "Left"}>
        {limitAlert.reached ? `${tNum(Math.round(limitAlert.pct))}%` : formatTaka(Math.round(left))}
      </Hero>
      <Stack height={8} parts={[{ value: Math.min(limitAlert.total, limitAlert.limit) }, { value: left, tone: "grey" }]} />
      <Ends
        left={`${isBn ? "Wɔde adi dwuma" : "Used"} ${formatTaka(Math.round(limitAlert.total))}`}
        right={`${isBn ? "Botae" : "Limit"} ${formatTaka(Math.round(limitAlert.limit))}`}
      />
    </PlainSheet>
  );
}
