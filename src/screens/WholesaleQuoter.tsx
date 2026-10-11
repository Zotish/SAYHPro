import { useState, useMemo } from "react";
import { ArrowLeft, Calculator, CheckCircle2, Info, ArrowRight } from "lucide-react";
import { useApp, cleanProductName, cleanProductNameBn } from "../context/AppContext";
import { toast } from "../components/Toast";
import { calculateSalePriceAdvisory } from "../utils/erpCalculations";

interface WholesaleQuoterProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

export default function WholesaleQuoter({ lang, setScreen, onBack }: WholesaleQuoterProps) {
  const { products, updateProduct, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [selectedProductId, setSelectedProductId] = useState<number>(products[0]?.id ?? 1);
  const selectedProduct = useMemo(
    () => products.find(p => p.id === selectedProductId) || products[0],
    [products, selectedProductId]
  );

  const [customPrevCost, setCustomPrevCost] = useState<number | "">("");
  const [customPrevSell, setCustomPrevSell] = useState<number | "">("");
  const [newCostInput, setNewCostInput] = useState<number | "">("");
  const [targetMarginInput, setTargetMarginInput] = useState<number | "">("");

  const prevCost = customPrevCost !== "" ? Number(customPrevCost) : (selectedProduct?.buyPrice ?? 15);
  const prevSell = customPrevSell !== "" ? Number(customPrevSell) : (selectedProduct?.sellPrice ?? 20);
  const newCost = newCostInput !== "" ? Number(newCostInput) : (prevCost > 0 ? Math.round(prevCost * 1.13) : 17);
  const targetMargin = targetMarginInput !== "" ? Number(targetMarginInput) : undefined;

  const advisory = useMemo(() => {
    return calculateSalePriceAdvisory({
      previousCost: prevCost,
      previousSellingPrice: prevSell,
      newCost,
      targetMarginPct: targetMargin,
    });
  }, [prevCost, prevSell, newCost, targetMargin]);

  const handleApplyPrice = (targetPrice: number) => {
    if (selectedProduct) {
      updateProduct(selectedProduct.id, {
        sellPrice: Math.round(targetPrice * 100) / 100,
        buyPrice: newCost,
      });
      toast({
        type: "success",
        title: isBn ? "Boɔ Foforɔ Akora" : "Price Updated Successfully",
        message: `${cleanProductName(selectedProduct.name)}: Sell ₵${targetPrice.toFixed(2)} (Cost: ₵${newCost.toFixed(2)})`,
      });
    }
  };

  const handleBack = () => {
    if (onBack) onBack();
    else setScreen("products");
  };

  return (
    <div className="max-w-3xl mx-auto p-3 sm:p-5 space-y-4 pb-28 lg:pb-12 select-none">
      {/* Header */}
      <div className="flex items-center justify-between bg-white px-4 py-3 rounded-2xl border border-nv-200 shadow-2xs">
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
              {isBn ? "Tɔn Boɔ Afotufoɔ (Sale Price Advisory)" : "Sale Price Advisory"}
            </h1>
            <p className="text-[11px] text-ink/60">
              {isBn ? "Sɛ holesela boɔ sesa a, sesa wo tɔn boɔ na wo mfasoɔ anyera" : "Calculate required selling price when purchase cost changes to preserve your profit margin"}
            </p>
          </div>
        </div>
      </div>

      {/* Main Advisory Calculation Card */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-nv-200 shadow-2xs space-y-4">
        {/* Product Picker */}
        <div>
          <label className="text-xs font-bold text-ink block mb-1.5">
            Select Product:
          </label>
          <select
            value={selectedProductId}
            onChange={e => {
              const id = Number(e.target.value);
              setSelectedProductId(id);
              const p = products.find(x => x.id === id);
              if (p) {
                setCustomPrevCost(p.buyPrice);
                setCustomPrevSell(p.sellPrice);
                setNewCostInput(Math.round(p.buyPrice * 1.15));
              }
            }}
            className="w-full py-2.5 px-3 bg-nv-50 border border-nv-200 rounded-xl text-xs sm:text-sm text-ink font-semibold focus:border-em-600 focus:outline-hidden"
          >
            {products.map(p => (
              <option key={p.id} value={p.id}>
                {cleanProductName(p.name)} (Current Cost: ₵{p.buyPrice} | Sell: ₵{p.sellPrice})
              </option>
            ))}
          </select>
        </div>

        {/* Essential Input Fields Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-xs font-semibold text-ink block mb-1">
              Previous Cost (₵):
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={prevCost}
              onChange={e => setCustomPrevCost(Number(e.target.value))}
              className="num w-full py-2 px-3 bg-nv-50 border border-nv-200 rounded-xl text-xs font-bold text-ink focus:border-em-600 focus:outline-hidden"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-ink block mb-1">
              Previous Selling Price (₵):
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={prevSell}
              onChange={e => setCustomPrevSell(Number(e.target.value))}
              className="num w-full py-2 px-3 bg-nv-50 border border-nv-200 rounded-xl text-xs font-bold text-ink focus:border-em-600 focus:outline-hidden"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-ink block mb-1">
              New Purchase Cost (₵) *:
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={newCost}
              onChange={e => setNewCostInput(Number(e.target.value))}
              className="num w-full py-2 px-3 bg-em-50/50 border border-em-300 rounded-xl text-xs font-bold text-ink focus:border-em-600 focus:outline-hidden"
            />
          </div>
        </div>

        {/* Optional Target Margin Input */}
        <div className="p-3 bg-nv-50 rounded-xl border border-nv-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div>
            <span className="font-bold text-ink block">Specify Desired Target Margin (Optional):</span>
            <span className="text-[11px] text-ink/60">
              Current previous margin is {tNum(advisory.previousMarginPct)}%.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="1"
              max="99"
              value={targetMarginInput}
              onChange={e => setTargetMarginInput(e.target.value === "" ? "" : Number(e.target.value))}
              placeholder="e.g. 20"
              className="w-20 px-2 py-1.5 bg-white border border-nv-200 rounded-lg text-ink font-bold text-right"
            />
            <span className="font-bold text-ink">%</span>
          </div>
        </div>

        {/* Essential Numerical Presentation */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
          <div className="p-3 bg-nv-50 rounded-xl border border-nv-200 text-center">
            <span className="text-[11px] text-ink/60 font-medium block">Previous Cost</span>
            <span className="num font-bold text-sm text-ink">{formatTaka(advisory.previousCost)}</span>
          </div>

          <div className="p-3 bg-nv-50 rounded-xl border border-nv-200 text-center">
            <span className="text-[11px] text-ink/60 font-medium block">Previous Sell Price</span>
            <span className="num font-bold text-sm text-ink">{formatTaka(advisory.previousSellingPrice)}</span>
          </div>

          <div className="p-3 bg-nv-50 rounded-xl border border-nv-200 text-center">
            <span className="text-[11px] text-ink/60 font-medium block">Previous Margin</span>
            <span className="num font-bold text-sm text-ink">{tNum(advisory.previousMarginPct)}%</span>
            <span className="text-[9px] text-ink/40 block">Markup: {tNum(advisory.previousMarkupPct)}%</span>
          </div>

          <div className="p-3 bg-em-50 rounded-xl border border-em-200 text-center">
            <span className="text-[11px] text-em-800 font-bold block">New Cost</span>
            <span className="num font-bold text-sm text-em-900">{formatTaka(advisory.newCost)}</span>
          </div>
        </div>

        {/* Recommended Selling Price Card */}
        <div className="p-4 rounded-2xl bg-gradient-to-r from-em-50 via-white to-em-50 border border-em-200 shadow-2xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-extrabold text-em-900 block">
                Recommended Selling Price (Maintain {tNum(advisory.previousMarginPct)}% Margin)
              </span>
              <p className="text-[11px] text-ink/60">
                Formula: New Cost ÷ (1 - Margin Rate) = {formatTaka(advisory.newCost)} ÷ {(1 - advisory.previousMarginPct / 100).toFixed(2)}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="num font-extrabold text-2xl text-em-700">
                {formatTaka(advisory.recommendedSellingPrice)}
              </span>
              <button
                onClick={() => handleApplyPrice(advisory.recommendedSellingPrice)}
                className="px-3.5 py-2 bg-em-600 hover:bg-em-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer transition-colors"
              >
                Apply Price
              </button>
            </div>
          </div>

          {/* Target Margin Option Result if set */}
          {advisory.targetMarginSellingPrice !== null && (
            <div className="pt-2 border-t border-em-200/60 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-ink">
                  Target {tNum(advisory.targetMarginPct)}% Margin Selling Price:
                </span>
                <span className="text-[11px] text-ink/60 block">
                  New Cost ÷ (1 - {tNum(advisory.targetMarginPct)}%)
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="num font-bold text-lg text-ink">
                  {formatTaka(advisory.targetMarginSellingPrice)}
                </span>
                <button
                  onClick={() => handleApplyPrice(advisory.targetMarginSellingPrice!)}
                  className="px-3 py-1.5 bg-nv-100 hover:bg-nv-200 text-ink rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Apply Target
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Note on Margin vs Markup distinction */}
        <div className="flex items-start gap-2 p-3 bg-nv-50 rounded-xl border border-nv-200/80 text-[11px] text-ink/70">
          <Info size={15} className="flex-shrink-0 text-nv-500 mt-0.5" />
          <div>
            <strong>Margin vs Markup Distinction:</strong> Profit Margin is calculated as (Price - Cost) ÷ Price.
            Markup is calculated as (Price - Cost) ÷ Cost. Using the margin-preserving formula protects your net profitability.
          </div>
        </div>
      </div>
    </div>
  );
}
