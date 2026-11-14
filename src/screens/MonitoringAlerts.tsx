import { useMemo, useState } from "react";
import { ChevronRight, Check } from "lucide-react";
import { useApp, cleanProductName, MonitoringRule } from "../context/AppContext";
import ProductThumb from "../components/ProductThumb";
import BottomSheet from "../components/BottomSheet";
import {
  inRange,
  recordTime,
  startOfDay,
  monthRange,
  
  summarizeNonOperationalExpenses,
} from "../utils/erpCalculations";

interface MonitoringAlertsProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

/** The checks this screen can actually run against the shop's own data. */
const CHECKS: Record<MonitoringRule["type"], { en: string; bn: string; hintEn: string; hintBn: string }> = {
  low_stock: {
    en: "Low stock",
    bn: "Nneɛma a ɛreyɛ asa",
    hintEn: "Items at or below their minimum",
    hintBn: "Nneɛma a aka wɔ fam",
  },
  high_due: {
    en: "Big customer debts",
    bn: "Aka akɛseɛ",
    hintEn: "Customers owing more than the limit",
    hintBn: "Adetɔfoɔ a wɔka boro",
  },
  cash_discrepancy: {
    en: "Money warnings",
    bn: "Sika ho kɔkɔbɔ",
    hintEn: "Account below zero or personal spending over limit",
    hintBn: "Akontaa a ɛkɔ fam anaa ankasa sika a ɛboro so",
  },
  daily_profit_sms: {
    en: "Today's summary",
    bn: "Ɛnnɛ nsɛm tiawa",
    hintEn: "Sales and profit so far today",
    hintBn: "Ɛnnɛ tɔn ne mfasoɔ",
  },
};

const SHOW_MAX = 5;
/** The debt limit is kept on this device (the shared rule has no editor yet). */
const DUE_LIMIT_KEY = "haid-alert-due-limit";

function readStoredLimit(): number | null {
  try {
    const v = Number(localStorage.getItem(DUE_LIMIT_KEY));
    return v > 0 ? v : null;
  } catch {
    return null;
  }
}

/**
 * Live shop checks — low stock, big debts, money warnings and today's numbers,
 * worked out from real stock, customers, accounts and sales. Each check can be
 * switched off.
 */
