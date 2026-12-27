import { useMemo, useState } from "react";
import { useApp, isReturn } from "./AppContext";
import { useBooks } from "./useBooks";
import { useBuyAdvice } from "./useBuyAdvice";
import { useKept } from "./Trail";
import { dayStart, daysInRange } from "../components/DateRangeCalendar";
import { REPORTS_TAB_KEY } from "../components/LimitAlertPopup";
import type { RingPart } from "../components/Ring";
import { dayWithoutYear, isNonOperationalExpense, saleCost, saleVat, lastDaysRange, monthRange } from "../utils/erpCalculations";
import { otherProfitItems } from "../utils/financialStatements";

export type Period = "day" | "week" | "month" | "custom";

/** The days a custom period covers, first and last, each kept as its midnight. */
export interface DayWindow {
  from: number;
  to: number;
}

/** Is the chart showing one specific day? Then it is drawn hour by hour. */
const isOneDay = (period: Period, custom: DayWindow) =>
  period === "day" || (period === "custom" && custom.from === custom.to);

export const PERIODS: Array<{ id: Period; label: string; labelBn: string }> = [
  { id: "day", label: "Today", labelBn: "Ɛnnɛ" },
  { id: "week", label: "Week", labelBn: "Dapɛn" },
  { id: "month", label: "Month", labelBn: "Bosome" },
  { id: "custom", label: "Custom", labelBn: "Custom" },
];

const DAY_MS = 24 * 60 * 60 * 1000;

// A debt older than this comes first: the same line as the credit-aging alert.
const OLD_DEBT_DAYS = 30;

// A ring has one piece per customer, item or bill while they can be told
// apart. Past that it shows the share that comes first, and the rest.
const MAX_RING_PIECES = 12;
export const ringPieces = (count: number, first: number): RingPart[] =>
  count <= MAX_RING_PIECES
    ? Array.from({ length: count }, (_, i) => ({ share: 1, tone: i < first ? "dark" : "light" }))
    : [
        { share: first, tone: "dark" },
        { share: count - first, tone: "light" },
      ];

const sameDay = (date: string, stamp: number) => {
  const d1 = new Date(date);
  const d2 = new Date(stamp);
  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return false;
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
};

const isWithinLastDays = (date: string, stamp: number, days: number) => {
  const t = new Date(date).getTime();
  if (isNaN(t)) return true;
  const target = new Date(stamp);
  const endOfDay = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate(),
    23,
    59,
    59,
    999
  ).getTime();
  const startOfDay = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate() - (days - 1),
    0,
    0,
    0,
    0
  ).getTime();
  return t >= startOfDay && t <= endOfDay;
};

const withinWeek = (date: string, stamp: number) => isWithinLastDays(date, stamp, 7);

const shortDate = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const weekdayName = (d: Date) => d.toLocaleDateString("en-US", { weekday: "short" });

/** When a sale was rung up: the exact stamp when it was kept, else the time printed on it. */
const saleTime = (s: { date: string; createdAt?: string; time?: string }): number | null => {
  if (s.createdAt) {
    const t = Date.parse(s.createdAt);
    if (!isNaN(t)) return t;
  }
  const d = new Date(s.date);
  const m = /^\s*(\d{1,2}):(\d{2})\s*(am|pm)?/i.exec(s.time || "");
  if (isNaN(d.getTime()) || !m) return null;
  let h = parseInt(m[1], 10) % 12;
  if (/pm/i.test(m[3] || "")) h += 12;
  d.setHours(h, parseInt(m[2], 10), 0, 0);
  return d.getTime();
};

