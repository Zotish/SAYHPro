import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext";
import {
  ComparisonPreset,
  ImprovementMetric,
  buildImprovementPlan,
  comparisonRanges,
  computePeriodMetrics,
  lastDaysRange,
} from "../utils/erpCalculations";

interface PerformancePanelProps {
  lang: "en" | "bn";
}

type PresetId = ComparisonPreset | "custom";

const PRESETS: Array<{ id: PresetId; label: string; labelBn: string; short: string; shortBn: string }> = [
  { id: "month", label: "This month vs last month", labelBn: "Bosome yi vs nea atwam", short: "Month", shortBn: "Bosome" },
  { id: "30days", label: "Last 30 days vs 30 before", labelBn: "Nna 30", short: "30 days", shortBn: "Nna 30" },
  { id: "quarter", label: "Last 90 days vs 90 before", labelBn: "Nna 90", short: "90 days", shortBn: "Nna 90" },
  { id: "year", label: "This year vs last year", labelBn: "Afe yi vs afe a atwam", short: "Year", shortBn: "Afe" },
  { id: "custom", label: "Custom", labelBn: "Wo ankasa", short: "Custom", shortBn: "Foforɔ" },
];

const METRICS: Array<{ id: ImprovementMetric; label: string; labelBn: string }> = [
  { id: "netProfit", label: "Net profit", labelBn: "Mfasoɔ pɔtee" },
  { id: "grossProfit", label: "Gross profit", labelBn: "Mfasoɔ nyinaa" },
  { id: "revenue", label: "Sales", labelBn: "Tɔn sika" },
];

/**
 * Feature 7 — compares two equal periods with the shop's real numbers and turns
 * "improve by N%" into costed actions. Used by the Target screen and Reports.
 */
