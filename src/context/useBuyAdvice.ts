import { useMemo } from "react";
import { useApp } from "./AppContext";
import { calculateRestockAdvisory, type RestockAdvice, type RestockTier } from "../utils/erpCalculations";

const RANK: Record<RestockTier, number> = { urgent: 0, soon: 1, safe: 2, slow: 3 };
/** What runs out first comes first. */
const soonest = (a: RestockAdvice, b: RestockAdvice) => RANK[a.tier] - RANK[b.tier] || (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999) || a.stock - b.stock;

export const costOfAdvice = (list: RestockAdvice[]) => Math.round(list.reduce((sum, a) => sum + a.budget, 0) * 100) / 100;

/**
 * What the shop should buy next. Home, Restock Advisory, Purchases, the More menu
 * and Business Alerts all read it from here, so they say the same.
 * `days` and `until`: the sales the selling rate is measured on.
 */
export function useBuyAdvice(days = 30, until?: number) {
  const { products, sales, purchases } = useApp();
  return useMemo(() => {
    const all = calculateRestockAdvisory({ products, sales, purchases, windowDays: days, referenceDate: until === undefined ? undefined : new Date(until) }).sort(soonest);
    const toBuy = all.filter(a => a.tier === "urgent" || a.tier === "soon");
    return { all, toBuy, urgent: toBuy.filter(a => a.tier === "urgent"), cost: costOfAdvice(toBuy) };
  }, [products, sales, purchases, days, until]);
}
