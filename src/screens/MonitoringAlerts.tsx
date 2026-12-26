import { useMemo, useState, type ReactNode } from "react";
import { Check, Wallet } from "lucide-react";
import { useApp, cleanProductName, MonitoringRule } from "../context/AppContext";
import { useKept } from "../context/Trail";
import BottomSheet from "../components/BottomSheet";
import PlainPage, { Figure, ListRow, Thumb, UTabs, counted, plain } from "../components/PlainPage";
import { initialsOf } from "../utils/avatar";
import { inRange, recordTime, startOfDay, monthRange, summarizeNonOperationalExpenses } from "../utils/erpCalculations";

interface MonitoringAlertsProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

/** The checks this screen can actually run against the shop's own data. */
const CHECKS: Record<MonitoringRule["type"], { en: string; bn: string }> = {
  low_stock: { en: "Low stock", bn: "Nneɛma a ɛreyɛ asa" },
  high_due: { en: "Big customer debts", bn: "Aka akɛseɛ" },
  cash_discrepancy: { en: "Money warnings", bn: "Sika ho kɔkɔbɔ" },
  daily_profit_sms: { en: "Today's summary", bn: "Ɛnnɛ nsɛm tiawa" },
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
  const [tab, setTab] = useKept<"attention" | "checks">("alerts.tab", "attention");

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
        title: isBn ? "Ankasa ne abusua sika" : "Family & personal",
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

  /** A list with its name and how many it holds; `target` is the page with all of them. */
  const section = (title: string, count: number, lines: ReactNode, target?: string) => (
    <section className="min-w-0">
      <div className={plain.section}>
        <h2>
          {title} · <span className="num">{tNum(count)}</span>
        </h2>
        {target ? (
          <button onClick={() => setScreen(target)} className={plain.link}>
            {isBn ? "Hwɛ ne nyinaa" : "See all"}
          </button>
        ) : null}
      </div>
      <div className={`${plain.list} mt-2.5`}>{lines}</div>
    </section>
  );

  return (
    <PlainPage wide>
      <UTabs
        fit
        items={[
          { id: "attention", label: counted(isBn ? "Hwɛ" : "To check", tNum(attention)) },
          { id: "checks", label: counted(isBn ? "Nhwehwɛmu" : "Checks", `${tNum(onCount)}/${tNum(rules.length)}`) },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "attention" ? (
        <>
          {ruleOn("daily_profit_sms") && (
            <Figure big label={isBn ? "Ɛnnɛ tɔn" : "Sales today"}>
              {formatTaka(Math.round(todayIncome))}
            </Figure>
          )}
          {attention === 0 && (
            <div className="py-8 text-center">
              <div className="text-[15px] text-ink">{isBn ? "Biribiara nhia seesei" : "Nothing needs you right now"}</div>
              {onCount === 0 ? <div className={plain.sub}>{isBn ? "Nhwehwɛmu nyinaa adum" : "All checks are switched off"}</div> : null}
            </div>
          )}
          <div className="flex flex-col gap-5 empty:hidden lg:grid lg:grid-cols-2 lg:gap-x-10 lg:items-start">
            {lowStock.length > 0 &&
              section(
                isBn ? CHECKS.low_stock.bn : CHECKS.low_stock.en,
                lowStock.length,
                lowStock.slice(0, SHOW_MAX).map(p => (
                  <ListRow
                    key={p.id}
                    pic={<Thumb src={p.image} />}
                    name={cleanProductName(p.name)}
                    sub={`${p.stock <= 0 ? (isBn ? "Asa koraa" : "Out of stock") : isBn ? `Aka ${tNum(Math.round(p.stock * 10) / 10)}` : `${tNum(Math.round(p.stock * 10) / 10)} left`} · ${isBn ? "Kakra koraa" : "Min"} ${tNum(p.min)}`}
                    value={<span className="text-sm text-em-700">{isBn ? "Tɔ bi" : "Restock"}</span>}
                    onClick={() => setScreen("advisory")}
                  />
                )),
                "advisory"
              )}

            {bigDebts.length > 0 &&
              section(
                isBn ? CHECKS.high_due.bn : CHECKS.high_due.en,
                bigDebts.length,
                <>
                  {bigDebts.slice(0, SHOW_MAX).map(c => (
                    <ListRow
                      key={c.id}
                      pic={<span className={plain.avatar}>{initialsOf(c.name)}</span>}
                      name={isBn ? c.nameBn : c.name}
                      sub={c.dueSince ? `${isBn ? "Efi" : "Since"} ${c.dueSince}` : c.phone}
                      value={formatTaka(Math.round(c.due))}
                      onClick={() => setScreen("dues")}
                      leads
                    />
                  ))}
                  <div className="flex items-baseline justify-between gap-3 pt-3 text-[13px] text-ink/60">
                    <span className="min-w-0 truncate">
                      {isBn ? "Nyinaa" : "Together"} <span className="num font-medium text-ink">{formatTaka(Math.round(bigDebtTotal))}</span> ·{" "}
                      {isBn ? "Botae" : "Limit"} <span className="num">{formatTaka(dueLimit)}</span>
                    </span>
                    <button onClick={openLimit} className={`${plain.link} -my-2 -mr-2 p-2`}>
                      {isBn ? "Sesa" : "Change"}
                    </button>
                  </div>
                </>,
                "dues"
              )}

            {moneyRows.length > 0 &&
              section(
                isBn ? "Sika" : "Money",
                moneyRows.length,
                moneyRows.map(m => (
                  <ListRow
                    key={m.id}
                    pic={
                      <span className={plain.avatar}>
                        <Wallet size={17} strokeWidth={1.75} />
                      </span>
                    }
                    name={m.title}
                    sub={m.detail}
                    value={`${m.amount < 0 ? "−" : ""}${formatTaka(Math.round(Math.abs(m.amount)))}`}
                    onClick={() => setScreen(m.target)}
                    leads
                  />
                ))
              )}
          </div>
        </>
      ) : (
        <div className="-mt-5">
          {rules.map(rule => (
            <div key={rule.id} className="border-b border-nv-100">
              <button
                role="switch"
                aria-checked={rule.enabled}
                onClick={() => toggleMonitoringRule(rule.id)}
                className="w-full h-14 flex items-center gap-3 text-left text-[15px] text-ink cursor-pointer"
              >
                <span className="flex-1 min-w-0 truncate">{isBn ? CHECKS[rule.type].bn : CHECKS[rule.type].en}</span>
                <span className={`w-10 h-6 rounded-full p-0.5 flex-shrink-0 transition-colors ${rule.enabled ? "bg-em-700" : "bg-nv-300"}`}>
                  <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${rule.enabled ? "translate-x-4" : ""}`} />
                </span>
              </button>
              {rule.type === "high_due" && rule.enabled && (
                <button onClick={openLimit} className="w-full -mt-2 pb-3.5 flex items-center justify-between gap-3 text-[13px] text-ink/60 text-left cursor-pointer">
                  <span>
                    {isBn ? "Aka botae" : "Debt limit"} <span className="num ml-1 font-medium text-ink">{formatTaka(dueLimit)}</span>
                  </span>
                  <span className={plain.link}>{isBn ? "Sesa" : "Change"}</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* ---------------- Debt limit ---------------- */}
      <BottomSheet
        open={showLimit}
        onClose={() => setShowLimit(false)}
        title={isBn ? "Aka botae" : "Debt limit"}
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
    </PlainPage>
  );
}