export default function MonitoringAlerts({ lang, setScreen }: MonitoringAlertsProps) {
  const { monitoringRules, toggleMonitoringRule, products, customers, sales, expenses, accounts, settings, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  const [tab, setTab] = useState<"attention" | "checks">("attention");

  // Debt limit editor
  const [storedLimit, setStoredLimit] = useState<number | null>(readStoredLimit);
  const [showLimit, setShowLimit] = useState(false);
  const [tempLimit, setTempLimit] = useState("");

  const rules = monitoringRules.filter(r => CHECKS[r.type]);
  const ruleOn = (type: MonitoringRule["type"]) => rules.some(r => r.type === type && r.enabled);
  const dueLimit = storedLimit || rules.find(r => r.type === "high_due")?.thresholdValue || 500;

  // ---- Low stock ----
  const lowStock = ruleOn("low_stock")
    ? products
        .filter(p => p.type !== "service" && p.stock <= p.min)
        .sort((a, b) => a.stock / Math.max(1, a.min) - b.stock / Math.max(1, b.min))
    : [];

  // ---- Big debts ----
  const bigDebts = ruleOn("high_due") ? customers.filter(c => c.due >= dueLimit).sort((a, b) => b.due - a.due) : [];
  const bigDebtTotal = bigDebts.reduce((s, c) => s + c.due, 0);

  // ---- Money warnings ----
  const personalLimit = settings.nonOpExpenseMonthlyThreshold || 2000;
  const personal = useMemo(() => {
    const month = monthRange();
    const monthRevenue = sales.filter(s => inRange(recordTime(s), month)).reduce((sum, s) => sum + s.grandTotal, 0);
    const monthExpenses = expenses.filter(e => inRange(recordTime(e), month));
    return summarizeNonOperationalExpenses({ expenses: monthExpenses, totalRevenue: monthRevenue, monthlyThreshold: personalLimit });
  }, [sales, expenses, personalLimit]);

  type MoneyRow = { id: string; title: string; detail: string; amount: number; target: string };
  const moneyRows: MoneyRow[] = [];
  if (ruleOn("cash_discrepancy")) {
    accounts
      .filter(a => a.balance < 0)
      .forEach(a =>
        moneyRows.push({
          id: `acc-${a.id}`,
          title: isBn ? a.nameBn || a.name : a.name,
          detail: isBn ? "Akontaa no akɔ fam" : "Balance is below zero",
          amount: a.balance,
          target: "cash",
        })
      );
    // At 80%+ of this month's limit (full numbers are on the Expenses screen)
    if (personal.isThresholdReached || personal.isThresholdApproached) {
      moneyRows.push({
        id: "personal",
        title: isBn ? "Ankasa ne abusua sika" : "Family & personal spending",
        detail: personal.isThresholdReached ? (isBn ? "Aboro botae" : "Over limit") : isBn ? "Abɛn botae" : "Near limit",
        amount: personal.totalNonOpAmount,
        target: "expenses",
      });
    }
  }

  // ---- Today ----
  const todayStart = startOfDay(new Date()).getTime();
  const today = { start: todayStart, end: todayStart + 86400000 };
  const todaySales = sales.filter(s => inRange(recordTime(s), today));
  const todayIncome = todaySales.reduce((sum, s) => sum + s.grandTotal, 0);

  const attention = lowStock.length + bigDebts.length + moneyRows.length;
  const outCount = lowStock.filter(p => p.stock <= 0).length;
  const onCount = rules.filter(r => r.enabled).length;

  const openLimit = () => {
    setTempLimit(String(dueLimit));
    setShowLimit(true);
  };
  const saveLimit = () => {
    const v = Math.round(Number(tempLimit));
    if (!(v > 0)) return;
    try {
      localStorage.setItem(DUE_LIMIT_KEY, String(v));
    } catch {
      /* still applies for this visit */
    }
    setStoredLimit(v);
    setShowLimit(false);
  };
  const tempNum = Math.round(Number(tempLimit)) || 0;
  const previewCount = tempNum > 0 ? customers.filter(c => c.due >= tempNum).length : 0;

  const sectionHead = (title: string, count: number, right?: { label: string; onClick: () => void }) => (
    <div className="px-4 py-3 border-b border-nv-100 flex items-center justify-between gap-3">
      <h3 className="font-display font-bold text-sm text-ink">
        {title} <span className="num font-medium text-ink/45">· {tNum(count)}</span>
      </h3>
      {right && (
        <button onClick={right.onClick} className="text-xs font-semibold text-em-700 hover:text-em-800 cursor-pointer whitespace-nowrap">
          {right.label}
        </button>
      )}
    </div>
  );

  const seeAll = (target: string) => ({ label: isBn ? "Hwɛ ne nyinaa" : "See all", onClick: () => setScreen(target) });

  return (
    <div className="max-w-5xl mx-auto p-3 sm:p-5 space-y-4 pb-6 lg:pb-8">
      {/* Summary */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden max-w-3xl">
        <div className="grid grid-cols-3 divide-x divide-nv-100">
          {[
            { l: isBn ? "Hwɛ" : "To check", v: tNum(attention) },
            { l: isBn ? "Asa koraa" : "Out of stock", v: tNum(outCount) },
            { l: isBn ? "Ɛnnɛ tɔn" : "Sales today", v: formatTaka(Math.round(todayIncome)) },
          ].map(c => (
            <div key={c.l} className="p-3.5 sm:p-5 min-w-0">
              <div className="text-[13px] font-medium text-ink/60 truncate">{c.l}</div>
              <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{c.v}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Tabs — full width, equal parts */}
      <div className="grid grid-cols-2 p-0.5 bg-nv-100 border border-nv-200 rounded-lg max-w-3xl">
        {([
          { id: "attention", label: isBn ? "Hwɛ" : "To check", n: null },
          { id: "checks", label: isBn ? "Nhwehwɛmu" : "Checks", n: `${tNum(onCount)}/${tNum(rules.length)}` },
        ] as const).map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`py-1.5 rounded-md text-xs text-center whitespace-nowrap cursor-pointer ${
              tab === t.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink font-medium"
            }`}
          >
            {t.label} {t.n && <span className="num text-ink/50">{t.n}</span>}
          </button>
        ))}
      </div>

      {tab === "attention" ? (
        <div className="grid gap-4 lg:grid-cols-2 items-start">
          {attention === 0 && (
            <div className="bg-white rounded-2xl border border-nv-200 p-10 text-center lg:col-span-2">
              <div className="text-sm font-semibold text-ink">{isBn ? "Biribiara nhia seesei" : "Nothing needs you right now"}</div>
              <div className="text-xs text-ink/50 mt-1">
                {onCount === 0
                  ? isBn ? "Nhwehwɛmu nyinaa adum." : "All checks are switched off."
                  : isBn ? "Nneɛma nyinaa wɔ hɔ, aka nyinaa sua." : "Stock is fine, no big debts and money looks okay."}
              </div>
            </div>
          )}

          {lowStock.length > 0 && (
            <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
              {sectionHead(isBn ? "Nneɛma a ɛreyɛ asa" : "Low stock", lowStock.length, seeAll("advisory"))}
              <div className="divide-y divide-nv-100">
                {lowStock.slice(0, SHOW_MAX).map(p => {
                  const out = p.stock <= 0;
                  return (
                    <button
                      key={p.id}
                      onClick={() => setScreen("advisory")}
                      className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer"
                    >
                      <ProductThumb
                        src={p.image}
                        alt={p.name}
                        className="w-10 h-10 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                        sizeClass="text-lg"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-ink truncate">{cleanProductName(p.name)}</div>
                        <div className="text-xs text-ink/50 truncate mt-0.5">
                          {out ? (
                            <span className="font-semibold text-ink">{isBn ? "Asa koraa" : "Out of stock"}</span>
                          ) : (
                            <>
                              {isBn ? "Aka" : "Left"} <span className="num">{tNum(Math.round(p.stock * 10) / 10)}</span>
                            </>
                          )}{" "}
                          · {isBn ? "Kakra koraa" : "Min"} <span className="num">{tNum(p.min)}</span>
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-em-700 flex-shrink-0">{isBn ? "Tɔ bi" : "Restock"}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {bigDebts.length > 0 && (
            <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
              {sectionHead(isBn ? "Aka akɛseɛ" : "Big customer debts", bigDebts.length, seeAll("dues"))}
              <div className="divide-y divide-nv-100">
                {bigDebts.slice(0, SHOW_MAX).map(c => (
                  <button
                    key={c.id}
                    onClick={() => setScreen("dues")}
                    className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{c.name}</div>
                      <div className="text-xs text-ink/50 truncate mt-0.5">
                        {c.dueSince ? `${isBn ? "Efi" : "Since"} ${c.dueSince}` : c.phone}
                      </div>
                    </div>
                    <span className="num text-sm font-bold text-ink flex-shrink-0">{formatTaka(Math.round(c.due))}</span>
                    <ChevronRight size={16} className="text-ink/25 flex-shrink-0" />
                  </button>
                ))}
              </div>
              <div className="px-4 py-2.5 border-t border-nv-100 text-xs text-ink/55 flex items-center justify-between gap-3">
                <span className="truncate">
                  {isBn ? "Nyinaa" : "Together"} <span className="num font-semibold text-ink">{formatTaka(Math.round(bigDebtTotal))}</span> ·{" "}
                  {isBn ? "Botae" : "Limit"} <span className="num">{formatTaka(dueLimit)}</span>
                </span>
                <button onClick={openLimit} className="font-semibold text-em-700 hover:text-em-800 cursor-pointer whitespace-nowrap">
                  {isBn ? "Sesa" : "Change"}
                </button>
              </div>
            </div>
          )}

          {moneyRows.length > 0 && (
            <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
              {sectionHead(isBn ? "Sika" : "Money", moneyRows.length)}
              <div className="divide-y divide-nv-100">
                {moneyRows.map(m => (
                  <button
                    key={m.id}
                    onClick={() => setScreen(m.target)}
                    className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{m.title}</div>
                      <div className="text-xs text-ink/50 truncate mt-0.5">{m.detail}</div>
                    </div>
                    <span className="num text-sm font-bold text-ink flex-shrink-0">
                      {m.amount < 0 ? "−" : ""}
                      {formatTaka(Math.round(Math.abs(m.amount)))}
                    </span>
                    <ChevronRight size={16} className="text-ink/25 flex-shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-nv-200 divide-y divide-nv-100 overflow-hidden max-w-3xl">
          {rules.map(rule => {
            const c = CHECKS[rule.type];
            const hint =
              rule.type === "high_due"
                ? `${isBn ? "Adetɔfoɔ a wɔka" : "Customers owing"} ${formatTaka(dueLimit)}+`
                : isBn ? c.hintBn : c.hintEn;
            return (
              <div key={rule.id}>
                <button
                  role="switch"
                  aria-checked={rule.enabled}
                  onClick={() => toggleMonitoringRule(rule.id)}
                  className="w-full px-4 py-3.5 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer"
                >
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-ink">{isBn ? c.bn : c.en}</div>
                    <div className="text-xs text-ink/50 truncate">{hint}</div>
                  </div>
                  <span className={`w-10 h-6 rounded-full relative flex-shrink-0 transition-colors ${rule.enabled ? "bg-em-600" : "bg-nv-300"}`}>
                    <span
                      className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                        rule.enabled ? "translate-x-4" : ""
                      }`}
                    />
                  </span>
                </button>
                {rule.type === "high_due" && rule.enabled && (
                  <button
                    onClick={openLimit}
                    className="w-full px-4 py-2.5 -mt-1 flex items-center justify-between gap-3 text-left hover:bg-nv-50 cursor-pointer"
                  >
                    <span className="text-xs text-ink/55">{isBn ? "Aka botae" : "Debt limit"}</span>
                    <span className="flex items-center gap-1 text-xs font-semibold text-ink">
                      <span className="num">{formatTaka(dueLimit)}</span>
                      <ChevronRight size={14} className="text-ink/25" />
                    </span>
                  </button>
                )}
              </div>
            );
          })}
          <div className="px-4 py-3 text-xs text-ink/50 bg-nv-50/60">
            {isBn
              ? "Nhwehwɛmu yi fi wo nneɛma, aka, akontaa ne tɔn ankasa mu."
              : "These checks run on your real stock, dues, accounts and sales every time you open the app."}
          </div>
        </div>
      )}

      {/* ---------------- Debt limit ---------------- */}
      <BottomSheet
        open={showLimit}
        onClose={() => setShowLimit(false)}
        title={isBn ? "Aka botae" : "Debt limit"}
        subtitle={isBn ? "Kyerɛ me sɛ obi ka boro eyi" : "Warn me when a customer owes this much or more"}
        footer={
          <button
            onClick={saveLimit}
            disabled={!(tempNum > 0)}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
          >
            <Check size={18} /> {isBn ? "Kora" : "Save limit"}
          </button>
        }
      >
        <label className="block text-xs font-semibold text-ink/70 mb-1.5">{isBn ? "Sika dodoɔ" : "Amount"}</label>
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/45 font-semibold">₵</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            value={tempLimit}
            onChange={e => setTempLimit(e.target.value)}
            className="w-full h-14 pl-8 pr-3 bg-nv-50 border border-nv-200 rounded-xl text-ink font-bold num focus:bg-white focus:border-em-600 focus:outline-hidden"
            style={{ fontSize: 24 }}
          />
        </div>
        <div className="flex gap-2 mt-3">
          {[200, 500, 1000, 2000].map(v => (
            <button
              key={v}
              onClick={() => setTempLimit(String(v))}
              className={`flex-1 h-9 rounded-lg border text-xs font-semibold num cursor-pointer ${
                tempNum === v ? "border-em-600 bg-em-50 text-em-800" : "border-nv-200 bg-white text-ink/70 hover:bg-nv-50"
              }`}
            >
              {formatTaka(v)}
            </button>
          ))}
        </div>
        <div className="mt-4 text-xs text-ink/55">
          {tempNum > 0 ? (
            <>
              <span className="num font-semibold text-ink">{tNum(previewCount)}</span>{" "}
              {isBn ? "adetɔfoɔ ka saa dodoɔ yi anaa boro" : previewCount === 1 ? "customer owes this much or more" : "customers owe this much or more"}
            </>
          ) : (
            isBn ? "Hyɛ sika dodoɔ" : "Enter an amount"
          )}
        </div>
      </BottomSheet>
    </div>
  );
}
