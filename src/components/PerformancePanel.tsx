import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, Check, ChevronDown } from "lucide-react";
import { useApp } from "../context/AppContext";
import BottomSheet from "./BottomSheet";
import { HBar, Seg, plain } from "./PlainPage";
import {
  ComparisonPreset,
  ImprovementMetric,
  buildImprovementPlan,
  comparisonRanges,
  computePeriodMetrics,
  lastDaysRange,
} from "../utils/erpCalculations";
import { otherProfitItems } from "../utils/financialStatements";
import { useBooks } from "../context/useBooks";

interface PerformancePanelProps {
  lang: "en" | "bn";
  /** On its own screen the period chooser is an icon in the phone app bar; inside Reports it is a line with a link. */
  periodInBar?: boolean;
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
export default function PerformancePanel({ lang, periodInBar = false }: PerformancePanelProps) {
  const { sales, expenses, products, formatTaka, tNum } = useApp();
  const books = useBooks();
  const isBn = lang === "bn";

  const [preset, setPreset] = useState<PresetId>("month");
  // Custom = last N days vs the N days before, picked like the Home screen's Custom
  const [customDays, setCustomDays] = useState(45);
  const [customOpen, setCustomOpen] = useState(false);
  const [customInput, setCustomInput] = useState("45");
  const [metric, setMetric] = useState<ImprovementMetric>("netProfit");
  const [targetPct, setTargetPct] = useState(15);
  const [growOpen, setGrowOpen] = useState(false);
  const [showAllRows, setShowAllRows] = useState(false);
  // The phone app bar's slot for the period icon
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  useEffect(() => setBarEl(document.getElementById("mobile-bar-actions")), []);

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
  // Net profit is the Profit & Loss statement's figure for the same days
  const current = useMemo(() => {
    const m = computePeriodMetrics({ sales, expenses, range: ranges.current });
    return { ...m, netProfit: Number((m.netProfit + otherProfitItems(books, ranges.current)).toFixed(2)) };
  }, [sales, expenses, ranges, books]);
  const previous = useMemo(() => {
    const m = computePeriodMetrics({ sales, expenses, range: ranges.previous });
    return { ...m, netProfit: Number((m.netProfit + otherProfitItems(books, ranges.previous)).toFixed(2)) };
  }, [sales, expenses, ranges, books]);

  const plan = useMemo(
    () => buildImprovementPlan({ metric, targetPct, current, products, sales, range: ranges.current }),
    [metric, targetPct, current, products, sales, ranges]
  );

  const metricLabel = METRICS.find(m => m.id === metric)!;
  const prevValue = metric === "revenue" ? previous.revenue : metric === "grossProfit" ? previous.grossProfit : previous.netProfit;

  // `own`: a per-sale figure, drawn against its own pair instead of the period's totals
  const rows: Array<{ label: string; cur: number; prev: number; money?: boolean; pct?: boolean; lowerIsBetter?: boolean; own?: boolean }> = [
    { label: isBn ? "Tɔn sika" : "Sales", cur: current.revenue, prev: previous.revenue, money: true },
    { label: isBn ? "Tɔn dodoɔ" : "Number of sales", cur: current.salesCount, prev: previous.salesCount },
    { label: isBn ? "Kɛntɛn gu" : "Average sale", cur: current.averageBasket, prev: previous.averageBasket, money: true, own: true },
    { label: isBn ? "Mfasoɔ nyinaa" : "Gross profit", cur: current.grossProfit, prev: previous.grossProfit, money: true },
    { label: isBn ? "Mfasoɔ %" : "Profit rate", cur: current.profitMarginPct, prev: previous.profitMarginPct, pct: true },
    { label: isBn ? "Dukan ka" : "Shop expenses", cur: current.operatingExpenses, prev: previous.operatingExpenses, money: true, lowerIsBetter: true },
    { label: isBn ? "Teɛ" : "Discounts", cur: current.cashDiscounts + current.nonCashDiscounts, prev: previous.cashDiscounts + previous.nonCashDiscounts, money: true, lowerIsBetter: true },
    { label: isBn ? "Abusua & personal" : "Family & personal", cur: current.nonOperatingExpenses, prev: previous.nonOperatingExpenses, money: true, lowerIsBetter: true },
    { label: isBn ? "Mfasoɔ pɔtee" : "Net profit", cur: current.netProfit, prev: previous.netProfit, money: true },
  ];

  const fmt = (v: number, r: (typeof rows)[number]) => (r.money ? formatTaka(Math.round(v)) : r.pct ? `${tNum(v)}%` : tNum(v));
  const isLoss = plan.baseline < 0;
  const money = (v: number) => formatTaka(Math.round(v)).replace("-", "−");
  const presetInfo = PRESETS.find(x => x.id === preset)!;
  const periodText = preset === "custom" ? (isBn ? `Nna ${customDays}` : `Last ${customDays} days vs ${customDays} before`) : isBn ? presetInfo.labelBn : presetInfo.label;
  // Steps are drawn against the largest one
  const topLever = Math.max(1, ...plan.levers.map(l => l.amount));
  // "Now vs before": the three the owner looks at first, the rest behind "See all"
  const FIRST = [isBn ? "Tɔn sika" : "Sales", isBn ? "Dukan ka" : "Shop expenses", isBn ? "Mfasoɔ nyinaa" : "Gross profit"];
  const compared = showAllRows ? rows : rows.filter(r => FIRST.includes(r.label));
  const moneyTop = Math.max(1, ...rows.filter(r => r.money && !r.own).flatMap(r => [r.cur, r.prev]));
  const share = (v: number, r: (typeof rows)[number]) => (Math.max(0, v) / (r.money && !r.own ? moneyTop : Math.max(1, r.cur, r.prev))) * 100;

  const periodButton = (
    <button
      onClick={() => {
        setCustomInput(String(customDays));
        setCustomOpen(true);
      }}
      aria-label={`${isBn ? "Bere" : "Period"}: ${periodText}`}
      className="w-10 h-10 rounded-full flex items-center justify-center text-ink hover:bg-nv-100 active:bg-nv-100 cursor-pointer"
    >
      <Calendar size={19} />
    </button>
  );

  return (
    <>
      {/* Period: an icon in the app bar on its own screen, a line with a link when it sits inside Reports */}
      {periodInBar ? (
        <>
          {barEl && createPortal(periodButton, barEl)}
          <div className="hidden lg:flex items-center justify-between gap-3 text-[13px] font-medium">
            <span className="text-ink/55">{periodText}</span>
            <button onClick={() => setCustomOpen(true)} className={plain.link}>
              {isBn ? "Sesa" : "Change"}
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-center justify-between gap-3 text-[13px] font-medium">
          <span className="text-ink/55 min-w-0 truncate">{periodText}</span>
          <button onClick={() => setCustomOpen(true)} className={`${plain.link} flex-shrink-0`}>
            {isBn ? "Sesa" : "Change"}
          </button>
        </div>
      )}

      <Seg items={METRICS.map(m => ({ id: m.id, label: isBn ? m.labelBn : m.label }))} value={metric} onChange={setMetric} />

      {/* Where it stands, and where it should get to */}
      <div className="grid grid-cols-2 gap-2">
        <div className="min-w-0">
          <div className={plain.label}>{isBn ? metricLabel.labelBn : metricLabel.label}</div>
          <div className={`${plain.mid} truncate`}>{money(plan.baseline)}</div>
        </div>
        <button onClick={() => setGrowOpen(true)} className="min-w-0 text-left cursor-pointer">
          <div className={`${plain.label} flex items-center gap-0.5`}>
            {isBn ? "Botae" : "Target"} · {isBn ? "nyini" : "grow"} <span className="num">{tNum(targetPct)}%</span>
            <ChevronDown size={14} className="text-ink/40" />
          </div>
          <div className={`${plain.mid} truncate`}>{money(plan.target)}</div>
        </button>
      </div>

      {/* The steps that close the gap, largest first */}
      <div className="flex flex-col gap-2">
        <div className={plain.section}>
          <span>
            {isLoss ? (isBn ? "Te ka no so" : "Cut the loss") : isBn ? "Du botae no ho" : "Reach it"} · <span className="num">{money(plan.gap)}</span> {isBn ? "aka" : "to go"}
          </span>
          {plan.levers.length > 0 && (
            <span>
              {isBn ? "Ɛkata" : "Covers"} <span className="num">{tNum(plan.coveragePct)}%</span>
            </span>
          )}
        </div>
        {plan.levers.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink/55">{isBn ? "Tɔn nsɛm sua" : "Not enough sales to suggest steps yet"}</p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {plan.levers.map(l => (
              <div key={l.id} title={l.detail}>
                <div className="flex items-start justify-between gap-3 text-[13px]">
                  <span className="min-w-0 text-ink">{l.title}</span>
                  <span className="num font-medium text-ink flex-shrink-0">+{formatTaka(Math.round(l.amount))}</span>
                </div>
                <div className="mt-[5px]">
                  <HBar share={(l.amount / topLever) * 100} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Now vs before */}
      <div className="flex flex-col gap-2">
        <div className={plain.section}>
          <span>{isBn ? "Seesei vs kane" : "Now vs before"}</span>
          <button onClick={() => setShowAllRows(v => !v)} className={plain.link}>
            {showAllRows ? (isBn ? "Kyerɛ kakra" : "Show less") : isBn ? "Hwɛ nyinaa" : "See all"}
          </button>
        </div>
        <div className="flex gap-3.5 text-[13px] text-ink/55">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-em-700" />
            {isBn ? "Seesei" : "Now"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-em-300" />
            {isBn ? "Kane" : "Before"}
          </span>
        </div>
        <div className="flex flex-col gap-2.5">
          {compared.map(r => (
            <div key={r.label}>
              <div className="flex items-center justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate text-ink">{r.label}</span>
                <span className="num font-medium text-ink flex-shrink-0">
                  {fmt(r.cur, r).replace("-", "−")} <span className="font-normal text-ink/55">/ {fmt(r.prev, r).replace("-", "−")}</span>
                </span>
              </div>
              <div className="mt-[5px]">
                <HBar share={share(r.cur, r)} />
              </div>
              <div className="mt-[3px]">
                <HBar share={share(r.prev, r)} light />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ---------------- Period ---------------- */}
      <BottomSheet open={customOpen} onClose={() => setCustomOpen(false)} title={isBn ? "Bere" : "Period"}>
        <div className="space-y-5">
          <div className="-my-1">
            {PRESETS.filter(x => x.id !== "custom").map(x => (
              <button
                key={x.id}
                onClick={() => {
                  setPreset(x.id);
                  setCustomOpen(false);
                }}
                className="w-full flex items-center justify-between gap-3 py-3 border-b border-nv-100 text-[15px] text-ink text-left cursor-pointer"
              >
                <span>{isBn ? x.labelBn : x.label}</span>
                {preset === x.id && <Check size={17} className="text-em-700 flex-shrink-0" />}
              </button>
            ))}
          </div>
          <div>
            <label htmlFor="pp-days" className="block text-xs font-semibold text-ink/70 mb-1.5">
              {isBn ? "Nna pɔtee" : "Custom days"}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="pp-days"
                type="number"
                min="1"
                max="730"
                value={customInput}
                onChange={e => setCustomInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter" && Number(customInput) > 0) applyCustom(Number(customInput));
                }}
                className="num flex-1 min-w-0 h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden"
              />
              <button
                onClick={() => Number(customInput) > 0 && applyCustom(Number(customInput))}
                className="h-11 px-4 rounded-xl bg-em-50 border border-em-200 text-em-800 text-sm font-semibold cursor-pointer"
              >
                {isBn ? "Fa" : "Apply"}
              </button>
            </div>
            <div className="flex flex-wrap gap-2 mt-3">
              {[7, 15, 60, 180, 365].map(d => (
                <button
                  key={d}
                  onClick={() => applyCustom(d)}
                  className={`h-9 px-3 rounded-full border text-[13px] cursor-pointer ${
                    preset === "custom" && customDays === d ? "border-ink text-ink font-medium" : "border-nv-200 text-ink/70 hover:bg-nv-50"
                  }`}
                >
                  <span className="num">{d}</span> {isBn ? "nna" : "days"}
                </button>
              ))}
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* ---------------- Grow by ---------------- */}
      <BottomSheet open={growOpen} onClose={() => setGrowOpen(false)} title={isBn ? "Botae" : "Grow by"}>
        <div className="space-y-4">
          <div className="grid grid-cols-4 gap-2">
            {[5, 10, 15, 20].map(v => (
              <button
                key={v}
                onClick={() => {
                  setTargetPct(v);
                  setGrowOpen(false);
                }}
                className={`num h-11 rounded-xl border text-sm cursor-pointer ${
                  targetPct === v ? "border-em-600 bg-em-50 text-ink font-semibold" : "border-nv-200 text-ink font-medium hover:bg-nv-50"
                }`}
              >
                {v}%
              </button>
            ))}
          </div>
          <div>
            <label htmlFor="pp-grow" className="block text-xs font-semibold text-ink/70 mb-1.5">
              {isBn ? "Wo ankasa (%)" : "Your own (%)"}
            </label>
            <input
              id="pp-grow"
              type="number"
              min="1"
              max="200"
              value={targetPct}
              onChange={e => setTargetPct(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
              className="num w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden"
            />
          </div>
        </div>
      </BottomSheet>
    </>
  );
}
