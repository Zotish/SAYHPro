import { useState } from "react";
import { useApp, cleanProductName, isReturn, paymentLabel } from "../context/AppContext";
import { useKept } from "../context/Trail";
import PeriodTabs, { type PeriodChoice } from "../components/PeriodTabs";
import { periodRange } from "../components/PeriodSheet";
import { daysInRange, rangeText } from "../components/DateRangeCalendar";
import BottomSheet from "../components/BottomSheet";
import PlainPage, { Figure, ListRow, Thumb, plain } from "../components/PlainPage";
import RingList, { RingTotal } from "../components/RingList";
import TapBars from "../components/TapBars";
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
/** Every way to pay, in a fixed order, so that each keeps its own colour in the ring. */
const PAY_ORDER = ["card", "due", "cash", "bkash", "rocket", "nagad"];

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
  const change = prevIncome > 0 ? Math.round(((income - prevIncome) / prevIncome) * 100) : null;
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
  // With many bars only some have a word under them, counted back from the last
  const step = Math.ceil(bars / 7);
  const chartData = Array.from({ length: bars }, (_, idx) => {
    const from = lastStart - (bars - 1 - idx) * bucket;
    const end = from + bucket;
    // The first week of picked days can be a short one
    const start = weekly ? Math.max(from, range.start) : from;
    const d = new Date(start);
    const today = !weekly && start === todayStart;
    const weekday = isBn ? TWI_DAYS[d.getDay()] : d.toLocaleDateString("en-US", { weekday: "short" });
    const word = today
      ? isBn ? "Ɛnnɛ" : "Today"
      : weekly
      ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
      : bars === 7
      ? weekday
      : String(d.getDate());
    const amount = Math.round(sales.filter(s => inRange(recordTime(s), { start, end })).reduce((sum, s) => sum + s.grandTotal, 0));
    return {
      key: start,
      tick: (bars - 1 - idx) % step === 0 ? word : "",
      name: today ? word : weekly ? rangeText(start, end - DAY) : `${weekday}, ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`,
      amount: formatTaka(amount),
      values: [amount],
      now: today,
    };
  });
  // The dark bar: the one with today in it, or the one day that was picked
  const dark = range.end > todayStart || days === 1 ? bars - 1 : undefined;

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
      return { id: p.id, name: p.name, nameBn: p.nameBn, image: p.image, category: p.category, qty, revenue };
    })
    .filter(p => p.qty > 0)
    .sort((a, b) => b.revenue - a.revenue);

  const itemRevenue = productStats.reduce((sum, p) => sum + p.revenue, 0);
  const pct = (v: number) => (itemRevenue > 0 ? Math.round((v / itemRevenue) * 100) : 0);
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
  const payName = (method: string) => (method === "due" ? (isBn ? "Ɛka" : "On credit") : paymentLabel(method));

  const money = (v: number) => formatTaka(Math.round(v));
  const productName = (p: { name: string; nameBn?: string }) => (isBn ? p.nameBn || cleanProductName(p.name) : cleanProductName(p.name));
  const productRow = (p: (typeof productStats)[number]) => {
    const qty = tNum(Math.round(p.qty * 10) / 10);
    return <ListRow key={p.id} tight pic={<Thumb src={p.image} />} name={productName(p)} sub={isBn ? `Atɔn ${qty}` : `${qty} sold`} value={money(p.revenue)} valueSub={`${tNum(pct(p.revenue))}%`} />;
  };
  const ring = (title: string, items: Array<{ name: string; value: number }>, order: string[]) => (
    <section className="min-w-0">
      <h2 className={`${plain.label} mb-3`}>{title}</h2>
      <RingList size={120} items={items} order={order} format={money} otherLabel={isBn ? "Afoforɔ" : "Other"}>
        <RingTotal>{money(items.reduce((sum, i) => sum + i.value, 0))}</RingTotal>
      </RingList>
    </section>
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
    <PlainPage wide>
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

      <div className="flex flex-col gap-3">
        <Figure
          big
          label={
            <>
              {isBn ? "Tɔn" : "Sales"}
              {custom ? <span className="num"> · {rangeText(custom.from, custom.to)}</span> : null}
              {/* Against the same number of days before */}
              {change === null ? null : (
                <span className={`num ml-1.5 ${change > 0 ? "text-em-700" : ""}`}>
                  {change > 0 ? "+" : change < 0 ? "−" : ""}
                  {tNum(Math.abs(change))}%
                </span>
              )}
            </>
          }
        >
          {money(income)}
        </Figure>
        <TapBars key={custom ? `${custom.from}-${custom.to}` : days} height={112} bars={chartData} dark={dark} />
      </div>

      <div className={plain.list}>
        <ListRow
          tight
          name={isBn ? "Mfasoɔ" : "Profit"}
          sub={`${isBn ? "" : "Margin "}${tNum(Math.round(margin))}%`}
          value={`${profit < 0 ? "−" : ""}${money(Math.abs(profit))}`}
          onClick={() => setSheet("profit")}
          leads
        />
        <ListRow tight name={isBn ? "Ntɔdeɛ" : "Orders"} sub={`${isBn ? "Biara" : "Average"} ${money(avgSale)}`} value={tNum(saleCount)} action={<span className="w-4" />} />
      </div>

      {productStats.length === 0 && payments.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink/55">{isBn ? "Tɔn biara nni bere yi mu" : "No sales in this period"}</p>
      ) : (
        <>
          <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:gap-x-10 lg:items-start">
            {categories.length > 0 && ring(isBn ? "Akuo" : "Categories", categories.map(([name, value]) => ({ name, value })), categoryOrder)}
            {payments.length > 0 && ring(isBn ? "Sɛdeɛ wɔtuaa ka" : "How customers paid", payments.map(([method, value]) => ({ name: payName(method), value })), PAY_ORDER.map(payName))}
          </div>
          {topProducts.length > 0 && (
            <section>
              <div className={plain.section}>
                <h2>{isBn ? "Nneɛma a ɛtɔn pa ara" : "Best sellers"}</h2>
                {productStats.length > topProducts.length && (
                  <button onClick={() => setSheet("items")} className={plain.link}>
                    {isBn ? "Hwɛ nyinaa" : "See all"} <span className="num">{tNum(productStats.length)}</span>
                  </button>
                )}
              </div>
              <div className={`${plain.list} mt-2.5`}>{topProducts.map(productRow)}</div>
            </section>
          )}
        </>
      )}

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
        <div className="-my-2.5">{productStats.map(productRow)}</div>
      </BottomSheet>
    </PlainPage>
  );
}