export default function PerformancePanel({ lang }: PerformancePanelProps) {
  const { sales, expenses, products, formatTaka, tNum } = useApp();
  const isBn = lang === "bn";

  const [preset, setPreset] = useState<PresetId>("month");
  // Custom = last N days vs the N days before, picked like the Home screen's Custom
  const [customDays, setCustomDays] = useState(45);
  const [customOpen, setCustomOpen] = useState(false);
  const [customInput, setCustomInput] = useState("45");
  const [metric, setMetric] = useState<ImprovementMetric>("netProfit");
  const [targetPct, setTargetPct] = useState(15);

  const ranges = useMemo(() => {
    if (preset !== "custom") return comparisonRanges(preset);
    const current = lastDaysRange(customDays);
    const span = current.end - current.start;
    return { current, previous: { start: current.start - span, end: current.start } };
  }, [preset, customDays]);
  const applyCustom = (d: number) => {
    const days = Math.max(1, Math.min(730, Math.round(d)));
    setCustomDays(days);
    setCustomInput(String(days));
    setPreset("custom");
    setCustomOpen(false);
  };
  const current = useMemo(() => computePeriodMetrics({ sales, expenses, range: ranges.current }), [sales, expenses, ranges]);
  const previous = useMemo(() => computePeriodMetrics({ sales, expenses, range: ranges.previous }), [sales, expenses, ranges]);

  const plan = useMemo(
    () => buildImprovementPlan({ metric, targetPct, current, products, sales, range: ranges.current }),
    [metric, targetPct, current, products, sales, ranges]
  );

  const metricLabel = METRICS.find(m => m.id === metric)!;
  const prevValue = metric === "revenue" ? previous.revenue : metric === "grossProfit" ? previous.grossProfit : previous.netProfit;

  const rows: Array<{ label: string; cur: number; prev: number; money?: boolean; pct?: boolean; lowerIsBetter?: boolean }> = [
    { label: isBn ? "Tɔn sika" : "Sales", cur: current.revenue, prev: previous.revenue, money: true },
    { label: isBn ? "Tɔn dodoɔ" : "Number of sales", cur: current.salesCount, prev: previous.salesCount },
    { label: isBn ? "Kɛntɛn gu" : "Average sale", cur: current.averageBasket, prev: previous.averageBasket, money: true },
    { label: isBn ? "Mfasoɔ nyinaa" : "Gross profit", cur: current.grossProfit, prev: previous.grossProfit, money: true },
    { label: isBn ? "Mfasoɔ %" : "Profit rate", cur: current.profitMarginPct, prev: previous.profitMarginPct, pct: true },
    { label: isBn ? "Dukan ka" : "Shop expenses", cur: current.operatingExpenses, prev: previous.operatingExpenses, money: true, lowerIsBetter: true },
    { label: isBn ? "Teɛ" : "Discounts", cur: current.cashDiscounts + current.nonCashDiscounts, prev: previous.cashDiscounts + previous.nonCashDiscounts, money: true, lowerIsBetter: true },
    { label: isBn ? "Abusua & personal" : "Family & personal", cur: current.nonOperatingExpenses, prev: previous.nonOperatingExpenses, money: true, lowerIsBetter: true },
    { label: isBn ? "Mfasoɔ pɔtee" : "Net profit", cur: current.netProfit, prev: previous.netProfit, money: true },
  ];

  const fmt = (v: number, r: (typeof rows)[number]) => (r.money ? formatTaka(Math.round(v)) : r.pct ? `${tNum(v)}%` : tNum(v));
  const delta = (r: (typeof rows)[number]) => {
    if (r.pct) return { text: `${r.cur - r.prev >= 0 ? "+" : ""}${(r.cur - r.prev).toFixed(1)} pts`, good: r.cur >= r.prev };
    if (r.prev === 0) return { text: r.cur === 0 ? "—" : "new", good: !r.lowerIsBetter };
    const d = ((r.cur - r.prev) / Math.abs(r.prev)) * 100;
    return { text: `${d >= 0 ? "+" : ""}${d.toFixed(1)}%`, good: r.lowerIsBetter ? d <= 0 : d >= 0 };
  };

  const seg = (on: boolean) =>
    `py-1.5 rounded-md text-xs whitespace-nowrap cursor-pointer ${on ? "bg-white text-ink font-semibold shadow-xs" : "text-ink font-medium"}`;
  const isLoss = plan.baseline < 0;

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="bg-white rounded-2xl border border-nv-200 p-3 space-y-3">
        <div className="relative">
          <div className="grid grid-cols-5 gap-1 p-1 bg-nv-100 border border-nv-200 rounded-lg">
            {PRESETS.map(p => (
              <button
                key={p.id}
                onClick={() => {
                  if (p.id === "custom") {
                    setCustomInput(String(customDays));
                    setCustomOpen(o => !o);
                  } else {
                    setPreset(p.id);
                    setCustomOpen(false);
                  }
                }}
                className={seg(preset === p.id)}
              >
                {p.id === "custom" && preset === "custom" ? `${customDays}d` : isBn ? p.shortBn : p.short}
              </button>
            ))}
          </div>

          {customOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setCustomOpen(false)} />
              <div className="absolute right-0 top-full mt-1.5 z-50 w-56 bg-white rounded-xl shadow-xl border border-nv-200 p-3">
                <label className="block text-[11px] font-semibold text-ink/70 mb-1">{isBn ? "Nna pɔtee" : "Custom days"}</label>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <input
                      type="number"
                      min="1"
                      max="730"
                      value={customInput}
                      onChange={e => setCustomInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === "Enter" && Number(customInput) > 0) applyCustom(Number(customInput));
                      }}
                      placeholder="e.g. 10"
                      className="w-full h-8 px-2.5 pr-9 text-xs font-medium text-ink bg-nv-50 border border-nv-200 rounded-lg focus:outline-none focus:border-em-600 focus:bg-white"
                    />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-ink/40 pointer-events-none">{isBn ? "nna" : "days"}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => Number(customInput) > 0 && applyCustom(Number(customInput))}
                    className="h-8 px-2.5 bg-em-600 hover:bg-em-700 active:bg-em-800 text-white text-xs font-semibold rounded-lg shadow-xs cursor-pointer"
                  >
                    {isBn ? "Fa" : "Apply"}
                  </button>
                </div>
                <div className="h-px bg-nv-100 my-2" />
                <div className="text-[10px] font-semibold uppercase tracking-wider text-ink/50 px-1 mb-1">{isBn ? "Ntɛm" : "Presets"}</div>
                <div className="space-y-0.5">
                  {[7, 15, 60, 180, 365].map(d => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => applyCustom(d)}
                      className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md text-xs cursor-pointer ${
                        preset === "custom" && customDays === d ? "bg-em-50 text-em-800 font-semibold" : "text-ink hover:bg-nv-50"
                      }`}
                    >
                      <span>
                        {d} {isBn ? "nna" : "days"}
                      </span>
                      {preset === "custom" && customDays === d && <span className="w-1.5 h-1.5 rounded-full bg-em-600" />}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 bg-nv-100 border border-nv-200 rounded-lg">
          {METRICS.map(m => (
            <button key={m.id} onClick={() => setMetric(m.id)} className={seg(metric === m.id)}>
              {isBn ? m.labelBn : m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-ink/70 whitespace-nowrap">{isBn ? "Botae" : "Grow by"}</span>
          <div className="flex-1 grid grid-cols-5 gap-1.5">
            {[5, 10, 15, 20].map(v => (
              <button
                key={v}
                onClick={() => setTargetPct(v)}
                className={`h-8 rounded-lg border text-xs font-semibold cursor-pointer ${targetPct === v ? "border-em-600 bg-em-50 text-ink" : "border-nv-200 text-ink hover:bg-nv-50"}`}
              >
                {v}%
              </button>
            ))}
            <input
              type="number"
              min="1"
              max="200"
              value={targetPct}
              onChange={e => setTargetPct(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
              className="num w-full h-8 px-1 bg-nv-50 border border-nv-200 rounded-lg text-xs font-semibold text-center focus:bg-white focus:border-em-600 focus:outline-hidden"
              aria-label="Grow by percent"
            />
          </div>
        </div>
      </div>

      {/* Summary */}
      <div className="bg-white rounded-2xl border border-nv-200">
        <div className="grid grid-cols-2 divide-x divide-nv-100">
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? metricLabel.labelBn : metricLabel.label}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(Math.round(plan.baseline))}</div>
            <div className="text-xs text-ink/55 mt-1.5 truncate">
              {isBn ? "Kane" : "Previous"} <span className="num font-semibold text-ink">{formatTaka(Math.round(prevValue))}</span>
            </div>
          </div>
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Botae" : "Target"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-em-700 mt-1 truncate">{formatTaka(Math.round(plan.target))}</div>
            <div className="text-xs text-ink/55 mt-1.5 whitespace-nowrap">
              {isBn ? "Aka" : "Remaining"} <span className="num font-semibold text-ink">{formatTaka(Math.round(plan.gap))}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Plan */}
      <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-nv-100">
          <h3 className="font-display font-bold text-sm text-ink">
            {isLoss ? (isBn ? "Sɛnea wobɛte ka no so" : "How to cut the loss") : isBn ? "Sɛnea wobɛduru botae no" : "How to reach it"}
          </h3>
          {plan.levers.length > 0 && (
            <span className="text-xs text-ink/55 whitespace-nowrap">
              {isBn ? "Ɛkata" : "Covers"} <span className="num font-bold text-ink">{tNum(plan.coveragePct)}%</span>
            </span>
          )}
        </div>
        {plan.levers.length === 0 ? (
          <p className="p-8 text-center text-sm text-ink/55">{isBn ? "Tɔn nsɛm sua." : "Not enough sales to suggest steps yet."}</p>
        ) : (
          <div className="divide-y divide-nv-100">
            {plan.levers.map((l, i) => (
              <div key={l.id} className="px-4 py-3 flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-white border border-nv-200 text-ink/70 text-[11px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                  {i + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-ink break-words">{l.title}</div>
                  <div className="text-xs text-ink/55 mt-0.5">{l.detail}</div>
                </div>
                <span className="num text-sm font-bold text-em-700 whitespace-nowrap flex-shrink-0">+{formatTaka(Math.round(l.amount))}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Now vs before */}
      <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
        <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 sm:gap-x-5 px-4 py-2.5 border-b border-nv-100 text-xs text-ink/55">
          <span />
          <span className="text-right">{isBn ? "Seesei" : "Now"}</span>
          <span className="text-right">{isBn ? "Kane" : "Before"}</span>
          <span className="text-right w-14">{isBn ? "Nsakraeɛ" : "Change"}</span>
        </div>
        <div className="divide-y divide-nv-100">
          {rows.map(r => {
            const dlt = delta(r);
            return (
              <div key={r.label} className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 sm:gap-x-5 px-4 py-2.5 text-xs sm:text-sm items-center">
                <span className="text-ink truncate">{r.label}</span>
                <span className="num font-bold text-ink text-right whitespace-nowrap">{fmt(r.cur, r)}</span>
                <span className="num text-ink/50 text-right whitespace-nowrap">{fmt(r.prev, r)}</span>
                <span className={`num font-semibold text-right whitespace-nowrap w-14 ${dlt.text === "—" ? "text-ink/40" : dlt.good ? "text-em-700" : "text-ink"}`}>
                  {dlt.text}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
