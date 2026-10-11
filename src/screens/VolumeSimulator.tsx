import { useState, useMemo } from "react";
import { ArrowLeft, Sliders, AlertCircle, TrendingUp, Info } from "lucide-react";
import { useApp, cleanProductName, cleanProductNameBn } from "../context/AppContext";
import { calculateVolumePrediction } from "../utils/erpCalculations";

interface VolumeSimulatorProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

export default function VolumeSimulator({ lang, setScreen, onBack }: VolumeSimulatorProps) {
  const { products, sales, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [productId, setProductId] = useState<number>(products[0]?.id ?? 1);
  const selectedProduct = useMemo(
    () => products.find(p => p.id === productId) || products[0],
    [products, productId]
  );

  const [customCost, setCustomCost] = useState<number | "">("");
  const [customSellPrice, setCustomSellPrice] = useState<number | "">("");

  // 3 Comparison quantities (e.g. 2 vs 5 vs 10 cartons)
  const [qtyA, setQtyA] = useState<number>(2);
  const [qtyB, setQtyB] = useState<number>(5);
  const [qtyC, setQtyC] = useState<number>(10);

  const unitCost = customCost !== "" ? Number(customCost) : (selectedProduct?.buyPrice ?? 120);
  const sellingPrice = customSellPrice !== "" ? Number(customSellPrice) : (selectedProduct?.sellPrice ?? 150);

  // Calculate historical sales for this product across existing sales
  const { historicalUnitsSold, historyDaysObserved } = useMemo(() => {
    if (!selectedProduct) return { historicalUnitsSold: 0, historyDaysObserved: 30 };
    const sold = sales.reduce((sum, s) => {
      const match = s.items.find(i => i.name.toLowerCase() === selectedProduct.name.toLowerCase());
      return sum + (match ? match.qty : 0);
    }, 0);
    return { historicalUnitsSold: sold, historyDaysObserved: 30 };
  }, [selectedProduct, sales]);

  const scenarioA = useMemo(() => {
    return calculateVolumePrediction({
      quantity: qtyA,
      unitCost,
      expectedSellingPrice: sellingPrice,
      historicalUnitsSold,
      historyDaysObserved,
    });
  }, [qtyA, unitCost, sellingPrice, historicalUnitsSold, historyDaysObserved]);

  const scenarioB = useMemo(() => {
    return calculateVolumePrediction({
      quantity: qtyB,
      unitCost,
      expectedSellingPrice: sellingPrice,
      historicalUnitsSold,
      historyDaysObserved,
    });
  }, [qtyB, unitCost, sellingPrice, historicalUnitsSold, historyDaysObserved]);

  const scenarioC = useMemo(() => {
    return calculateVolumePrediction({
      quantity: qtyC,
      unitCost,
      expectedSellingPrice: sellingPrice,
      historicalUnitsSold,
      historyDaysObserved,
    });
  }, [qtyC, unitCost, sellingPrice, historicalUnitsSold, historyDaysObserved]);

  const handleBack = () => {
    if (onBack) onBack();
    else setScreen("inventory");
  };

  const renderScenarioCard = (label: string, scenario: typeof scenarioA, setQty: (n: number) => void) => {
    return (
      <div className="bg-white rounded-2xl border border-nv-200 p-4 shadow-2xs space-y-3 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between pb-2 border-b border-nv-100">
            <span className="text-xs font-bold text-ink uppercase tracking-wider">{label}</span>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-ink/60 font-semibold">Qty:</span>
              <input
                type="number"
                min="1"
                value={scenario.quantity}
                onChange={e => setQty(Math.max(1, Number(e.target.value)))}
                className="w-16 px-2 py-0.5 bg-nv-50 border border-nv-200 rounded-lg text-ink font-bold text-right text-xs"
              />
            </div>
          </div>

          <div className="space-y-2 pt-2 text-xs">
            <div className="flex justify-between items-baseline">
              <span className="text-ink/60">Total Investment:</span>
              <span className="num font-bold text-ink">{formatTaka(scenario.totalInvestment)}</span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-ink/60">Expected Revenue:</span>
              <span className="num font-bold text-ink">{formatTaka(scenario.expectedRevenue)}</span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-ink/60">Expected Gross Profit:</span>
              <span className="num font-bold text-em-700">+{formatTaka(scenario.expectedGrossProfit)}</span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-ink/60">Expected Margin:</span>
              <span className="num font-extrabold text-ink">{tNum(scenario.expectedMarginPct)}%</span>
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-nv-100 text-[11px] space-y-1">
          {scenario.hasEnoughHistory ? (
            <>
              <div className="flex justify-between text-ink/70">
                <span>Historical Sales Rate:</span>
                <span className="font-semibold text-ink">{tNum(scenario.historicalSalesRatePerDay)} /day</span>
              </div>
              <div className="flex justify-between text-ink font-semibold">
                <span>Estimated Sell-Through:</span>
                <span className="text-em-700">~{tNum(scenario.estimatedSellThroughDays)} days</span>
              </div>
              <p className="text-[10px] text-ink/40 italic pt-0.5">Projected based on previous sales.</p>
            </>
          ) : (
            <div className="p-2 bg-amber-50/60 rounded-xl border border-amber-200/60 text-amber-900 text-[11px] space-y-0.5">
              <span className="font-semibold block">Notice</span>
              <p className="text-[10px] text-amber-800">Not enough sales history for a reliable estimate.</p>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-4xl mx-auto p-3 sm:p-5 space-y-4 pb-28 lg:pb-12 select-none">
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
              {isBn ? "Dodow a Wotɔ Ho Nhwehwɛmu (Stock Volume Prediction)" : "Stock Volume Prediction"}
            </h1>
            <p className="text-[11px] text-ink/60">
              {isBn ? "Hwɛ sika ne mfasoɔ ansa na woatɔ nnoɔma afi holesela" : "Estimate investment, revenue, margin and sell-through duration before ordering"}
            </p>
          </div>
        </div>
      </div>

      {/* Input Parameters Box */}
      <div className="bg-white p-4 rounded-2xl border border-nv-200 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Product Selector */}
          <div>
            <label className="text-xs font-bold text-ink block mb-1">
              Select Product:
            </label>
            <select
              value={productId}
              onChange={e => {
                setProductId(Number(e.target.value));
                setCustomCost("");
                setCustomSellPrice("");
              }}
              className="w-full py-2 px-3 bg-nv-50 border border-nv-200 rounded-xl text-xs text-ink font-semibold focus:border-em-600 focus:outline-hidden"
            >
              {products.map(p => (
                <option key={p.id} value={p.id}>
                  {cleanProductName(p.name)} ({p.unit})
                </option>
              ))}
            </select>
          </div>

          {/* Unit Cost Input */}
          <div>
            <label className="text-xs font-bold text-ink block mb-1">
              Purchase Cost (₵ per {selectedProduct?.unit || "unit"}):
            </label>
            <input
              type="number"
              min="0"
              value={unitCost}
              onChange={e => setCustomCost(Number(e.target.value))}
              placeholder="120"
              className="num w-full py-2 px-3 bg-nv-50 border border-nv-200 rounded-xl text-xs text-ink font-semibold focus:border-em-600 focus:outline-hidden"
            />
          </div>

          {/* Selling Price Input */}
          <div>
            <label className="text-xs font-bold text-ink block mb-1">
              Expected Selling Price (₵):
            </label>
            <input
              type="number"
              min="0"
              value={sellingPrice}
              onChange={e => setCustomSellPrice(Number(e.target.value))}
              placeholder="150"
              className="num w-full py-2 px-3 bg-nv-50 border border-nv-200 rounded-xl text-xs text-ink font-semibold focus:border-em-600 focus:outline-hidden"
            />
          </div>
        </div>

        {/* Clear Notice / Disclaimer */}
        <div className="flex items-center gap-2 p-2.5 bg-nv-50 rounded-xl border border-nv-200/80 text-[11px] text-ink/70">
          <Info size={15} className="flex-shrink-0 text-nv-500" />
          <span>
            Predictions are <strong>projected estimates</strong> based on previous sales history. Results are not guaranteed.
          </span>
        </div>
      </div>

      {/* 3 Quantity Comparison Cards (e.g. 2 cartons vs 5 cartons vs 10 cartons) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {renderScenarioCard("Option A (Small)", scenarioA, setQtyA)}
        {renderScenarioCard("Option B (Standard)", scenarioB, setQtyB)}
        {renderScenarioCard("Option C (Bulk)", scenarioC, setQtyC)}
      </div>
    </div>
  );
}
