import { ShoppingCart, Plus, Receipt, CreditCard, ChevronRight } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { calculateRestockAdvisory, isNonOperationalExpense, inRange, recordTime, startOfDay, monthRange, lastDaysRange, DateRange, saleCost as bookedCost, saleVat } from "../utils/erpCalculations";
import { otherProfitItems } from "../utils/financialStatements";
import { useBooks } from "../context/useBooks";
import { useApp } from "../context/AppContext";
import { useKept } from "../context/Trail";
import ProductThumb from "../components/ProductThumb";
import DonutBreakdown from "../components/DonutBreakdown";
import { paymentLabel } from "../context/AppContext";

interface DashboardProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
}

export default function Dashboard({ lang, setScreen }: DashboardProps) {
  const { sales, products, customers, expenses, accounts, settings, setCurrentInvoice, tNum, formatTaka } = useApp();
  const books = useBooks();
  const isBn = lang === "bn";

  const [period, setPeriod] = useKept<"today" | "week" | "month">("dashboard.period", "today");

  // The Today / This Week / This Month toggle drives every money figure and is
  // compared with the equal period just before it.
  const DAY = 24 * 60 * 60 * 1000;
  const todayStart = startOfDay(new Date()).getTime();
  const periodRange: DateRange =
    period === "today" ? { start: todayStart, end: todayStart + DAY } :
    period === "week" ? lastDaysRange(7) :
    { start: monthRange().start, end: todayStart + DAY };
  const previousRange: DateRange =
    period === "month"
      ? (() => {
          const now = new Date();
          const start = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
          return { start, end: Math.min(start + (periodRange.end - periodRange.start), periodRange.start) };
        })()
      : { start: periodRange.start - (periodRange.end - periodRange.start), end: periodRange.start };

  // Same cost rule as the Profit & Loss statement; VAT in the totals is GRA's, not profit
  const saleCost = (s: typeof sales[number]) => bookedCost(s) + saleVat(s);
  const periodSales = sales.filter(s => inRange(recordTime(s), periodRange));
  const previousSales = sales.filter(s => inRange(recordTime(s), previousRange));

  const totalSalesAmount = periodSales.reduce((sum, s) => sum + s.grandTotal, 0);
  const previousSalesAmount = previousSales.reduce((sum, s) => sum + s.grandTotal, 0);
  const salesChangePct = previousSalesAmount > 0 ? ((totalSalesAmount - previousSalesAmount) / previousSalesAmount) * 100 : null;
  // Family & personal spending is the owner's drawings, not a business cost
  const totalExpensesAmount = expenses
    .filter(e => !isNonOperationalExpense(e) && inRange(recordTime(e), periodRange))
    .reduce((sum, e) => sum + e.amount, 0);
  const totalCashBalance = accounts.reduce((sum, a) => sum + a.balance, 0);
  const totalCustomerDues = customers.reduce((sum, c) => sum + c.due, 0);

  const grossProfit = periodSales.reduce((sum, s) => sum + (s.grandTotal - saleCost(s)), 0);
  // Net profit is the Profit & Loss statement's figure for the same days
  const netProfit = grossProfit - totalExpensesAmount + otherProfitItems(books, periodRange);


  // Restock list from real selling rates (same as the Restock Advisory screen)
  const restock = calculateRestockAdvisory({ products, sales })
    .filter(a => a.tier === "urgent" || a.tier === "soon")
    .sort((a, b) => (a.tier === b.tier ? (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999) : a.tier === "urgent" ? -1 : 1));

  // Real last-7-days trend (sales and gross profit per day)
  const salesTrendData = Array.from({ length: 7 }, (_, idx) => {
    const start = todayStart - (6 - idx) * DAY;
    const daySales = sales.filter(s => inRange(recordTime(s), { start, end: start + DAY }));
    const d = new Date(start);
    const dayName = d.toLocaleDateString("en-US", { weekday: "short" });
    const twi = ["Kwa", "Dwo", "Bena", "Wuku", "Yaw", "Fi", "Mem"][d.getDay()];
    return {
      day: idx === 6 ? "Today" : dayName,
      dayBn: idx === 6 ? "Ɛnnɛ" : twi,
      sales: Math.round(daySales.reduce((sum, s) => sum + s.grandTotal, 0)),
      profit: Math.round(Math.max(0, daySales.reduce((sum, s) => sum + (s.grandTotal - saleCost(s)), 0))),
    };
  });

  const categoryItems = Array.from(new Set(products.map(p => p.category))).map(cat => ({
    name: cat,
    value: products.filter(p => p.category === cat).length,
  }));
  const categoryOrder = categoryItems.map(c => c.name).sort();
  const owingCount = customers.filter(c => c.due > 0).length;
  const profitRate = totalSalesAmount > 0 ? (netProfit / totalSalesAmount) * 100 : 0;

  const seg = (on: boolean) =>
    `pb-2 -mb-px text-xs border-b-2 cursor-pointer ${on ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"}`;
  const card = "bg-white rounded-2xl border border-nv-200";

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 sm:pt-5 space-y-4 sm:space-y-5 pb-24 lg:pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="font-display text-base sm:text-lg font-bold text-ink">{isBn ? "Adwumayɛ Nhwɛso" : "Business Overview"}</h1>
        <div className="flex items-center gap-2">
          <div className="inline-flex gap-4 border-b border-nv-200">
            {([
              { id: "today", en: "Today", bn: "Ɛnnɛ" },
              { id: "week", en: "This week", bn: "Dapɛn yi" },
              { id: "month", en: "This month", bn: "Bosome yi" },
            ] as const).map(p => (
              <button key={p.id} onClick={() => setPeriod(p.id)} className={seg(period === p.id)}>
                {isBn ? p.bn : p.en}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Summary */}
      <div className={card}>
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-nv-100 [&>*]:border-nv-100 [&>*:nth-child(odd)]:border-r lg:[&>*]:border-r lg:[&>*:last-child]:border-r-0 [&>*:nth-child(-n+2)]:border-b lg:[&>*:nth-child(-n+2)]:border-b-0">
          {[
            { label: isBn ? "Tɔn" : "Sales", value: formatTaka(totalSalesAmount) },
            { label: isBn ? "Mfasoɔ pɔtee" : "Net profit", value: formatTaka(netProfit), green: netProfit > 0 },
            { label: isBn ? "Sika & sikakorabea" : "Cash & bank", value: formatTaka(totalCashBalance) },
            { label: isBn ? "Atɔfoɔ aka" : "Customer dues", value: formatTaka(totalCustomerDues) },
          ].map(k => (
            <div key={k.label} className="p-4 sm:p-5 min-w-0">
              <div className="text-[13px] font-medium text-ink/60">{k.label}</div>
              <div className={`num text-lg sm:text-xl font-medium tracking-tight mt-1 truncate ${k.green ? "text-em-700" : "text-ink"}`}>{k.value}</div>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-2.5 border-t border-nv-100 text-xs text-ink/55 overflow-x-auto">
          <span className="whitespace-nowrap">
            {isBn ? "Tɔn" : "Orders"} <span className="num font-bold text-ink">{tNum(periodSales.length)}</span>
          </span>
          <span className="whitespace-nowrap">
            {isBn ? "Nsakraeɛ" : "Change"}{" "}
            {salesChangePct === null ? (
              <span className="font-bold text-ink">—</span>
            ) : (
              <span className={`num font-bold ${salesChangePct >= 0 ? "text-em-700" : "text-ink"}`}>
                {salesChangePct >= 0 ? "+" : "−"}
                {tNum(Math.abs(salesChangePct).toFixed(1))}%
              </span>
            )}
          </span>
          <span className="whitespace-nowrap">
            {isBn ? "Mfasoɔ %" : "Profit rate"} <span className="num font-bold text-ink">{tNum(profitRate.toFixed(0))}%</span>
          </span>
          <span className="whitespace-nowrap">
            {isBn ? "Wɔde ka" : "Owing"} <span className="num font-bold text-ink">{tNum(owingCount)}</span>
          </span>
        </div>
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {[
          { label: isBn ? "Tɔn foforɔ" : "New sale", icon: ShoppingCart, screen: "pos", main: true },
          { label: isBn ? "Fa adeɛ ka ho" : "Add product", icon: Plus, screen: "addproduct" },
          { label: isBn ? "Kyerɛw ka" : "Add expense", icon: Receipt, screen: "expenses" },
          { label: isBn ? "Gye aka" : "Collect due", icon: CreditCard, screen: "dues" },
        ].map(a => (
          <button
            key={a.screen}
            onClick={() => setScreen(a.screen)}
            className={`h-11 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer ${
              a.main ? "bg-em-700 hover:bg-em-800 text-white" : "bg-white border border-nv-200 hover:bg-nv-50 text-ink"
            }`}
          >
            <a.icon size={16} /> {a.label}
          </button>
        ))}
      </div>

      {/* Trend + categories */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        <div className={`lg:col-span-2 ${card} p-4 sm:p-5`}>
          <div className="flex items-center justify-between gap-3 mb-3">
            <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Nna 7" : "Last 7 days"}</h3>
            <div className="flex items-center gap-3 text-xs text-ink/70">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-em-600" /> {isBn ? "Tɔn" : "Sales"}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: "#2a78d6" }} /> {isBn ? "Mfasoɔ" : "Profit"}
              </span>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={salesTrendData} margin={{ top: 5, right: 5, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="dashSales" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#16A34A" stopOpacity={0.16} />
                    <stop offset="100%" stopColor="#16A34A" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#eef0f3" />
                <XAxis dataKey={isBn ? "dayBn" : "day"} tick={{ fontSize: 11, fill: "#6b7280" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: "#9ca3af" }} tickFormatter={v => tNum(v)} axisLine={false} tickLine={false} width={44} />
                <Tooltip
                  formatter={(v: any, name: any) => [formatTaka(Number(v)), name === "sales" ? (isBn ? "Tɔn" : "Sales") : isBn ? "Mfasoɔ" : "Profit"]}
                  contentStyle={{ borderRadius: 12, border: "1px solid #e5e7eb", fontSize: 12 }}
                />
                <Area type="monotone" dataKey="sales" stroke="#16A34A" strokeWidth={2} fill="url(#dashSales)" />
                <Area type="monotone" dataKey="profit" stroke="#2a78d6" strokeWidth={2} fill="none" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={`${card} p-4 sm:p-5`}>
          <h3 className="font-display font-bold text-sm text-ink mb-3">{isBn ? "Nkyekyɛmu" : "Categories"}</h3>
          <DonutBreakdown
            items={categoryItems}
            order={categoryOrder}
            centerLabel={isBn ? "Nneɛma" : "Items"}
            centerValue={tNum(products.length)}
            format={v => tNum(v)}
          />
        </div>
      </div>

      {/* Recent sales + restock */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        <div className={`lg:col-span-2 ${card} overflow-hidden`}>
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-nv-100">
            <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Tɔn a aba nnansa yi" : "Recent sales"}</h3>
            <button onClick={() => setScreen("reports")} className="text-xs font-semibold text-em-700 hover:text-em-800 cursor-pointer">
              {isBn ? "Hwɛ ne nyinaa" : "See all"}
            </button>
          </div>
          {sales.length === 0 ? (
            <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Tɔn biara nni hɔ." : "No sales yet."}</div>
          ) : (
            <div className="divide-y divide-nv-100">
              {sales.slice(0, 5).map(s => (
                <button
                  key={s.id}
                  onClick={() => {
                    setCurrentInvoice(s);
                    setScreen("invoice");
                  }}
                  className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer"
                >
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-ink truncate">{s.customer}</div>
                    <div className="text-xs text-ink/50 truncate mt-0.5">
                      {s.invoiceNo} · {isBn ? "Nneɛma" : "Items"} {tNum(s.items.length)} · {s.due > 0 ? (isBn ? "Aka" : "Owes") : paymentLabel(s.paymentMethod)}
                    </div>
                  </div>
                  <span className="num text-sm font-bold text-ink whitespace-nowrap">{formatTaka(s.grandTotal)}</span>
                  <ChevronRight size={16} className="text-ink/25 flex-shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={`${card} overflow-hidden`}>
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-nv-100">
            <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Deɛ wobɛtɔ" : "Restock"}</h3>
            <button onClick={() => setScreen("advisory")} className="text-xs font-semibold text-em-700 hover:text-em-800 cursor-pointer">
              {isBn ? "Hwɛ ne nyinaa" : "See all"}
            </button>
          </div>
          {restock.length === 0 ? (
            <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Biribiara nhia seesei." : "Nothing needs buying right now."}</div>
          ) : (
            <div className="divide-y divide-nv-100">
              {restock.slice(0, 5).map(a => {
                const p = products.find(x => x.id === a.productId);
                return (
                  <div key={a.productId} className="px-4 py-3 flex items-center gap-3">
                    <ProductThumb
                      src={p?.image}
                      alt={a.productName}
                      className="w-9 h-9 rounded-xl object-contain bg-nv-50 p-0.5 border border-nv-200/70 flex-shrink-0"
                      sizeClass="text-base"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{isBn ? p?.nameBn || a.productName : a.productName}</div>
                      <div className="text-xs text-ink/50 truncate mt-0.5">
                        <span className="font-semibold text-ink">{a.tier === "urgent" ? (isBn ? "Tɔ seesei" : "Buy now") : isBn ? "Dapɛn yi" : "This week"}</span> ·{" "}
                        {isBn ? "Aka" : "Left"} {tNum(Math.round(a.stock * 10) / 10)}
                      </div>
                    </div>
                    <span className="num text-sm font-bold text-ink whitespace-nowrap">
                      {isBn ? "Tɔ" : "Buy"} {tNum(a.suggestedQty)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
