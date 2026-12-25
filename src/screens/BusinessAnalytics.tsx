import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { BarChart, Bar, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { useApp, cleanProductName, isReturn, paymentLabel } from "../context/AppContext";
import { useKept } from "../context/Trail";
import PeriodTabs, { type PeriodChoice } from "../components/PeriodTabs";
import { periodRange } from "../components/PeriodSheet";
import { daysInRange, rangeText } from "../components/DateRangeCalendar";
import BottomSheet from "../components/BottomSheet";
import DonutBreakdown from "../components/DonutBreakdown";
import { inRange, recordTime, startOfDay, lastDaysRange, isNonOperationalExpense, itemMatchesProduct, DateRange, saleCost as bookedCost, saleVat } from "../utils/erpCalculations";
import { otherProfitItems } from "../utils/financialStatements";
import { useBooks } from "../context/useBooks";

interface BusinessAnalyticsProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

const TWI_DAYS = ["Kwa", "Dwo", "Bena", "Wuku", "Yaw", "Fi", "Mem"];
const DAY = 24 * 60 * 60 * 1000;

/**
 * Sales & profit for a chosen period — every number comes from recorded sales
 * and shop expenses, compared with the equal period before.
 */
export default function BusinessAnalytics({ lang }: BusinessAnalyticsProps) {
  const { sales, products, expenses, tNum, formatTaka } = useApp();
  const books = useBooks();
  const isBn = lang === "bn";
  const [period, setPeriod] = useKept<PeriodChoice>("analytics.period", 7);
  const [sheet, setSheet] = useState<null | "profit" | "items">(null);

  const todayStart = startOfDay(new Date()).getTime();
  // The days picked under "Custom", or null on a usual span
  const custom = typeof period === "number" ? null : period;
  const days = typeof period === "number" ? period : daysInRange(period.from, period.to);
  const range: DateRange = custom ? periodRange(custom) : days === 1 ? { start: todayStart, end: todayStart + DAY } : lastDaysRange(days);
  const prevRange: DateRange = { start: range.start - (range.end - range.start), end: range.start };
  const periodSales = sales.filter(s => inRange(recordTime(s), range));
  const prevSales = sales.filter(s => inRange(recordTime(s), prevRange));

  // Cost of what was sold: the same rule as the Profit & Loss statement.
  const saleCost = (s: (typeof sales)[number]) => bookedCost(s);

  const income = periodSales.reduce((sum, s) => sum + s.grandTotal, 0);
  const prevIncome = prevSales.reduce((sum, s) => sum + s.grandTotal, 0);
  const change = prevIncome > 0 ? ((income - prevIncome) / prevIncome) * 100 : null;
  const stockCost = periodSales.reduce((sum, s) => sum + saleCost(s), 0);
  // VAT inside the totals is collected for GRA, so it is not profit
  const vatInSales = periodSales.reduce((sum, s) => sum + saleVat(s), 0);
  // Family / personal spending is the owner's drawing, not a shop cost.
  const shopCosts = expenses
    .filter(e => !isNonOperationalExpense(e) && inRange(recordTime(e), range))
    .reduce((sum, e) => sum + e.amount, 0);
  // Everything else the Profit & Loss counts for these days (stock lost, loan interest, other income…)
  const otherItems = otherProfitItems(books, range);
  const profit = income - vatInSales - stockCost - shopCosts + otherItems;
  const margin = income > 0 ? (profit / income) * 100 : 0;
  // Goods that came back lower the income, but are no sales of their own
  const saleCount = periodSales.filter(s => !isReturn(s)).length;
  const avgSale = saleCount ? Math.round(income / saleCount) : 0;
  const onCredit = periodSales.reduce((sum, s) => sum + (s.due || 0), 0);


  // Chart: one bar per day up to a month, one bar per week beyond that.
  // One day alone is shown at the end of its week.
  const weekly = days > 31;
  const bucket = weekly ? 7 * DAY : DAY;
  const bars = weekly ? Math.ceil(days / 7) : custom && days > 1 ? days : Math.max(7, days);
  const lastStart = range.end - bucket;
  const chartData = Array.from({ length: bars }, (_, idx) => {
    const from = lastStart - (bars - 1 - idx) * bucket;
    const end = from + bucket;
    // The first week of picked days can be a short one
    const start = weekly ? Math.max(from, range.start) : from;
    const d = new Date(start);
    const isToday = start === todayStart;
    const label = weekly
      ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
      : bars === 7
        ? isToday
          ? isBn ? "Ɛnnɛ" : "Today"
          : isBn ? TWI_DAYS[d.getDay()] : d.toLocaleDateString("en-US", { weekday: "short" })
        : String(d.getDate());
    return {
      key: start,
      label,
      sales: Math.round(
        sales.filter(s => inRange(recordTime(s), { start, end })).reduce((sum, s) => sum + s.grandTotal, 0)
      ),
      // The dark bar: the one with today in it, or the one day that was picked
      isLast: idx === bars - 1 && (end > todayStart || days === 1),
    };
  });

  const productStats = products
    .map(p => {
      let qty = 0;
      let revenue = 0;
      periodSales.forEach(s =>
        s.items.forEach(i => {
          if (!itemMatchesProduct(i, p)) return;
          qty += i.qty;
          revenue += i.price * i.qty;
        })
      );
      return { id: p.id, name: p.name, nameBn: p.nameBn, category: p.category, qty, revenue };
    })
    .filter(p => p.qty > 0)
    .sort((a, b) => b.revenue - a.revenue);

  const itemRevenue = productStats.reduce((sum, p) => sum + p.revenue, 0);
  const pct = (v: number, of = itemRevenue) => (of > 0 ? Math.round((v / of) * 100) : 0);
  const topProducts = productStats.slice(0, 5);
  const categories = Array.from(
    productStats.reduce((m, p) => m.set(p.category, (m.get(p.category) || 0) + p.revenue), new Map<string, number>())
  )
    .sort((a, b) => b[1] - a[1]);
  // Stable colour per category, whatever the period shows.
  const categoryOrder = Array.from(new Set(products.map(p => p.category))).sort();

  // How customers paid — credit shows only the unpaid part.
  const payments = Array.from(
    periodSales.reduce((m, s) => {
      const paidPart = s.paymentMethod === "due" ? 0 : s.grandTotal - (s.due || 0);
      if (paidPart) m.set(s.paymentMethod, (m.get(s.paymentMethod) || 0) + paidPart);
      if (s.due) m.set("due", (m.get("due") || 0) + s.due);
      return m;
    }, new Map<string, number>())
  )
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);

  const shortMoney = (v: number) => (v >= 1000 ? `${Number((v / 1000).toFixed(1))}k` : String(v));
  const money = (v: number) => formatTaka(Math.round(v));
  const productName = (p: { name: string; nameBn?: string }) => (isBn ? p.nameBn || cleanProductName(p.name) : cleanProductName(p.name));
  const empty = (
    <div className="px-4 py-8 text-center text-sm text-ink/55">{isBn ? "Tɔn biara nni bere yi mu" : "No sales in this period"}</div>
  );
  const cardHead = (title: string, right?: React.ReactNode) => (
    <div className="px-4 py-3 border-b border-nv-100 flex items-center justify-between gap-3">
      <h3 className="font-display font-bold text-sm text-ink">{title}</h3>
      {right}
    </div>
  );
  const productRow = (p: (typeof productStats)[number], idx: number) => (
    <div key={p.id} className="px-4 py-3 flex items-center gap-3">
      <span className="num w-5 text-xs font-semibold text-ink/40 flex-shrink-0">{tNum(idx + 1)}</span>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-semibold text-ink truncate">{productName(p)}</div>
        <div className="text-xs text-ink/50">
          {isBn ? "Atɔn" : "Sold"} <span className="num">{tNum(Math.round(p.qty * 10) / 10)}</span>
        </div>
      </div>
      <div className="text-right flex-shrink-0">
        <div className="num text-sm font-bold text-ink">{money(p.revenue)}</div>
        <div className="num text-xs text-ink/45">{tNum(pct(p.revenue))}%</div>
      </div>
    </div>
  );
  const plLine = (label: string, value: number, opts: { minus?: boolean; total?: boolean; hint?: string } = {}) => (
    <div className={`flex items-center justify-between gap-3 py-3 ${opts.total ? "" : "border-b border-nv-100"}`}>
      <div className="min-w-0">
        <div className={`text-sm ${opts.total ? "font-bold text-ink" : "text-ink/75"}`}>{label}</div>
        {opts.hint && <div className="text-xs text-ink/45 mt-0.5">{opts.hint}</div>}
      </div>
      <div
        className={`num flex-shrink-0 ${
          opts.total ? `text-lg font-bold ${value < 0 ? "text-ink" : "text-em-700"}` : "text-sm font-semibold text-ink"
        }`}
      >
        {opts.minus ? "− " : value < 0 ? "−" : ""}
        {money(Math.abs(value))}
      </div>
    </div>
  );

  return (
    <div className="max-w-4xl mx-auto p-3 sm:p-5 space-y-4 pb-6 lg:pb-8">
      {/* Period */}
      <PeriodTabs
        lang={lang}
        value={period}
        onChange={setPeriod}
        options={[
          { days: 1, label: "Today", labelBn: "Ɛnnɛ" },
          { days: 7, label: "Week", labelBn: "Dapɛn" },
          { days: 30, label: "Month", labelBn: "Bosome" },
        ]}
      />

      {/* Summary */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
        <div className="grid grid-cols-3 divide-x divide-nv-100">
          <div className="p-3.5 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60 truncate">{isBn ? "Tɔn" : "Sales"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{money(income)}</div>
            <div className="text-xs text-ink/55 mt-1.5 truncate">
              {isBn ? "Nsakraeɛ" : "Change"}{" "}
              {change === null ? (
                <span className="text-ink/40">—</span>
              ) : (
                <span className={`num font-semibold ${change >= 0 ? "text-em-700" : "text-ink"}`}>
                  {change >= 0 ? "+" : "−"}
                  {tNum(Math.abs(change).toFixed(0))}%
                </span>
              )}
            </div>
          </div>
          <button onClick={() => setSheet("profit")} className="p-3.5 sm:p-5 min-w-0 text-left flex flex-col justify-start hover:bg-nv-50 cursor-pointer">
            <div className="text-[13px] font-medium text-ink/60 flex items-center gap-0.5">
              <span className="truncate">{isBn ? "Mfasoɔ" : "Profit"}</span>
              <ChevronRight size={14} className="text-ink/40 flex-shrink-0" />
            </div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">
              {profit < 0 ? "−" : ""}
              {money(Math.abs(profit))}
            </div>
            <div className="text-xs text-ink/55 mt-1.5 truncate">
              {isBn ? "Mfasoɔ %" : "Margin"} <span className="num font-semibold text-ink">{tNum(margin.toFixed(0))}%</span>
            </div>
          </button>
          <div className="p-3.5 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60 truncate">{isBn ? "Ntɔdeɛ" : "Orders"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{tNum(saleCount)}</div>
            <div className="text-xs text-ink/55 mt-1.5 truncate">
              {isBn ? "Biara" : "Avg"} <span className="num font-semibold text-ink">{money(avgSale)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Sales chart */}
      <div className="bg-white rounded-2xl border border-nv-200 p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-display font-bold text-sm text-ink">
            {weekly ? (isBn ? "Dapɛn biara tɔn" : "Weekly sales") : isBn ? "Da biara tɔn" : "Daily sales"}
          </h3>
          <span className="text-xs text-ink/50">
            {custom
              ? rangeText(chartData[0].key, range.end - DAY)
              : isBn ? `Nna ${bars} a atwam` : `Last ${bars} days`}
          </span>
        </div>
        <div className="h-44 sm:h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 4, right: 0, left: -18, bottom: 0 }}>
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: "#64748B" }}
                axisLine={false}
                tickLine={false}
                interval={bars <= 7 ? 0 : weekly ? Math.ceil(bars / 7) - 1 : Math.ceil(bars / 8) - 1}
              />
              <YAxis tick={{ fontSize: 10, fill: "#94A3B8" }} tickFormatter={shortMoney} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: "#F1F5F9" }}
                formatter={(v: any) => [formatTaka(Number(v)), isBn ? "Tɔn" : "Sales"]}
                contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }}
              />
              <Bar dataKey="sales" radius={[4, 4, 0, 0]} maxBarSize={28}>
                {chartData.map(d => (
                  <Cell key={d.key} fill={d.isLast ? "#15803D" : "#86EFAC"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 items-start">
        {/* Best sellers */}
        <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
          {cardHead(isBn ? "Nneɛma a ɛtɔn pa ara" : "Best sellers", <span className="text-xs text-ink/50">{isBn ? "Sika a aba" : "By sales"}</span>)}
          {topProducts.length === 0 ? (
            empty
          ) : (
            <>
              <div className="divide-y divide-nv-100">{topProducts.map(productRow)}</div>
              {productStats.length > topProducts.length && (
                <button
                  onClick={() => setSheet("items")}
                  className="w-full px-4 py-2.5 border-t border-nv-100 text-xs font-semibold text-em-700 hover:bg-nv-50 cursor-pointer"
                >
                  {isBn ? `Hwɛ ne nyinaa (${tNum(productStats.length)})` : `See all ${tNum(productStats.length)} items`}
                </button>
              )}
            </>
          )}
        </div>

        {/* Categories */}
        <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
          {cardHead(isBn ? "Akuo" : "Categories", <span className="text-xs text-ink/50">{isBn ? "Tɔn mu kyɛfa" : "Share of sales"}</span>)}
          {categories.length === 0 ? (
            empty
          ) : (
            <div className="px-4 py-4">
              <DonutBreakdown
                items={categories.map(([name, rev]) => ({ name, value: rev }))}
                order={categoryOrder}
                centerLabel={isBn ? "Tɔn" : "Sales"}
                centerValue={money(categories.reduce((s, [, rev]) => s + rev, 0))}
                format={v => money(v)}
                otherLabel={isBn ? "Afoforɔ" : "Other"}
              />
            </div>
          )}
        </div>

        {/* How customers paid */}
        <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
          {cardHead(isBn ? "Sɛdeɛ wɔtuaa ka" : "How customers paid")}
          {payments.length === 0 ? (
            empty
          ) : (
            <div className="divide-y divide-nv-100">
              {payments.map(([method, amount]) => (
                <div key={method} className="px-4 py-3 flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-ink truncate">
                    {method === "due" ? (isBn ? "Ɛka (wɔntuaa ɛ)" : "On credit (not paid yet)") : paymentLabel(method)}
                  </span>
                  <span className="num text-sm flex-shrink-0">
                    <span className={`font-semibold ${method === "due" ? "text-ink" : "text-ink"}`}>{money(amount)}</span>
                    <span className="text-xs text-ink/45"> · {tNum(pct(amount, income))}%</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Profit breakdown */}
      <BottomSheet
        open={sheet === "profit"}
        onClose={() => setSheet(null)}
        title={isBn ? "Sɛdeɛ mfasoɔ no ba" : "How profit adds up"}
      >
        <div className="px-1">
          {plLine(isBn ? "Tɔn" : "Sales", income, {
            hint: isBn ? `Tɔn ${tNum(saleCount)}` : `Sales ${tNum(saleCount)}`,
          })}
          {vatInSales > 0 &&
            plLine("VAT", vatInSales, {
              minus: true,
              hint: isBn ? "GRA de" : "Collected for GRA",
            })}
          {plLine(isBn ? "Nneɛma no boɔ" : "Cost of items sold", stockCost, {
            minus: true,
            hint: isBn ? "Deɛ wotɔɔ no" : "What you paid for them",
          })}
          {plLine(isBn ? "Dwumadie ka" : "Shop costs", shopCosts, {
            minus: true,
            hint: isBn ? "Fie ka nka ho" : "Rent, light, transport… (not personal)",
          })}
          {Math.abs(otherItems) > 0.005 &&
            plLine(isBn ? "Nneɛma foforɔ" : otherItems < 0 ? "Other costs" : "Other income", Math.abs(otherItems), {
              minus: otherItems < 0,
              hint: isBn ? "Akorae, bosea, adwinnadeɛ…" : "Stock lost, loans, equipment…",
            })}
          {plLine(isBn ? "Mfasoɔ" : "Profit", profit, { total: true })}
        </div>
        {onCredit > 0 && (
          <p className="mt-3 rounded-xl bg-nv-50 border border-nv-200 px-3 py-2.5 text-xs text-ink/60">
            {isBn ? (
              <>
                <span className="num font-semibold text-ink">{money(onCredit)}</span> wɔ tɔn yi mu yɛ ɛka a wɔntuaa ɛ.
              </>
            ) : (
              <>
                <span className="num font-semibold text-ink">{money(onCredit)}</span> of these sales is on credit and not paid yet.
              </>
            )}
          </p>
        )}
      </BottomSheet>

      {/* All items sold */}
      <BottomSheet
        open={sheet === "items"}
        onClose={() => setSheet(null)}
        title={isBn ? "Nneɛma a atɔn" : "Items sold"}
      >
        <div className="-mx-4 sm:-mx-5 divide-y divide-nv-100">{productStats.map(productRow)}</div>
      </BottomSheet>
    </div>
  );
}
