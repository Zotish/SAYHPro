import { useState, useMemo } from "react";
import { ArrowLeft, Target } from "lucide-react";
import { useApp, cleanProductName, cleanProductNameBn } from "../context/AppContext";

interface TargetProfitProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

export default function TargetProfit({ lang, setScreen, onBack }: TargetProfitProps) {
  const { products, formatTaka } = useApp();
  const isBn = lang === "bn";

  const currentMargin = 10;
  const [targetMargin, setTargetMargin] = useState<number>(15);
  const marginGap = Math.max(0, targetMargin - currentMargin);

  const plans = useMemo(() => {
    const staple = products.find(p => p.stock > 10 && p.sellPrice >= 20) || products[0];
    const bumpPrice = staple ? Math.min(5, Math.max(2, Math.round(staple.sellPrice * 0.04))) : 3;
    const highMargin = products.find(p => p.sellPrice - p.buyPrice >= 8) || products[1] || products[0];
    const slow = products[products.length - 1] || products[0];

    return [
      {
        num: 1,
        title: isBn ? "Ma Boɔ So Kakra (Staple Demand)" : "Selective Price Increase",
        action: isBn
          ? `Sesa ${staple ? cleanProductNameBn(staple.nameBn) : "Item"} boɔ fi ₵${staple?.sellPrice} kɔ ₵${(staple?.sellPrice || 0) + bumpPrice}`
          : `Increase ${staple ? cleanProductName(staple.name) : "Item"} by +₵${bumpPrice} (from ₵${staple?.sellPrice} to ₵${(staple?.sellPrice || 0) + bumpPrice})`,
        rationale: isBn
          ? "Nnoɔma a ɛtɔ ntɛm yi, atɔfoɔ rentoto na mfasoɔ bɛkɔ soro ntɛm."
          : "Essential staple with high loyalty and inelastic demand. Customers accept this small bump without lower sales.",
        impact: `+${formatTaka(bumpPrice * 45)}/mo`,
      },
      {
        num: 2,
        title: isBn ? "Tɔ Dodow Kɛseɛ (High Margin)" : "Scale Purchase Volume",
        action: isBn
          ? `Tɔ ${highMargin ? cleanProductNameBn(highMargin.nameBn) : "Item"} dodoɔ +30% gu akorae`
          : `Increase purchase volume of ${highMargin ? cleanProductName(highMargin.name) : "Item"} by +30%`,
        rationale: isBn
          ? "Mfasoɔ kɛseɛ da so pa ara, nti dodoɔ kɛseɛ de sika kɛseɛ bɛba."
          : "High-margin product that turns over steadily. Reinvesting here maximizes return on invested capital.",
        impact: `+${formatTaka(Math.round((highMargin?.sellPrice || 20) * 15 * 0.25))}/mo`,
      },
      {
        num: 3,
        title: isBn ? "Yi Sika a Akyere Fi Akorae" : "Liquidate Stagnant Stock",
        action: isBn
          ? `Te ${slow ? cleanProductNameBn(slow.nameBn) : "Item"} boɔ so 5% na tɔn ntɛm`
          : `Apply a 5% discount on ${slow ? cleanProductName(slow.name) : "Item"} to accelerate clearance`,
        rationale: isBn
          ? "Sika a asie wɔ akorae nna 30+ bɛsan aba sika kyerɛw mu akɔtɔ nnoɔma a ɛtɔ ntɛm."
          : "Frees up locked capital tied down in slow-moving inventory to immediately reinvest into fast-moving staples.",
        impact: `Frees ~${formatTaka((slow?.buyPrice || 15) * Math.min(10, slow?.stock || 5))}`,
      },
    ];
  }, [products, isBn, formatTaka]);

  const handleBack = () => {
    if (onBack) onBack();
    else setScreen("dashboard");
  };

  return (
    <div className="max-w-3xl mx-auto p-3 sm:p-5 space-y-4 pb-28 lg:pb-12 select-none">
      {/* Header */}
      <div className="flex items-center justify-between bg-white px-3.5 py-3 rounded-2xl border border-nv-200 shadow-2xs">
        <div className="flex items-center gap-3">
          <button
            onClick={handleBack}
            className="w-9 h-9 rounded-full bg-nv-100 hover:bg-nv-200 active:bg-nv-300 flex items-center justify-center text-ink transition-colors cursor-pointer"
            title={isBn ? "San Kɔ Akyi" : "Go Back"}
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h1 className="font-display font-bold text-base text-ink">
              {isBn ? "Mfasoɔ Target Botae (10% → 20%)" : "Target Profit"}
            </h1>
            <p className="text-[11px] text-ink/60">
              {isBn ? "Decisions a ɛbɛma woanya mfasoɔ a wopɛ pɛpɛɛpɛ" : "Strategic pricing and volume actions to reach your profit goal"}
            </p>
          </div>
        </div>
      </div>

      {/* Target Margin Selector */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-nv-200 shadow-2xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-ink block">
              {isBn ? "Paw Wo Mfasoɔ Botae:" : "Select Target Net Margin Goal:"}
            </span>
            <span className="text-[11px] text-ink/60">
              Current: <strong className="text-ink">10%</strong> → Target: <strong className="text-em-700">{targetMargin}%</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {[12, 15, 18, 20].map(pct => (
            <button
              key={pct}
              type="button"
              onClick={() => setTargetMargin(pct)}
              className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center ${
                targetMargin === pct
                  ? "border-em-600 bg-em-700 text-white shadow-xs"
                  : "border-nv-200 bg-nv-50 text-ink hover:bg-nv-100"
              }`}
            >
              {pct}% Profit
            </button>
          ))}
        </div>

        {/* 3 Action Directives */}
        <div className="space-y-2.5 pt-1">
          <span className="text-xs font-bold text-ink uppercase tracking-wider block">
            {isBn ? "Nnoɔma 3 a Ɛbɛma Woanya Saa Mfasoɔ No:" : `3 Actions to Reach Your ${targetMargin}% Target:`}
          </span>

          {plans.map(p => (
            <div
              key={p.num}
              className="p-3.5 sm:p-4 rounded-2xl border border-nv-200 bg-nv-50/50 hover:border-em-300 transition-colors shadow-2xs space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-xs sm:text-sm text-ink flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-em-100 text-em-800 text-[11px] font-extrabold flex items-center justify-center flex-shrink-0">
                    {p.num}
                  </span>
                  {p.title}
                </span>
                <span className="num font-extrabold text-xs text-em-700 bg-em-50 px-2 py-0.5 rounded-full border border-em-200">
                  {p.impact}
                </span>
              </div>

              <p className="text-xs font-semibold text-ink pl-6.5">
                {p.action}
              </p>

              <p className="text-[11px] text-ink/60 pl-6.5 leading-relaxed">
                {p.rationale}
              </p>
            </div>
          ))}
        </div>

        {/* Closing Progress Note */}
        <div className="p-3 bg-white rounded-xl border border-nv-200 text-center text-xs text-ink font-medium">
          Implementing these 3 actions bridges the <strong>+{marginGap}% gap</strong> to hit your <strong>{targetMargin}% net profit goal</strong>.
        </div>
      </div>
    </div>
  );
}