/** 0 → "12 AM", 13 → "1 PM" */
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "AM" : "PM"}`;

/** The hour one bar stands for: "6–7 PM", "11 AM – 12 PM" */
const hourRange = (h: number) => {
  const next = (h + 1) % 24;
  return (h < 12) === (next < 12) && next !== 0
    ? `${h % 12 === 0 ? 12 : h % 12}–${hourLabel(next)}`
    : `${hourLabel(h)} – ${hourLabel(next)}`;
};

/** One bar of the sales chart. */
interface Bar {
  key: string;
  value: number;
  /** The same hour, day or week one period earlier, drawn light behind the bar. */
  before: number;
  /** Part of the chosen period (dark). The rest is there for comparison (light). */
  inPeriod: boolean;
  /** Label under the bar. A long chart labels only its first, middle and last bar. */
  tick?: string;
  /** What the bar stands for, shown when it is tapped. */
  full: string;
}

/**
 * Sales for the chosen period, oldest first: a bar an hour for a single day, a
 * bar a day up to a month, a bar a week up to four months, a bar a calendar
 * month beyond that. The dark bars always add up to the period's income.
 * Each bar also carries the period before it: yesterday's same hour, the same
 * day a week or a month earlier, the same stretch of a custom period.
 */
function salesBars(
  sales: Array<{ date: string; grandTotal: number; createdAt?: string; time?: string }>,
  period: Period,
  custom: DayWindow,
  now: number,
  todayWord: string
): Bar[] {
  const t = new Date(now);
  const dayAgo = (k: number) => new Date(t.getFullYear(), t.getMonth(), t.getDate() - k);
  const today0 = dayAgo(0).getTime();
  /** How many days back a midnight stamp is: today is 0. */
  const daysAgo = (stamp: number) => Math.round((today0 - dayStart(stamp)) / DAY_MS);

  // One single day: a bar an hour, midnight to midnight, side by side.
  if (isOneDay(period, custom)) {
    const theDay = period === "day" ? today0 : custom.from;
    const that = new Date(theDay);
    const dayBefore = new Date(that.getFullYear(), that.getMonth(), that.getDate() - 1).getTime();
    const byHour = new Array<number>(24).fill(0);
    const byHourBefore = new Array<number>(24).fill(0);
    for (const s of sales) {
      const d = new Date(s.date);
      if (isNaN(d.getTime())) continue;
      const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      if (day !== theDay && day !== dayBefore) continue;
      const when = saleTime(s);
      if (when === null) continue;
      (day === theDay ? byHour : byHourBefore)[new Date(when).getHours()] += s.grandTotal;
    }
    return Array.from({ length: 24 }, (_, h) => ({
      key: `h${h}`,
      value: byHour[h],
      before: byHourBefore[h],
      inPeriod: true,
      // Morning, noon and evening are enough to place an hour
      tick: h > 0 && h % 6 === 0 ? hourLabel(h) : undefined,
      full: hourRange(h),
    }));
  }

  // Income by how many days ago it was sold (0 = today)
  const byDay = new Map<number, number>();
  for (const s of sales) {
    const d = new Date(s.date);
    if (isNaN(d.getTime())) continue;
    const k = Math.round((today0 - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / DAY_MS);
    byDay.set(k, (byDay.get(k) || 0) + s.grandTotal);
  }
  const at = (k: number) => byDay.get(k) || 0;
  const dayLabel = (k: number) => (k === 0 ? todayWord : `${weekdayName(dayAgo(k))} ${shortDate(dayAgo(k))}`);

  if (period === "month") {
    const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    const mid = Math.ceil(last / 2);
    return Array.from({ length: last }, (_, i) => {
      const day = i + 1;
      const k = t.getDate() - day;
      const date = new Date(t.getFullYear(), t.getMonth(), day);
      // The same day of last month, when last month has one (no Feb 30)
      const monthAgo = new Date(t.getFullYear(), t.getMonth() - 1, day);
      return {
        key: `m${day}`,
        value: at(k),
        before: monthAgo.getDate() === day ? at(daysAgo(monthAgo.getTime())) : 0,
        inPeriod: true,
        tick: day === 1 || day === mid || day === last ? shortDate(date) : undefined,
        full: k === 0 ? todayWord : shortDate(date),
      };
    });
  }

  // The window as "days back" numbers: kOld is its first day, kNew its last.
  const kNew = period === "custom" ? Math.max(0, daysAgo(custom.to)) : 0;
  const kOld = period === "custom" ? Math.max(kNew, daysAgo(custom.from)) : 6;
  const span = kOld - kNew + 1;

  // A bar a day
  if (span <= 31) {
    const mid = Math.floor((span - 1) / 2);
    return Array.from({ length: span }, (_, i) => {
      const k = kOld - i;
      const tick =
        k === 0
          ? todayWord
          : period === "week"
            ? weekdayName(dayAgo(k))
            : span <= 7 || i === 0 || i === mid || i === span - 1
              ? shortDate(dayAgo(k))
              : undefined;
      return { key: `d${k}`, value: at(k), before: at(k + span), inPeriod: true, tick, full: dayLabel(k) };
    });
  }

  // A bar a week, the newest one ending on the window's last day
  if (span <= 120) {
    const weeks = Math.ceil(span / 7);
    const mid = Math.floor(weeks / 2);
    return Array.from({ length: weeks }, (_, i) => {
      const w = weeks - 1 - i;
      const to = kNew + w * 7;
      const from = Math.min(kOld, to + 6);
      let value = 0;
      let before = 0;
      for (let k = to; k <= from; k++) {
        value += at(k);
        before += at(k + span);
      }
      return {
        key: `w${w}`,
        value,
        before,
        inPeriod: true,
        tick: to === 0 ? todayWord : i === 0 || i === mid || i === weeks - 1 ? shortDate(dayAgo(from)) : undefined,
        full: `${shortDate(dayAgo(from))} – ${to === 0 ? todayWord : shortDate(dayAgo(to))}`,
      };
    });
  }

  // A bar a calendar month
  const months: Bar[] = [];
  for (let k = kOld; k >= kNew; k--) {
    const d = dayAgo(k);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    let bar = months[months.length - 1];
    if (!bar || bar.key !== key) {
      // Months of a long custom period are shown on their own, with nothing behind them
      bar = { key, value: 0, before: 0, inPeriod: true, full: d.toLocaleDateString("en-US", { month: "short", year: "numeric" }) };
      months.push(bar);
    }
    bar.value += at(k);
  }
  const midMonth = Math.floor(months.length / 2);
  months.forEach((m, i) => {
    if (i === 0 || i === midMonth || i === months.length - 1) m.tick = m.full;
  });
  return months;
}

/** A figure that stays inside a third of the screen: long amounts step down a size. */
export const figureSize = (...texts: string[]) => {
  const longest = Math.max(...texts.map(s => s.length));
  return longest > 11 ? "text-[13px]" : longest > 9 ? "text-sm" : "text-base";
};

/**
 * Everything Home shows, on a phone and on a computer: the sales of the chosen
 * days, whom to collect from, what to buy, whom to pay, and the money on hand.
 */
export default function useHome(isBn: boolean, setScreen: (s: string, focusId?: number) => void) {
  const { sales, customers, suppliers, expenses, accounts, tNum, formatTaka } = useApp();
  const books = useBooks();

  const [period, setPeriod] = useKept<Period>("home.period", "day");
  // The custom period: the last 15 days until the owner picks their own on the calendar
  const [custom, setCustom] = useKept<DayWindow>("home.custom", () => {
    const to = dayStart(Date.now());
    return { from: to - 14 * DAY_MS, to };
  });
  const [customOpen, setCustomOpen] = useState(false);
  // The bar the owner tapped, to read its amount
  const [picked, setPicked] = useState<number | null>(null);

  // Every period is anchored on today (not on the last recorded entry), so
  // "Today" really means today and "Month" means this calendar month.
  const now = Date.now();
  const inPeriod = (date: string) => {
    if (period === "day") return sameDay(date, now);
    if (period === "week") return withinWeek(date, now);
    if (period === "custom") {
      const t = new Date(date).getTime();
      return !isNaN(t) && t >= custom.from && t < custom.to + DAY_MS;
    }
    const d = new Date(date);
    const t = new Date(now);
    return d.getFullYear() === t.getFullYear() && d.getMonth() === t.getMonth();
  };

  const periodSales = sales.filter(s => inPeriod(s.date));
  // Family / personal spending is the owner's drawing, not a shop cost.
  const periodExpenses = expenses.filter(e => inPeriod(e.date) && !isNonOperationalExpense(e));

  const income = periodSales.reduce((sum, s) => sum + s.grandTotal, 0);
  const expense = periodExpenses.reduce((sum, e) => sum + e.amount, 0);
  // Profit = sales − what the goods cost (free extras included) − shop expenses.
  // Same cost rule as the Profit & Loss statement; VAT in the totals is GRA's, not profit.
  const stockCost = periodSales.reduce((sum, s) => sum + saleCost(s) + saleVat(s), 0);
  // …plus whatever else the statement counts for these days (stock lost, loan interest, other income…)
  const periodRange =
    period === "month"
      ? monthRange()
      : period === "custom"
        ? { start: custom.from, end: custom.to + DAY_MS }
        : lastDaysRange(period === "day" ? 1 : 7);
  const profit = income - stockCost - expense + otherProfitItems(books, periodRange);

  // ---------- Sales chart ----------
  const todayWord = isBn ? "Ɛnnɛ" : "Today";
  const today = new Date(now).toDateString();
  // Rebuilt when the sales, the period or the calendar day change
  const bars = useMemo(
    // More can come back in an hour than was sold in it: no bar then
    () => salesBars(sales, period, custom, now, todayWord).map(b => ({ ...b, value: Math.max(0, b.value), before: Math.max(0, b.before) })),
    [sales, period, custom, today, todayWord]
  );
  // One scale for the bars and for what stands behind them
  const tallest = Math.max(0, ...bars.map(b => Math.max(b.value, b.before)));
  const dense = bars.length > 7;
  // 24 thin bars touching each other, instead of a few wide ones with gaps
  const hourly = isOneDay(period, custom);
  // The Custom tab carries the length of the picked window once it is chosen
  const customDays = daysInRange(custom.from, custom.to);
  const pickedBar = picked !== null ? bars[picked] ?? null : null;
  // The light bars: the same stretch of time, one step back
  const hasBefore = bars.some(b => b.before > 0);
  const beforeWord = hourly
    ? period === "day"
      ? isBn ? "Ɛnnora" : "Yesterday"
      : isBn ? "Da a atwam" : "Day before"
    : period === "week"
      ? isBn ? "Dapɛn a atwam" : "Week before"
      : period === "month"
        ? isBn ? "Bosome a atwam" : "Last month"
        : isBn ? `Nna ${tNum(customDays)} a atwam` : `${tNum(customDays)} days before`;

  const choosePeriod = (id: Period) => {
    if (id === "custom") {
      setCustomOpen(true);
      return;
    }
    setPicked(null);
    setPeriod(id);
  };

  const showRange = (days: DayWindow) => {
    setCustom(days);
    setPicked(null);
    setPeriod("custom");
    setCustomOpen(false);
  };

  // ---------- Money now ----------
  const money = { cash: 0, momo: 0, bank: 0 };
  for (const a of accounts) {
    if (a.id === "cash") money.cash += a.balance;
    else if (a.id === "bank" || /bank/i.test(a.name)) money.bank += a.balance;
    else money.momo += a.balance;
  }

  // ---------- Today: the one debt, item and bill that should come first ----------
  // Collect: whoever has owed longest
  const collect = (() => {
    const owing = customers.filter(c => c.due > 0);
    const owedInAll = owing.reduce((sum, c) => sum + c.due, 0);
    const since = (c: (typeof owing)[number]) => {
      const time = dayWithoutYear(c.dueSince, now, true);
      return isNaN(time) ? Infinity : time;
    };
    const oldest = [...owing].sort((a, b) => (since(a) === since(b) ? b.due - a.due : since(a) - since(b)))[0] ?? null;
    if (!oldest) return null;
    const t = new Date(now);
    const today0 = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
    /** How many days a customer has owed. Unknown when no date was kept. */
    const age = (c: (typeof owing)[number]) => {
      const from = since(c);
      return isFinite(from) ? Math.max(0, Math.round((today0 - dayStart(from)) / DAY_MS)) : NaN;
    };
    // A debt with no date is not counted as old (NaN > 30 is false)
    const old = owing.filter(c => age(c) > OLD_DEBT_DAYS).length;
    return { ...oldest, days: age(oldest), owedInAll, owingCount: owing.length, old };
  })();

  // Buy: what runs out first (same order as the Restock Advisory screen)
  const { toBuy: lowStock, urgent, cost: restockCost } = useBuyAdvice();
  const urgentCount = urgent.length;
  const buy = lowStock[0] ?? null;

  // Pay: the supplier whose date comes first, or a bill that is still waiting
  const pay = (() => {
    const t = new Date(now);
    const today0 = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
    const list: Array<{ amount: number; time: number; label: string; open: () => void }> = [];
    for (const s of suppliers) {
      if (s.due <= 0) continue;
      const time = dayWithoutYear(s.nextPayment, now, false);
      const daysAway = isNaN(time) ? NaN : Math.round((time - today0) / DAY_MS);
      const label = isNaN(daysAway)
        ? ""
        : daysAway === 0
        ? isBn ? "ɛnnɛ" : "today"
        : daysAway === 1
        ? isBn ? "ɔkyena" : "tomorrow"
        : daysAway < 0
        ? `${tNum(-daysAway)}d${isBn ? "" : " late"}`
        : s.nextPayment;
      list.push({ amount: s.due, time: isNaN(time) ? Infinity : time, label, open: () => setScreen("suppliers") });
    }
    for (const e of expenses) {
      if (!e.unpaid) continue;
      const time = new Date(e.date).getTime();
      list.push({
        amount: e.amount,
        time: isNaN(time) ? Infinity : time,
        label: isNaN(time) ? "" : `${tNum(Math.max(0, Math.round((today0 - dayStart(time)) / DAY_MS)))}d${isBn ? "" : " late"}`,
        open: () => setScreen("expenses"),
      });
    }
    const first = list.sort((a, b) => (a.time === b.time ? b.amount - a.amount : a.time - b.time))[0] ?? null;
    if (!first) return null;
    // Late, or due today
    const dueNow = list.filter(x => isFinite(x.time) && Math.round((x.time - today0) / DAY_MS) <= 0).length;
    return { ...first, owedInAll: list.reduce((sum, x) => sum + x.amount, 0), billCount: list.length, dueNow };
  })();

  // Shop: how the counter has gone today
  const shop = (() => {
    const todaySales = sales.filter(s => !isReturn(s) && sameDay(s.date, now));
    if (todaySales.length === 0) return null;
    const last = todaySales.reduce((a, b) => ((saleTime(b) ?? 0) > (saleTime(a) ?? 0) ? b : a));
    return { count: todaySales.length, last: last.time || "" };
  })();

  // Reports opens on its Sales tab, the way the limit popup asks for a tab
  const openSales = () => {
    try {
      sessionStorage.setItem(REPORTS_TAB_KEY, "sales");
    } catch {
      /* a browser with storage switched off still opens Reports */
    }
    setScreen("reports");
  };

  const incomeText = formatTaka(income);
  const expenseText = formatTaka(expense);
  const profitText = formatTaka(Math.abs(profit));

  // ---------- The three rings: collect, buy, pay ----------
  // Under each ring: how many come first or, when none do, its most pressing fact
  const collectText = formatTaka(collect ? collect.owedInAll : 0);
  const buyText = restockCost > 0 ? formatTaka(restockCost) : buy ? "" : formatTaka(0);
  const payText = formatTaka(pay ? pay.owedInAll : 0);
  const jobFigure = figureSize(collectText, buyText, payText);
  const jobs = [
    {
      id: "collect",
      verb: isBn ? "Gye" : "Collect",
      count: collect ? collect.owingCount : 0,
      first: collect ? collect.old : 0,
      amount: collectText,
      note: !collect
        ? ""
        : collect.old > 0
          ? isBn
            ? `${tNum(collect.old)} boro nna ${tNum(OLD_DEBT_DAYS)}`
            : `${tNum(collect.old)} over ${tNum(OLD_DEBT_DAYS)}d`
          : isNaN(collect.days)
            ? ""
            : `${isBn ? "" : "oldest "}${tNum(collect.days)}d`,
      open: () => setScreen("dues"),
    },
    {
      id: "buy",
      verb: isBn ? "Tɔ" : "Buy",
      count: lowStock.length,
      first: urgentCount,
      amount: buyText,
      note: !buy
        ? ""
        : urgentCount > 0
          ? isBn
            ? `${tNum(urgentCount)} seesei`
            : `${tNum(urgentCount)} urgent`
          : buy.daysLeft === null
            ? ""
            : isBn
              ? `aka ${tNum(buy.daysLeft)}d`
              : `${tNum(buy.daysLeft)}d left`,
      open: () => setScreen("advisory"),
    },
    {
      id: "pay",
      verb: isBn ? "Tua" : "Pay",
      count: pay ? pay.billCount : 0,
      first: pay ? pay.dueNow : 0,
      amount: payText,
      note: !pay ? "" : pay.dueNow > 0 ? (isBn ? `${tNum(pay.dueNow)} seesei` : `${tNum(pay.dueNow)} due now`) : pay.label,
      open: pay ? pay.open : () => setScreen("suppliers"),
    },
  ];

  // ---------- The money ring: the darker the piece, the nearer to hand ----------
  const moneyRows = [
    { id: "cash", name: isBn ? "Sika Pɔtee" : "Cash drawer", amount: money.cash, tone: "dark" as const, key: "bg-em-700" },
    { id: "momo", name: "MoMo", amount: money.momo, tone: "mid" as const, key: "bg-em-300" },
    { id: "bank", name: "Bank", amount: money.bank, tone: "light" as const, key: "bg-em-200" },
  ];
  const moneyTotal = money.cash + money.momo + money.bank;
  // The total is written inside the ring for as long as it fits there, a long one without its pesewas
  const moneyTotalText = formatTaka(moneyTotal).length > 9 ? formatTaka(Math.round(moneyTotal)) : formatTaka(moneyTotal);
  const moneyTotalSize =
    moneyTotalText.length > 9 ? null : moneyTotalText.length > 8 ? "text-[10px]" : moneyTotalText.length > 7 ? "text-[11px]" : "text-xs";

  return {
    period, custom, customDays, customOpen, setCustomOpen, choosePeriod, showRange,
    incomeText, expenseText, profitText, profit,
    bars, tallest, dense, hourly, hasBefore, beforeWord, todayWord, picked, setPicked, pickedBar, shop, openSales,
    jobs, jobFigure, moneyRows, moneyTotalText, moneyTotalSize,
  };
}

export type Home = ReturnType<typeof useHome>;
