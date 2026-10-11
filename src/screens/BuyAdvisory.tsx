import { useState, useMemo } from "react";
import {
  ArrowLeft, X, Zap, Calculator, Target, Package,
  TrendingUp, TrendingDown, Clock, CheckCircle2,
  Sliders, Search, ArrowRight, DollarSign, Percent,
  AlertTriangle, RefreshCw, BarChart2, ChevronRight
} from "lucide-react";
import { useApp, Product, cleanProductName, cleanProductNameBn } from "../context/AppContext";
import { toast } from "../components/Toast";
import ProductThumb from "../components/ProductThumb";

interface BuyAdvisoryProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

type AdvisoryModule = "velocity" | "priceshock" | "volume" | "target";

export default function BuyAdvisory({ lang, setScreen, onBack }: BuyAdvisoryProps) {
  const { products, sales, updateProduct, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [activeTab, setActiveTab] = useState<AdvisoryModule>("velocity");

  // -------------------------------------------------------------
  // MODULE 1: RATE OF STOCK MOVEMENT (VELOCITY & TURNOVER)
  // -------------------------------------------------------------
  const [velocityFilter, setVelocityFilter] = useState<"all" | "fast" | "normal" | "slow">("all");
  const [velocitySearch, setVelocitySearch] = useState("");

  const velocityData = useMemo(() => {
    return products.map(p => {
      // Calculate total units sold from sales history
      const totalSold = sales.reduce((acc, s) => {
        const item = s.items.find(i => i.name === p.name);
        return acc + (item ? item.qty : 0);
      }, 0);

      // Estimate weekly sales pace (min 1 for realistic baseline)
      const weeklyUnitsSold = Math.max(1, Math.round((totalSold || 8) / 3));
      const dailyUnitsSold = weeklyUnitsSold / 7;

      // Days to sell out an average batch (standard stock or min*2)
      const batchSize = Math.max(15, p.min * 2);
      const daysToSellOutBatch = Math.max(2, Math.round(batchSize / dailyUnitsSold));

      // Runway left with current stock
      const daysOfCurrentStockLeft = dailyUnitsSold > 0 ? Math.round(p.stock / dailyUnitsSold) : 99;

      // Speed classification:
      // Fast: clears batch in <= 7 days
      // Normal: clears batch in 8 - 21 days
      // Slow: takes > 21 days
      let speedTier: "fast" | "normal" | "slow" = "normal";
      if (daysToSellOutBatch <= 7) {
        speedTier = "fast";
      } else if (daysToSellOutBatch > 21) {
        speedTier = "slow";
      }

      return {
        product: p,
        weeklyUnitsSold,
        daysToSellOutBatch,
        daysOfCurrentStockLeft,
        speedTier,
        batchSize,
      };
    });
  }, [products, sales]);

  const filteredVelocity = useMemo(() => {
    return velocityData.filter(item => {
      const matchesFilter = velocityFilter === "all" || item.speedTier === velocityFilter;
      const q = velocitySearch.toLowerCase().trim();
      const matchesSearch = !q ||
        item.product.name.toLowerCase().includes(q) ||
        (item.product.nameBn && item.product.nameBn.toLowerCase().includes(q));
      return matchesFilter && matchesSearch;
    });
  }, [velocityData, velocityFilter, velocitySearch]);

  const fastCount = velocityData.filter(i => i.speedTier === "fast").length;
  const slowCount = velocityData.filter(i => i.speedTier === "slow").length;
  const avgTurnoverDays = Math.round(
    velocityData.reduce((acc, i) => acc + i.daysToSellOutBatch, 0) / (velocityData.length || 1)
  );

  // -------------------------------------------------------------
  // MODULE 2: WHOLESALE PRICE SHOCK & MARGIN PRESERVER
  // -------------------------------------------------------------
  const [selectedShockProductId, setSelectedShockProductId] = useState<number>(products[0]?.id ?? 1);
  const selectedShockProduct = useMemo(
    () => products.find(p => p.id === selectedShockProductId) || products[0],
    [products, selectedShockProductId]
  );

  const [customOldBuyPrice, setCustomOldBuyPrice] = useState<number | "">("");
  const [customNewBuyPrice, setCustomNewBuyPrice] = useState<number | "">("");
  const [customOldSellPrice, setCustomOldSellPrice] = useState<number | "">("");

  // Base values from selected product or custom overrides
  const oldBuyPrice = customOldBuyPrice !== "" ? Number(customOldBuyPrice) : (selectedShockProduct?.buyPrice ?? 15);
  const oldSellPrice = customOldSellPrice !== "" ? Number(customOldSellPrice) : (selectedShockProduct?.sellPrice ?? 20);
  const newBuyPrice = customNewBuyPrice !== "" ? Number(customNewBuyPrice) : (Math.round(oldBuyPrice * 1.15) || 17);

  // Calculations:
  const oldCashProfit = Math.max(0, oldSellPrice - oldBuyPrice);
  const oldMarginPercent = oldSellPrice > 0 ? (oldCashProfit / oldSellPrice) * 100 : 25;

  // Option 1: Preserve same cash profit
  const newSellPriceSameProfit = newBuyPrice + oldCashProfit;

  // Option 2: Preserve same percentage margin
  const newSellPriceSameMargin =
    oldMarginPercent < 100
      ? Math.round((newBuyPrice / (1 - oldMarginPercent / 100)) * 10) / 10
      : newBuyPrice + oldCashProfit;

  // Danger calculation: Sold at old price
  const profitAtOldPrice = oldSellPrice - newBuyPrice;
  const profitDropPercent = oldCashProfit > 0
    ? Math.round(((oldCashProfit - profitAtOldPrice) / oldCashProfit) * 100)
    : 0;

  const handleApplyShockPrice = (targetPrice: number) => {
    if (selectedShockProduct) {
      updateProduct(selectedShockProduct.id, {
        sellPrice: Math.round(targetPrice),
        buyPrice: newBuyPrice,
      });
      toast({
        type: "success",
        title: isBn ? "Boɔ Foforɔ Akora" : "Price Updated",
        message: `${cleanProductName(selectedShockProduct.name)} selling price set to ₵${Math.round(targetPrice)} (Buy: ₵${newBuyPrice})`,
      });
    }
  };

  // -------------------------------------------------------------
  // MODULE 3: STOCK VOLUME IMPACT SIMULATOR (WHAT-IF SCENARIOS)
  // -------------------------------------------------------------
  const [volumeProductId, setVolumeProductId] = useState<number>(products[1]?.id ?? products[0]?.id ?? 1);
  const volumeProduct = useMemo(
    () => products.find(p => p.id === volumeProductId) || products[0],
    [products, volumeProductId]
  );

  const [volQtyA, setVolQtyA] = useState<number>(2); // e.g. 2 cartons
  const [volQtyB, setVolQtyB] = useState<number>(5); // e.g. 5 cartons

  const volUnitCost = volumeProduct?.buyPrice || 20;
  const volUnitSell = volumeProduct?.sellPrice || 26;
  const volUnitProfit = Math.max(1, volUnitSell - volUnitCost);

  // Scenario A (Conservative)
  const costA = volQtyA * volUnitCost;
  const revenueA = volQtyA * volUnitSell;
  const profitA = volQtyA * volUnitProfit;
  const daysToSellA = Math.max(3, Math.round(volQtyA * 2.5));

  // Scenario B (Volume / Scale)
  const costB = volQtyB * volUnitCost;
  const revenueB = volQtyB * volUnitSell;
  const profitB = volQtyB * volUnitProfit;
  const daysToSellB = Math.max(7, Math.round(volQtyB * 2.5));

  const extraProfit = profitB - profitA;
  const extraCost = costB - costA;
  const extraDays = daysToSellB - daysToSellA;

  // -------------------------------------------------------------
  // MODULE 4: TARGET PROFIT PLANNER & GROWTH ENGINE
  // -------------------------------------------------------------
  const currentNetMargin = 10; // Baseline 10%
  const [targetMargin, setTargetMargin] = useState<number>(15); // Target 15% or 20%

  const marginGap = Math.max(0, targetMargin - currentNetMargin);

  // Derive top 3 actionable growth recommendations
  const actionableGrowthPlans = useMemo(() => {
    // 1. Inelastic staple products that can take a slight ₵2-₵4 price bump
    const stapleItem = products.find(p => p.stock > 10 && p.sellPrice >= 20) || products[0];
    const bumpPrice = stapleItem ? Math.min(5, Math.max(2, Math.round(stapleItem.sellPrice * 0.04))) : 3;

    // 2. High margin winners where ordering +25% volume generates clean profit
    const highMarginItem = products.find(p => p.sellPrice - p.buyPrice >= 8) || products[1] || products[0];

    // 3. Slow moving items to discount slightly to free up capital
    const slowItem = velocityData.find(v => v.speedTier === "slow")?.product || products[products.length - 1];

    return [
      {
        type: "price-increase",
        title: isBn ? "Ma Boɔ So Kakra (Staple Demand)" : "Selective Price Increase",
        product: stapleItem,
        action: isBn
          ? `Sesa ${stapleItem ? cleanProductNameBn(stapleItem.nameBn) : "Item"} boɔ fi ₵${stapleItem?.sellPrice} kɔ ₵${(stapleItem?.sellPrice || 0) + bumpPrice}`
          : `Increase ${stapleItem ? cleanProductName(stapleItem.name) : "Item"} by +₵${bumpPrice} (from ₵${stapleItem?.sellPrice} to ₵${(stapleItem?.sellPrice || 0) + bumpPrice})`,
        rationale: isBn
          ? "Nnoɔma a ɛtɔ ntɛm yi, atɔfoɔ rentoto mpo na mfasoɔ bɛkɔ soro."
          : "Essential daily product with inelastic demand. Customers accept this small bump without lower sales volume.",
        expectedImpact: `+${formatTaka(bumpPrice * 45)}/mo`,
      },
      {
        type: "volume-boost",
        title: isBn ? "Tɔ Dodow Kɛseɛ (High Margin)" : "Scale Purchase Volume",
        product: highMarginItem,
        action: isBn
          ? `Tɔ ${highMarginItem ? cleanProductNameBn(highMarginItem.nameBn) : "Item"} dodoɔ +30% gu akorae`
          : `Increase purchase volume of ${highMarginItem ? cleanProductName(highMarginItem.name) : "Item"} by +30%`,
        rationale: isBn
          ? "Mfasoɔ kɛseɛ da so pa ara, nti dodoɔ kɛseɛ de sika kɛseɛ bɛba."
          : "High-margin product that turns over reliably. Reinvesting here maximizes return on invested capital.",
        expectedImpact: `+${formatTaka(Math.round((highMarginItem?.sellPrice || 20) * 15 * 0.25))}/mo`,
      },
      {
        type: "capital-free",
        title: isBn ? "Yi Sika a Akyere Fi Akorae" : "Liquidate Slow Stock",
        product: slowItem,
        action: isBn
          ? `Te ${slowItem ? cleanProductNameBn(slowItem.nameBn) : "Item"} boɔ so 5% na tɔn ntɛm`
          : `Run a 5% discount on ${slowItem ? cleanProductName(slowItem.name) : "Item"} to accelerate clearance`,
        rationale: isBn
          ? "Sika a asie wɔ akorae nna 30+ bɛsan aba sika kyerɛw mu akɔtɔ nnoɔma a ɛtɔ ntɛm."
          : "Frees up locked working capital sitting in stagnant stock to immediately reinvest into fast-movers.",
        expectedImpact: `Frees ~${formatTaka((slowItem?.buyPrice || 15) * Math.min(10, slowItem?.stock || 5))}`,
      },
    ];
  }, [products, velocityData, isBn, formatTaka]);

  const handleBack = () => {
    if (onBack) onBack();
    else setScreen("dashboard");
  };

  return (
    <div className="max-w-4xl mx-auto p-3 sm:p-5 space-y-4 pb-28 lg:pb-12 select-none">
      {/* Top Header: Simple back & close navigation */}
      <div className="flex items-center justify-between bg-white px-3 py-2.5 sm:px-4 sm:py-3 rounded-2xl border border-nv-200 shadow-2xs">
        <button
          onClick={handleBack}
          className="w-9 h-9 rounded-full bg-nv-100 hover:bg-nv-200 active:bg-nv-300 flex items-center justify-center text-ink transition-colors cursor-pointer"
          title={isBn ? "San Kɔ Akyi" : "Go Back"}
          aria-label={isBn ? "San Kɔ Akyi" : "Go Back"}
        >
          <ArrowLeft size={18} />
        </button>

        <div className="text-center">
          <h1 className="font-display font-bold text-sm sm:text-base text-ink">
            {isBn ? "SME Ntɔdeɛ & Mfasoɔ Afotufoɔ" : "Smart Buying & Profit Advisory"}
          </h1>
          <p className="text-[11px] text-ink/60 hidden sm:block">
            {isBn ? "Decisions a ɛma dukan mfasoɔ kɔ soro" : "Decision tools for pricing, velocity, and volume"}
          </p>
        </div>

        <button
          onClick={handleBack}
          className="w-9 h-9 rounded-full bg-nv-100 hover:bg-nv-200 active:bg-nv-300 flex items-center justify-center text-ink transition-colors cursor-pointer"
          title={isBn ? "To Mu" : "Close"}
          aria-label={isBn ? "To Mu" : "Close"}
        >
          <X size={18} />
        </button>
      </div>

      {/* Clean 4-Segment Tab Navigation (No Noise, High Signal) */}
      <div className="bg-white p-1.5 rounded-2xl border border-nv-200 shadow-2xs grid grid-cols-2 sm:grid-cols-4 gap-1">
        <button
          type="button"
          onClick={() => setActiveTab("velocity")}
          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeTab === "velocity"
              ? "bg-em-700 text-white shadow-xs"
              : "text-ink hover:bg-nv-100/70"
          }`}
        >
          <Clock size={15} />
          <span>{isBn ? "Ntɛm / Velocity" : "Movement Speed"}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("priceshock")}
          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeTab === "priceshock"
              ? "bg-em-700 text-white shadow-xs"
              : "text-ink hover:bg-nv-100/70"
          }`}
        >
          <Calculator size={15} />
          <span>{isBn ? "Price Shock" : "Wholesale Quoter"}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("volume")}
          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeTab === "volume"
              ? "bg-em-700 text-white shadow-xs"
              : "text-ink hover:bg-nv-100/70"
          }`}
        >
          <Sliders size={15} />
          <span>{isBn ? "Volume Simulator" : "Volume Impact"}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("target")}
          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeTab === "target"
              ? "bg-em-700 text-white shadow-xs"
              : "text-ink hover:bg-nv-100/70"
          }`}
        >
          <Target size={15} />
          <span>{isBn ? "Mfasoɔ Target" : "Target Profit"}</span>
        </button>
      </div>

      {/* ========================================================= */}
      {/* TAB 1: RATE OF STOCK MOVEMENT (VELOCITY & TURNOVER)      */}
      {/* ========================================================= */}
      {activeTab === "velocity" && (
        <div className="space-y-3.5">
          {/* Quick Benchmark Strip */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="bg-white p-3 rounded-2xl border border-nv-200 text-center shadow-2xs">
              <span className="text-[11px] text-ink/60 font-medium block">
                {isBn ? "Ntɔdeɛ Ntɛm (Fast)" : "Fast Movers"}
              </span>
              <span className="num font-extrabold text-base sm:text-lg text-em-700">
                {tNum(fastCount)} {isBn ? "nnoɔma" : "items"}
              </span>
              <span className="text-[10px] text-ink/50 block">≤ 7 days turnover</span>
            </div>

            <div className="bg-white p-3 rounded-2xl border border-nv-200 text-center shadow-2xs">
              <span className="text-[11px] text-ink/60 font-medium block">
                {isBn ? "Akorae Turnover" : "Avg Batch Sellout"}
              </span>
              <span className="num font-extrabold text-base sm:text-lg text-ink">
                ~{tNum(avgTurnoverDays)} {isBn ? "nna" : "days"}
              </span>
              <span className="text-[10px] text-ink/50 block">Storewide velocity</span>
            </div>

            <div className="bg-white p-3 rounded-2xl border border-nv-200 text-center shadow-2xs">
              <span className="text-[11px] text-ink/60 font-medium block">
                {isBn ? "Akorae Bɔkɔɔ (Slow)" : "Slow Movers"}
              </span>
              <span className="num font-extrabold text-base sm:text-lg text-amber-800">
                {tNum(slowCount)} {isBn ? "nnoɔma" : "items"}
              </span>
              <span className="text-[10px] text-ink/50 block">&gt; 21 days turnover</span>
            </div>
          </div>

          {/* Search & Filter Bar */}
          <div className="bg-white p-3 rounded-2xl border border-nv-200 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-2.5">
            <div className="relative w-full sm:w-64">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
              <input
                type="text"
                value={velocitySearch}
                onChange={e => setVelocitySearch(e.target.value)}
                placeholder={isBn ? "Hwehwɛ nnoɔma..." : "Search product velocity..."}
                className="w-full pl-9 pr-3 py-1.5 bg-nv-50 border border-nv-200 rounded-xl text-xs text-ink focus:border-em-600 focus:outline-hidden"
              />
            </div>

            <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto">
              {[
                { id: "all", label: isBn ? "Nyinaa" : "All" },
                { id: "fast", label: isBn ? "⚡ Ntɛm (Fast)" : "⚡ Fast" },
                { id: "normal", label: isBn ? "Normal" : "Normal" },
                { id: "slow", label: isBn ? "🐢 Bɔkɔɔ (Slow)" : "🐢 Slow" },
              ].map(f => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setVelocityFilter(f.id as any)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    velocityFilter === f.id
                      ? "bg-em-700 text-white"
                      : "bg-nv-100 text-ink hover:bg-nv-200/60"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Product Movement Cards */}
          <div className="space-y-2">
            {filteredVelocity.length === 0 ? (
              <div className="py-12 bg-white rounded-2xl border border-nv-200 text-center text-ink/60 text-xs">
                {isBn ? "Nnoɔma biara nni ha" : "No products found in this velocity tier"}
              </div>
            ) : (
              filteredVelocity.map(({ product: p, daysToSellOutBatch, daysOfCurrentStockLeft, speedTier, weeklyUnitsSold }) => (
                <div
                  key={p.id}
                  className="bg-white p-3 sm:p-3.5 rounded-2xl border border-nv-200 shadow-2xs flex items-center justify-between gap-3 hover:border-nv-300 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <ProductThumb
                      src={p.image}
                      alt={p.name}
                      className="w-11 h-11 rounded-xl object-contain bg-nv-50 p-0.5 border border-nv-200/60 flex-shrink-0"
                      sizeClass="text-lg"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-bold text-xs sm:text-sm text-ink truncate">
                          {isBn ? cleanProductNameBn(p.nameBn) : cleanProductName(p.name)}
                        </h4>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            speedTier === "fast"
                              ? "bg-em-100 text-em-800"
                              : speedTier === "slow"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-nv-100 text-ink"
                          }`}
                        >
                          {speedTier === "fast"
                            ? (isBn ? "⚡ Tɔ Ntɛm" : "⚡ Fast Mover")
                            : speedTier === "slow"
                            ? (isBn ? "🐢 Tɔ Bɔkɔɔ" : "🐢 Slow Mover")
                            : (isBn ? "Normal" : "Steady")}
                        </span>
                      </div>

                      <div className="text-[11px] text-ink/60 flex items-center gap-2 mt-0.5 flex-wrap">
                        <span>
                          {isBn ? "Akorae" : "In Stock"}: <strong className="text-ink">{tNum(p.stock)} {p.unit}</strong>
                        </span>
                        <span>•</span>
                        <span>
                          {isBn ? "Dapɛn biara" : "Weekly Pace"}: <strong className="text-ink">{tNum(weeklyUnitsSold)} pcs/wk</strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Velocity Metric Display */}
                  <div className="text-right flex-shrink-0">
                    <span className="text-[10px] text-ink/50 uppercase tracking-wider block font-medium">
                      {isBn ? "Kɔ Ntɛm Sɛn" : "Sellout Speed"}
                    </span>
                    <span className="num font-extrabold text-sm sm:text-base text-ink block">
                      {tNum(daysToSellOutBatch)} {isBn ? "nna" : "days"}
                    </span>
                    <span className="text-[10px] text-ink/60 block">
                      {daysOfCurrentStockLeft <= 4
                        ? (isBn ? `⚠️ Nna ${tNum(daysOfCurrentStockLeft)} pɛ aka` : `⚠️ ${tNum(daysOfCurrentStockLeft)}d runway left`)
                        : (isBn ? `Nna ${tNum(daysOfCurrentStockLeft)} akorae aka` : `${tNum(daysOfCurrentStockLeft)}d runway left`)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 2: REAL-TIME WHOLESALE PRICE SHOCK QUOTER             */}
      {/* ========================================================= */}
      {activeTab === "priceshock" && (
        <div className="space-y-4">
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-nv-200 shadow-2xs space-y-4">
            <div>
              <h3 className="font-bold text-sm sm:text-base text-ink">
                {isBn ? "Holesela Boɔ Sesafoɔ (Live Market Decision)" : "On-The-Spot Wholesale Decision Tool"}
              </h3>
              <p className="text-xs text-ink/60 mt-0.5">
                {isBn
                  ? "Wɔ gua mu na holesela de boɔ foforɔ ba a, hwehwɛ sɛnea wobɛyɛ na wo mfasoɔ annhwere."
                  : "Calculate instant selling price adjustments when wholesalers change their quote at the market."}
              </p>
            </div>

            {/* Product Selector */}
            <div>
              <label className="text-xs font-bold text-ink block mb-1.5">
                {isBn ? "Paw Nnoɔma" : "Select Product"}
              </label>
              <select
                value={selectedShockProductId}
                onChange={e => {
                  const id = Number(e.target.value);
                  setSelectedShockProductId(id);
                  const prod = products.find(p => p.id === id);
                  if (prod) {
                    setCustomOldBuyPrice(prod.buyPrice);
                    setCustomOldSellPrice(prod.sellPrice);
                    setCustomNewBuyPrice(Math.round(prod.buyPrice * 1.15) || 17);
                  }
                }}
                className="w-full py-2.5 px-3 bg-nv-50 border border-nv-200 rounded-xl text-xs sm:text-sm text-ink font-semibold focus:border-em-600 focus:outline-hidden"
              >
                {products.map(p => (
                  <option key={p.id} value={p.id}>
                    {cleanProductName(p.name)} (Current Cost: ₵{p.buyPrice} → Sell: ₵{p.sellPrice})
                  </option>
                ))}
              </select>
            </div>

            {/* Inputs: Old vs New Quoted Cost */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="p-3 bg-nv-50 rounded-xl border border-nv-100">
                <label className="text-[11px] font-bold text-ink/70 block mb-1">
                  {isBn ? "Koraa Boɔ a Wotɔe (Last Cost)" : "Last Buy Cost (₵)"}
                </label>
                <input
                  type="number"
                  min="1"
                  value={oldBuyPrice}
                  onChange={e => setCustomOldBuyPrice(Math.max(1, Number(e.target.value)))}
                  className="num w-full py-1.5 px-2.5 bg-white border border-nv-200 rounded-lg text-sm font-bold text-ink focus:border-em-600"
                />
                <span className="text-[10px] text-ink/50 mt-1 block">Previous wholesale cost</span>
              </div>

              <div className="p-3 bg-nv-50 rounded-xl border border-nv-100">
                <label className="text-[11px] font-bold text-ink/70 block mb-1">
                  {isBn ? "Seesei Tɔn Boɔ (Selling Price)" : "Current Selling Price (₵)"}
                </label>
                <input
                  type="number"
                  min="1"
                  value={oldSellPrice}
                  onChange={e => setCustomOldSellPrice(Math.max(1, Number(e.target.value)))}
                  className="num w-full py-1.5 px-2.5 bg-white border border-nv-200 rounded-lg text-sm font-bold text-ink focus:border-em-600"
                />
                <span className="text-[10px] text-ink/50 mt-1 block">
                  Old Profit: ₵{oldCashProfit} ({oldMarginPercent.toFixed(1)}%)
                </span>
              </div>

              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200">
                <label className="text-[11px] font-bold text-amber-900 block mb-1">
                  {isBn ? "Holesela Boɔ Foforɔ (New Quote)" : "New Wholesale Quote (₵)"}
                </label>
                <input
                  type="number"
                  min="1"
                  value={newBuyPrice}
                  onChange={e => setCustomNewBuyPrice(Math.max(1, Number(e.target.value)))}
                  className="num w-full py-1.5 px-2.5 bg-white border border-amber-300 rounded-lg text-sm font-bold text-amber-950 focus:border-amber-600"
                />
                <span className="text-[10px] text-amber-800 mt-1 block">
                  Quote increase: +₵{newBuyPrice - oldBuyPrice}
                </span>
              </div>
            </div>

            {/* Impact & Recommendations Decision Cards */}
            <div className="pt-2 space-y-3">
              <span className="text-xs font-bold text-ink block uppercase tracking-wider">
                {isBn ? "Nsonsonoe & Desison a Ɛsɛ Sɛ Wosi" : "Immediate Pricing Decision Options"}
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Option 1: Keep same cash profit */}
                <div className="p-4 rounded-2xl border-2 border-em-600 bg-em-50/50 space-y-2 relative">
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-em-700 text-white px-2 py-0.5 rounded-full inline-block">
                    {isBn ? "Kamfo Kyerɛ (Recommended)" : "Preserve Same Cash Profit"}
                  </span>
                  <div className="flex items-baseline justify-between pt-1">
                    <span className="text-xs text-ink/70 font-semibold">New Selling Price:</span>
                    <span className="num font-extrabold text-2xl text-em-800">
                      {formatTaka(newSellPriceSameProfit)}
                    </span>
                  </div>
                  <p className="text-xs text-ink/80 leading-relaxed">
                    Sell at <strong>₵{newSellPriceSameProfit}</strong> to keep your exact <strong>₵{oldCashProfit}</strong> profit per item as last week.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleApplyShockPrice(newSellPriceSameProfit)}
                    className="w-full mt-2 py-2 bg-em-700 hover:bg-em-800 active:bg-em-900 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                  >
                    Apply ₵{newSellPriceSameProfit} in Shop
                  </button>
                </div>

                {/* Option 2: Keep percentage margin */}
                <div className="p-4 rounded-2xl border border-nv-200 bg-white space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-nv-100 text-ink px-2 py-0.5 rounded-full inline-block">
                    {isBn ? "Preserve Margin %" : `Preserve ${oldMarginPercent.toFixed(0)}% Margin`}
                  </span>
                  <div className="flex items-baseline justify-between pt-1">
                    <span className="text-xs text-ink/70 font-semibold">New Selling Price:</span>
                    <span className="num font-extrabold text-2xl text-ink">
                      {formatTaka(Math.ceil(newSellPriceSameMargin))}
                    </span>
                  </div>
                  <p className="text-xs text-ink/70 leading-relaxed">
                    Maintains your {oldMarginPercent.toFixed(1)}% margin ratio, netting <strong>+₵{(Math.ceil(newSellPriceSameMargin) - newBuyPrice).toFixed(1)}</strong> profit.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleApplyShockPrice(Math.ceil(newSellPriceSameMargin))}
                    className="w-full mt-2 py-2 bg-nv-100 hover:bg-nv-200 text-ink text-xs font-bold rounded-xl transition-colors cursor-pointer"
                  >
                    Apply ₵{Math.ceil(newSellPriceSameMargin)} in Shop
                  </button>
                </div>
              </div>

              {/* Danger Warning Notice */}
              <div className="p-3 bg-red-50/80 rounded-xl border border-red-200 flex items-start gap-2.5 text-xs text-red-900">
                <AlertTriangle size={16} className="text-red-600 flex-shrink-0 mt-0.5" />
                <div>
                  <strong className="block font-bold">
                    {isBn ? "Kɔkɔbɔ: Sɛ wotɔn wɔ boɔ dada mu a" : "Warning if you sell at the old price (₵" + oldSellPrice + "):"}
                  </strong>
                  <span>
                    Your profit drops from ₵{oldCashProfit} to <strong>₵{profitAtOldPrice}</strong> ({profitDropPercent > 0 ? `-${profitDropPercent}% drop` : "negative loss"}). Do not absorb the supplier price increase without adjusting.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 3: STOCK VOLUME IMPACT SIMULATOR (2 VS 5 CARTONS)     */}
      {/* ========================================================= */}
      {activeTab === "volume" && (
        <div className="space-y-4">
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-nv-200 shadow-2xs space-y-4">
            <div>
              <h3 className="font-bold text-sm sm:text-base text-ink">
                {isBn ? "Dodow a Wotɔ Ho Nhwehwɛmu (Volume Simulator)" : "Stock Volume Impact Simulator"}
              </h3>
              <p className="text-xs text-ink/60 mt-0.5">
                {isBn
                  ? "Sɛ wotɔ karton 2 anaa 5 a, mfasoɔ ne sika ho mfasoɔ bɛyɛ dɛn? Compare before buying."
                  : "See how purchasing 2 cartons vs 5 cartons directly impacts your profit, cashflow, and hold time."}
              </p>
            </div>

            {/* Product Pick */}
            <div>
              <label className="text-xs font-bold text-ink block mb-1.5">
                {isBn ? "Paw Nnoɔma" : "Product to Simulate"}
              </label>
              <select
                value={volumeProductId}
                onChange={e => setVolumeProductId(Number(e.target.value))}
                className="w-full py-2.5 px-3 bg-nv-50 border border-nv-200 rounded-xl text-xs sm:text-sm text-ink font-semibold focus:border-em-600 focus:outline-hidden"
              >
                {products.map(p => (
                  <option key={p.id} value={p.id}>
                    {cleanProductName(p.name)} (Cost: ₵{p.buyPrice} | Sell: ₵{p.sellPrice})
                  </option>
                ))}
              </select>
            </div>

            {/* Quantities Slider / Inputs */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="p-3 bg-nv-50 rounded-xl border border-nv-100">
                <span className="text-[11px] font-bold text-ink/70 block mb-1">
                  Scenario A Quantity (Conservative)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={volQtyA}
                    onChange={e => setVolQtyA(Math.max(1, Number(e.target.value)))}
                    className="num w-20 py-1 px-2 bg-white border border-nv-200 rounded-lg text-sm font-bold text-ink"
                  />
                  <span className="text-xs font-semibold text-ink/70">{volumeProduct?.unit || "Cartons"}</span>
                </div>
              </div>

              <div className="p-3 bg-em-50/70 rounded-xl border border-em-200">
                <span className="text-[11px] font-bold text-em-900 block mb-1">
                  Scenario B Quantity (Volume / Bulk)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={volQtyB}
                    onChange={e => setVolQtyB(Math.max(1, Number(e.target.value)))}
                    className="num w-20 py-1 px-2 bg-white border border-em-300 rounded-lg text-sm font-bold text-em-950"
                  />
                  <span className="text-xs font-semibold text-em-900">{volumeProduct?.unit || "Cartons"}</span>
                </div>
              </div>
            </div>

            {/* Side-by-Side Comparison Grid */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              {/* Scenario A Card */}
              <div className="p-4 rounded-2xl border border-nv-200 bg-nv-50/60 space-y-3">
                <div className="flex items-center justify-between border-b border-nv-200 pb-2">
                  <span className="font-bold text-xs text-ink">Scenario A ({volQtyA} {volumeProduct?.unit || "Cartons"})</span>
                  <span className="text-[10px] text-ink/50 uppercase">Small Batch</span>
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-ink/60">Capital Outlay:</span>
                    <strong className="num text-ink">{formatTaka(costA)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink/60">Total Revenue:</span>
                    <strong className="num text-ink">{formatTaka(revenueA)}</strong>
                  </div>
                  <div className="flex justify-between text-em-800 font-bold pt-1 border-t border-nv-200">
                    <span>Net Profit:</span>
                    <span className="num">{formatTaka(profitA)}</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-ink/50 pt-1">
                    <span>Est. Sellout:</span>
                    <span>~{daysToSellA} days</span>
                  </div>
                </div>
              </div>

              {/* Scenario B Card */}
              <div className="p-4 rounded-2xl border-2 border-em-600 bg-em-50/40 space-y-3">
                <div className="flex items-center justify-between border-b border-em-200 pb-2">
                  <span className="font-bold text-xs text-em-900">Scenario B ({volQtyB} {volumeProduct?.unit || "Cartons"})</span>
                  <span className="text-[10px] font-bold text-em-700 uppercase">Scale Batch</span>
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-ink/60">Capital Outlay:</span>
                    <strong className="num text-ink">{formatTaka(costB)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink/60">Total Revenue:</span>
                    <strong className="num text-ink">{formatTaka(revenueB)}</strong>
                  </div>
                  <div className="flex justify-between text-em-800 font-bold pt-1 border-t border-em-200">
                    <span>Net Profit:</span>
                    <span className="num text-base text-em-700">+{formatTaka(profitB)}</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-ink/50 pt-1">
                    <span>Est. Sellout:</span>
                    <span>~{daysToSellB} days</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Verdict Takeaway */}
            <div className="p-3.5 bg-gradient-to-r from-em-50 to-white rounded-xl border border-em-200 text-xs text-ink space-y-1">
              <span className="font-bold text-em-900 block flex items-center gap-1.5">
                <CheckCircle2 size={15} className="text-em-700" />
                {isBn ? "Business Verdict" : "Commercial Takeaway"}
              </span>
              <p className="text-ink/80 leading-relaxed text-[11px] sm:text-xs">
                Buying <strong>{volQtyB} {volumeProduct?.unit}s</strong> requires an extra <strong>{formatTaka(extraCost)}</strong> up front, but yields an extra <strong>+{formatTaka(extraProfit)}</strong> in pure cash profit over roughly <strong>~{extraDays} additional days</strong>. Ideal if you have working capital available.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 4: TARGET PROFIT PLANNER & GROWTH ENGINE               */}
      {/* ========================================================= */}
      {activeTab === "target" && (
        <div className="space-y-4">
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-nv-200 shadow-2xs space-y-4">
            <div>
              <h3 className="font-bold text-sm sm:text-base text-ink">
                {isBn ? "Mfasoɔ Target & Akwankyerɛ (10% → 20% Growth)" : "Target Profit & Pricing Recommendation Engine"}
              </h3>
              <p className="text-xs text-ink/60 mt-0.5">
                {isBn
                  ? "Sɛ wopɛ sɛ wode wo mfasoɔ fi 10% kɔ 15% anaa 20% a, deɛ ɛsɛ sɛ woyɛ pɔtee."
                  : "Prescriptive recommendations on pricing and volume to achieve your target profit percentage."}
              </p>
            </div>

            {/* Target Selector Buttons */}
            <div className="bg-nv-50 p-3 rounded-2xl border border-nv-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-ink">
                  {isBn ? "Wo Mfasoɔ Target Botae" : "Set Target Margin Goal:"}
                </span>
                <span className="text-xs text-ink/60">
                  Current: <strong className="text-ink">10%</strong> → Target: <strong className="text-em-700">{targetMargin}%</strong>
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2 pt-1">
                {[12, 15, 18, 20].map(pct => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setTargetMargin(pct)}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center ${
                      targetMargin === pct
                        ? "border-em-600 bg-em-700 text-white shadow-xs"
                        : "border-nv-200 bg-white text-ink hover:bg-nv-100"
                    }`}
                  >
                    {pct}% Profit
                  </button>
                ))}
              </div>
            </div>

            {/* Specific Actionable Growth Directives */}
            <div className="space-y-2.5 pt-1">
              <span className="text-xs font-bold text-ink uppercase tracking-wider block">
                {isBn ? "Nnoɔma 3 a Ɛbɛma Woanya Saa Mfasoɔ No:" : "3 Concrete Actions to Reach Your " + targetMargin + "% Target:"}
              </span>

              {actionableGrowthPlans.map((plan, idx) => (
                <div
                  key={idx}
                  className="p-3.5 sm:p-4 rounded-2xl border border-nv-200 bg-white hover:border-em-300 transition-colors shadow-2xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs sm:text-sm text-ink flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full bg-em-100 text-em-800 text-[11px] font-extrabold flex items-center justify-center flex-shrink-0">
                        {idx + 1}
                      </span>
                      {plan.title}
                    </span>
                    <span className="num font-extrabold text-xs text-em-700 bg-em-50 px-2 py-0.5 rounded-full border border-em-200">
                      {plan.expectedImpact}
                    </span>
                  </div>

                  <p className="text-xs font-semibold text-ink pl-6.5">
                    {plan.action}
                  </p>

                  <p className="text-[11px] text-ink/60 pl-6.5 leading-relaxed">
                    {plan.rationale}
                  </p>
                </div>
              ))}
            </div>

            {/* Summary Progress Box */}
            <div className="p-3 bg-nv-50 rounded-xl border border-nv-200 text-center text-xs text-ink font-medium">
              Implementing these 3 adjustments closes the <strong>+{marginGap}% gap</strong> to hit your <strong>{targetMargin}% net target</strong>.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
