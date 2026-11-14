import { useMemo, useState } from "react";
import { ShoppingBag, Check } from "lucide-react";
import { useApp, cleanProductName } from "../context/AppContext";
import ProductThumb from "../components/ProductThumb";
import BottomSheet from "../components/BottomSheet";
import { calculateRestockAdvisory, RestockTier } from "../utils/erpCalculations";

interface BuyAdvisoryProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

/** Picked up by the Purchases screen to open a pre-filled order. */
export const PREFILL_PURCHASE_KEY = "haid-prefill-purchase";

const TIER_TEXT: Record<RestockTier, { en: string; bn: string; tone: string }> = {
  urgent: { en: "Buy now", bn: "Tɔ seesei", tone: "text-ink" },
  soon: { en: "This week", bn: "Dapɛn yi", tone: "text-ink" },
  safe: { en: "Enough", bn: "Ɛdɔɔso", tone: "text-ink/45" },
  slow: { en: "Selling slowly", bn: "Ɛkɔ brɛoo", tone: "text-ink/45" },
};

/**
 * "What to buy next" — every stocked item ranked by how soon it runs out at its
 * real selling rate, with a suggested quantity and budget.
 */
export default function BuyAdvisory({ lang, setScreen }: BuyAdvisoryProps) {
  const { products, sales, formatTaka, tNum } = useApp();
  const isBn = lang === "bn";
  const [filter, setFilter] = useState<"buy" | "safe" | "slow">("buy");

  // Selling rate is measured over the last N days (today included)
  const [days, setDays] = useState(30);
  const [showPeriod, setShowPeriod] = useState(false);
  const [customDays, setCustomDays] = useState("");
  const PRESETS = [1, 3, 7, 15, 30, 90];
  const shortLabel = (d: number) => (d === 7 ? "1W" : d === 90 ? "3M" : `${d}D`);

  const advice = useMemo(() => calculateRestockAdvisory({ products, sales, windowDays: days }), [products, sales, days]);
  const rank: Record<RestockTier, number> = { urgent: 0, soon: 1, safe: 2, slow: 3 };
  const toBuy = advice.filter(a => a.tier === "urgent" || a.tier === "soon");
  const shown = (filter === "buy" ? toBuy : advice.filter(a => a.tier === filter)).sort(
    (a, b) => rank[a.tier] - rank[b.tier] || (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999)
  );
  const budget = toBuy.reduce((s, a) => s + a.budget, 0);
  const urgentCount = toBuy.filter(a => a.tier === "urgent").length;

  const startPurchase = () => {
    const lines = toBuy
      .filter(a => a.suggestedQty > 0)
      .map(a => {
        const p = products.find(x => x.id === a.productId);
        return { product: a.productName, qty: a.suggestedQty, cost: p?.buyPrice || 0 };
      });
    try {
      sessionStorage.setItem(PREFILL_PURCHASE_KEY, JSON.stringify(lines));
    } catch {
      /* the Purchases screen still opens */
    }
    setScreen("purchases");
  };

  return (
    <div className="max-w-3xl mx-auto p-3 sm:p-5 space-y-4 pb-6 lg:pb-8">
      {/* Actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={startPurchase}
          disabled={toBuy.length === 0}
          className="h-11 px-3 flex items-center justify-center gap-2 bg-em-50 hover:bg-em-100 active:bg-em-200 border border-em-200 text-em-800 rounded-xl text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <ShoppingBag size={16} /> {isBn ? "Hyɛ ase tɔ" : "Start purchase"}
        </button>
        <button
          onClick={() => {
            setCustomDays(PRESETS.includes(days) ? "" : String(days));
            setShowPeriod(true);
          }}
          aria-label={isBn ? "Bere" : "Period"}
          className="h-11 px-3 flex items-center justify-center bg-em-50 hover:bg-em-100 active:bg-em-200 border border-em-200 text-em-800 rounded-xl text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap"
        >
          {`${isBn ? "Nna" : "Last"} ${shortLabel(days)}`}
        </button>
      </div>

      {/* Summary */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
        <div className="grid grid-cols-2 divide-x divide-nv-100">
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Sika a ɛhia" : "Restock cost"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(Math.round(budget))}</div>
          </div>
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Wobɛtɔ" : "To buy"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1">{tNum(toBuy.length)}</div>
          </div>
        </div>
        {urgentCount > 0 && (
          <div className="flex items-center gap-3 px-4 sm:px-5 py-3 border-t border-nv-100 text-xs text-ink/55">
            <span>
              {isBn ? "Tɔ seesei" : "Buy now"} <span className="num font-bold text-ink">{tNum(urgentCount)}</span>
            </span>
          </div>
        )}
      </div>

      {/* List */}
      <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-nv-100">
          <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Nneɛma" : "Items"}</h3>
          <div className="inline-flex items-center p-0.5 bg-nv-100 border border-nv-200 rounded-lg">
            {([
              { id: "buy", label: isBn ? "Tɔ" : "To buy" },
              { id: "safe", label: isBn ? "Ɛdɔɔso" : "Enough" },
              { id: "slow", label: isBn ? "Brɛoo" : "Slow" },
            ] as const).map(f => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`px-3 py-1 rounded-md text-xs whitespace-nowrap cursor-pointer ${
                  filter === f.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink font-medium"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {shown.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink/55">
            {filter === "buy" ? (isBn ? "Biribiara nhia seesei." : "Nothing needs buying right now.") : isBn ? "Biribiara nni ha." : "No items here."}
          </div>
        ) : (
          <div className="divide-y divide-nv-100">
            {shown.map(a => {
              const p = products.find(x => x.id === a.productId);
              const t = TIER_TEXT[a.tier];
              const packs = p?.packSize && p.packSize > 1 && a.suggestedQty > 0 ? Math.ceil(a.suggestedQty / p.packSize) : 0;
              return (
                <div key={a.productId} className="px-4 py-3 flex items-center gap-3">
                  <ProductThumb
                    src={p?.image}
                    alt={a.productName}
                    className="w-11 h-11 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                    sizeClass="text-xl"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-ink truncate">{cleanProductName(a.productName)}</div>
                    <div className="text-xs text-ink/50 truncate mt-0.5">
                      <span className={`font-semibold ${t.tone}`}>{isBn ? t.bn : t.en}</span> · {isBn ? "Aka" : "Left"} {tNum(Math.round(a.stock * 10) / 10)} ·{" "}
                      {a.daysLeft === null ? (isBn ? "ɛntɔn" : "no recent sales") : `~${tNum(a.daysLeft)} ${isBn ? "nna" : a.daysLeft === 1 ? "day" : "days"}`}
                    </div>
                  </div>
                  {a.suggestedQty > 0 && (filter === "buy" || a.tier === "urgent" || a.tier === "soon") ? (
                    <div className="text-right flex-shrink-0">
                      <div className="num text-sm font-bold text-ink">
                        {isBn ? "Tɔ" : "Buy"} {tNum(a.suggestedQty)}
                      </div>
                      <div className="num text-xs text-ink/50">
                        {packs ? `${tNum(packs)} ${p?.packLabel || "packs"} · ` : ""}
                        {formatTaka(Math.round(a.budget))}
                      </div>
                    </div>
                  ) : (
                    <div className="num text-xs text-ink/45 text-right flex-shrink-0">
                      {tNum(a.perWeek)}/{isBn ? "dapɛn" : "wk"}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      {/* Period */}
      <BottomSheet
        open={showPeriod}
        onClose={() => setShowPeriod(false)}
        title={isBn ? "Bere" : "Period"}
        footer={
          <button
            onClick={() => {
              const v = Math.floor(Number(customDays));
              if (v > 0) {
                setDays(v);
                setShowPeriod(false);
              }
            }}
            disabled={!(Math.floor(Number(customDays)) > 0)}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Check size={18} /> {isBn ? "Fa nna yi" : "Use these days"}
          </button>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {PRESETS.map(d => (
              <button
                key={d}
                onClick={() => {
                  setDays(d);
                  setShowPeriod(false);
                }}
                className={`h-10 rounded-xl border text-xs font-semibold cursor-pointer ${
                  days === d ? "bg-em-50 border-em-600 text-ink" : "bg-white border-nv-200 text-ink hover:bg-nv-50"
                }`}
              >
                {shortLabel(d)}
              </button>
            ))}
          </div>
          <div>
            <label htmlFor="adv-custom-days" className="block text-xs font-semibold text-ink/70 mb-1.5">
              {isBn ? "Anaa: nna a atwam" : "Or last how many days"}
            </label>
            <input
              id="adv-custom-days"
              type="number"
              inputMode="numeric"
              min="1"
              value={customDays}
              onChange={e => setCustomDays(e.target.value)}
              className="w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden"
              placeholder="45"
            />
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
