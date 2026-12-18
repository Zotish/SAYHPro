import { useMemo, useState } from "react";
import type { CSSProperties } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Bell, Headphones, User, Check,
  ShoppingCart, ShoppingBag, CreditCard, Boxes, Wallet, Receipt, Users,
  Home, Menu, MessageCircle,
  Building2, FileText
} from "lucide-react";
import { calculateRestockAdvisory, isNonOperationalExpense, saleCost, saleVat, lastDaysRange, monthRange } from "../utils/erpCalculations";
import { otherProfitItems } from "../utils/financialStatements";
import { useBooks } from "../context/useBooks";
import { useApp } from "../context/AppContext";
import MobileMoreSheet from "../components/MobileMoreSheet";
import BottomSheet from "../components/BottomSheet";
import DateRangeCalendar, { dayStart, daysInRange, dayText } from "../components/DateRangeCalendar";
import { initialsOf } from "../utils/avatar";
import { REPORTS_TAB_KEY } from "../components/LimitAlertPopup";
import { unreadMessages } from "./Messaging";

interface MobileProps {
  lang: "en" | "bn";
  /** Opens a screen. `focusId` asks it to open one customer or supplier straight away. */
  setScreen: (s: string, focusId?: number) => void;
}

interface ServiceItem {
  id: string;
  icon: LucideIcon;
  label: string;
  labelBn: string;
  badge?: number;
}

type Period = "day" | "week" | "month" | "custom";

/** The days a custom period covers, first and last, each kept as its midnight. */
interface DayWindow {
  from: number;
  to: number;
}

/** Is the chart showing one specific day? Then it is drawn hour by hour. */
const isOneDay = (period: Period, custom: DayWindow) =>
  period === "day" || (period === "custom" && custom.from === custom.to);

const PERIODS: Array<{ id: Period; label: string; labelBn: string }> = [
  { id: "day", label: "Today", labelBn: "Ɛnnɛ" },
  { id: "week", label: "Week", labelBn: "Dapɛn" },
  { id: "month", label: "Month", labelBn: "Bosome" },
  { id: "custom", label: "Custom", labelBn: "Custom" },
];

const DAY_MS = 24 * 60 * 60 * 1000;

// The page is laid out for a 760px-tall phone. On a taller one the chart and
// the rows take part of the extra height, so the room is used, not left as gaps.
const CHART_MIN = 36;
const CHART_MAX = 150;
const ROW_HEIGHT = "clamp(37px, calc(7vh - 16.2px), 46px)";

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

/**
 * A stored day like "Nov 15" has no year. Read it as this year, and when that
 * lands far on the wrong side of today, as the year next to it.
 * `past` dates (a debt owed since…) never lie ahead; due dates may be a little behind.
 */
const dayWithoutYear = (text: string | undefined, now: number, past: boolean) => {
  if (!text) return NaN;
  const year = new Date(now).getFullYear();
  const d = new Date(`${text} ${year}`);
  if (isNaN(d.getTime())) return NaN;
  if (past && d.getTime() > now + DAY_MS) d.setFullYear(year - 1);
  if (!past && d.getTime() < now - 180 * DAY_MS) d.setFullYear(year + 1);
  return d.getTime();
};

/** One bar of the sales chart. */
interface Bar {
  key: string;
  value: number;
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
    const byHour = new Array<number>(24).fill(0);
    for (const s of sales) {
      const d = new Date(s.date);
      if (isNaN(d.getTime())) continue;
      if (new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() !== theDay) continue;
      const when = saleTime(s);
      if (when === null) continue;
      byHour[new Date(when).getHours()] += s.grandTotal;
    }
    return Array.from({ length: 24 }, (_, h) => ({
      key: `h${h}`,
      value: byHour[h],
      inPeriod: true,
      tick: String(h),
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
      return {
        key: `m${day}`,
        value: at(k),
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
      return { key: `d${k}`, value: at(k), inPeriod: true, tick, full: dayLabel(k) };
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
      for (let k = to; k <= from; k++) value += at(k);
      return {
        key: `w${w}`,
        value,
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
      bar = { key, value: 0, inPeriod: true, full: d.toLocaleDateString("en-US", { month: "short", year: "numeric" }) };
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
const figureSize = (...texts: string[]) => {
  const longest = Math.max(...texts.map(s => s.length));
  return longest > 11 ? "text-[13px]" : longest > 9 ? "text-sm" : "text-base";
};

/**
 * One job to do today: what to do, how many of them, how pressing it is, and
 * what the whole lot comes to. The number comes last in every row, so they all
 * end on one line.
 */
function TodayRow({ verb, name, note, amount, onClick }: { verb: string; name: string; note?: string; amount?: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="w-full h-[37px] flex items-center gap-1 text-left cursor-pointer active:bg-nv-50 transition-colors"
      style={{ height: ROW_HEIGHT }}
    >
      <span className="w-[56px] flex-shrink-0 text-sm font-semibold text-em-700">{verb}</span>
      <span className="flex-1 min-w-0 truncate text-sm text-ink">{name}</span>
      <span className="w-[66px] flex-shrink-0 text-[13px] text-ink/55 whitespace-nowrap">{note}</span>
      <span className="min-w-[68px] flex-shrink-0 num font-medium text-sm text-ink text-right whitespace-nowrap">{amount}</span>
    </button>
  );
}

export default function MobileDashboard({ lang, setScreen }: MobileProps) {
  const { sales, customers, suppliers, expenses, products, accounts, settings, notifications, messagesRead, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  const books = useBooks();

  const [period, setPeriod] = useState<Period>("day");
  // The custom period: the last 15 days until the owner picks their own on the calendar
  const [custom, setCustom] = useState<DayWindow>(() => {
    const to = dayStart(Date.now());
    return { from: to - 14 * DAY_MS, to };
  });
  // What is picked on the open calendar; `to` is null between the two taps
  const [draft, setDraft] = useState<{ from: number; to: number | null }>(custom);
  const [customOpen, setCustomOpen] = useState(false);
  // The bar the owner tapped, to read its amount
  const [picked, setPicked] = useState<number | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);

  const unreadNotifs = notifications.filter(n => !n.read).length;
  const unreadMsgs = unreadMessages(messagesRead);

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
    () => salesBars(sales, period, custom, now, todayWord),
    [sales, period, custom, today, todayWord]
  );
  const tallest = Math.max(0, ...bars.map(b => b.value));
  const dense = bars.length > 7;
  // 24 thin bars touching each other, instead of a few wide ones with gaps
  const hourly = isOneDay(period, custom);
  // The Custom tab carries the length of the picked window once it is chosen
  const customDays = daysInRange(custom.from, custom.to);
  const pickedBar = picked !== null ? bars[picked] ?? null : null;

  const choosePeriod = (id: Period) => {
    if (id === "custom") {
      setDraft(custom);
      setCustomOpen(true);
      return;
    }
    setPicked(null);
    setPeriod(id);
  };

  // First tap sets the start, the next one the end. A day before the start moves the start.
  const pickDay = (day: number) =>
    setDraft(d => (d.to !== null || day < d.from ? { from: day, to: null } : { from: d.from, to: day }));

  const draftTo = draft.to ?? draft.from;
  const draftDays = daysInRange(draft.from, draftTo);

  const showRange = () => {
    setCustom({ from: draft.from, to: draftTo });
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
    const from = since(oldest);
    const t = new Date(now);
    const today0 = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
    const days = isFinite(from) ? Math.max(0, Math.round((today0 - dayStart(from)) / DAY_MS)) : NaN;
    return { ...oldest, days, owedInAll, owingCount: owing.length };
  })();

  // Buy: what runs out first (same order as the Restock Advisory screen)
  const advice = useMemo(() => calculateRestockAdvisory({ products, sales }), [products, sales]);
  const lowStock = advice.filter(a => a.tier === "urgent" || a.tier === "soon");
  const restockCost = lowStock.reduce((sum, a) => sum + (a.budget || 0), 0);
  const buy =
    lowStock
      .sort(
        (a, b) =>
          (a.tier === "urgent" ? 0 : 1) - (b.tier === "urgent" ? 0 : 1) ||
          (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999) ||
          a.stock - b.stock
      )[0] ?? null;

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
    return { ...first, owedInAll: list.reduce((sum, x) => sum + x.amount, 0), billCount: list.length };
  })();

  // Shop: how the counter has gone today
  const shop = (() => {
    const todaySales = sales.filter(s => sameDay(s.date, now));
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

  // The six the owner opens every day. The advisory tools sit in More.
  const services: ServiceItem[] = [
    { id: "purchases", icon: ShoppingBag, label: "Purchases", labelBn: "Nnoɔma a Wɔatɔ" },
    { id: "cash", icon: Wallet, label: "Money", labelBn: "Sika" },
    { id: "expenses", icon: Receipt, label: "Expenses", labelBn: "Ka Kyerɛwtohɔ" },
    { id: "customers", icon: Users, label: "Customers", labelBn: "Atɔfoɔ Din" },
    { id: "suppliers", icon: Building2, label: "Suppliers", labelBn: "Agorɔfoɔ" },
    { id: "reports", icon: FileText, label: "Reports", labelBn: "Amanneɛbɔ" },
  ];

  const bottomNav: ServiceItem[] = [
    { id: "home", icon: Home, label: "Home", labelBn: "Fie (Home)" },
    { id: "pos", icon: ShoppingCart, label: "Sell", labelBn: "Tɔn Nnoɔma" },
    { id: "inventory", icon: Boxes, label: "Stock", labelBn: "Akorae" },
    { id: "dues", icon: CreditCard, label: "Dues", labelBn: "Aka / Bosea" },
    { id: "more", icon: Menu, label: "More", labelBn: "Pii (More)" },
  ];

  const initials = initialsOf(settings.ownerName || "");

  const incomeText = formatTaka(income);
  const expenseText = formatTaka(expense);
  const profitText = formatTaka(Math.abs(profit));
  const figure = `num font-medium leading-5 mt-[3px] truncate ${figureSize(incomeText, expenseText, profitText)}`;
  const cashText = formatTaka(money.cash);
  const momoText = formatTaka(money.momo);
  const bankText = formatTaka(money.bank);
  const moneyFigure = `num font-medium leading-5 text-ink mt-[3px] truncate ${figureSize(cashText, momoText, bankText)}`;
  const cell = "min-w-0 text-left";
  const cellNext = `${cell} border-l border-nv-100 pl-3.5`;
  const label = "text-[13px] leading-4 text-ink/55 truncate";

  // Where the tapped bar's amount sits under the chart: under the bar, kept inside the chart
  const readoutAt = (i: number): CSSProperties => {
    const centre = ((i + 0.5) / bars.length) * 100;
    if (centre < 22) return { left: 0 };
    if (centre > 78) return { right: 0 };
    return { left: `${centre}%`, transform: "translateX(-50%)" };
  };

  return (
    <div className="h-screen overflow-hidden bg-white flex flex-col relative select-none">
      {/* ---------- Header ---------- */}
      <header className="flex-shrink-0 h-14 bg-white border-b border-nv-100 pl-4 pr-3 flex items-center gap-2.5">
        <button
          onClick={() => setScreen("settings")}
          aria-label={isBn ? "Wo Ho Nsɛm Nhyehyɛeɛ" : "Profile Settings"}
          className="w-[38px] h-[38px] rounded-full border border-nv-200 bg-white flex items-center justify-center text-[13px] font-medium text-ink/70 active:bg-nv-50 transition-colors flex-shrink-0"
        >
          {initials !== "?" ? initials : <User size={18} />}
        </button>

        <div className="min-w-0 flex-1 flex items-center gap-1.5">
          <span className="font-display text-base font-semibold text-ink truncate leading-tight">{settings.ownerName}</span>
          <span className="inline-flex flex-shrink-0" title={isBn ? "Akawnt a Wɔahwɛ Mu Paara" : "Verified Account"}>
            <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden>
              <circle cx="12" cy="12" r="11" fill="#15803D" />
              <path d="M7.5 12l3.2 3.5 6-6.5" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </svg>
          </span>
        </div>

        <div className="flex items-center flex-shrink-0">
          <button
            onClick={() => setScreen("messages")}
            aria-label={isBn ? "Nkrasɛm Nyinaa" : "Messages"}
            className="relative w-[38px] h-[38px] rounded-full flex items-center justify-center text-ink active:bg-nv-100 transition-colors"
          >
            <MessageCircle size={21} strokeWidth={1.8} />
            {unreadMsgs > 0 && (
              <span className="absolute top-[3px] right-0.5 min-w-4 h-4 px-1 bg-em-700 text-white text-[10px] font-semibold rounded-full flex items-center justify-center">
                {tNum(unreadMsgs)}
              </span>
            )}
          </button>

          <button
            onClick={() => setScreen("alerts")}
            aria-label={isBn ? "Mmoa" : "Support"}
            className="w-[38px] h-[38px] rounded-full flex items-center justify-center text-ink active:bg-nv-100 transition-colors"
          >
            <Headphones size={21} strokeWidth={1.8} />
          </button>

          <button
            onClick={() => setScreen("notifications")}
            aria-label={isBn ? "Nkaebɔ" : "Notifications"}
            className="relative w-[38px] h-[38px] rounded-full flex items-center justify-center text-ink active:bg-nv-100 transition-colors"
          >
            <Bell size={21} strokeWidth={1.8} />
            {unreadNotifs > 0 && (
              <span className="absolute top-[3px] right-0.5 min-w-4 h-4 px-1 bg-em-700 text-white text-[10px] font-semibold rounded-full flex items-center justify-center">
                {tNum(unreadNotifs)}
              </span>
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 pb-2 bg-white flex flex-col justify-between gap-4">
        {/* ---------- Sales: period, figures, chart ---------- */}
        <section className="flex-1 min-h-0 flex flex-col gap-2.5">
          <div className="flex-shrink-0 flex justify-between -mx-4 px-4 border-b border-nv-200 text-sm" role="tablist">
            {PERIODS.map(p => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={period === p.id}
                onClick={() => choosePeriod(p.id)}
                className={`pb-[9px] -mb-px whitespace-nowrap cursor-pointer border-b-2 ${
                  period === p.id ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"
                }`}
              >
                {p.id === "custom" && period === "custom"
                  ? isBn
                    ? `Nna ${tNum(customDays)}`
                    : `${tNum(customDays)} ${customDays === 1 ? "day" : "days"}`
                  : isBn
                    ? p.labelBn
                    : p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3">
            <button onClick={() => setScreen("cash")} className={`${cell} cursor-pointer`}>
              <div className={`${label} flex items-center`}>
                <span className="w-2 h-2 rounded-[2px] bg-em-700 mr-1.5 flex-shrink-0" aria-hidden />
                <span className="truncate">{isBn ? "Tɔn sika" : "Sales"}</span>
              </div>
              <div className={`${figure} text-ink`}>{incomeText}</div>
            </button>
            <button onClick={() => setScreen("expenses")} className={`${cellNext} cursor-pointer`}>
              <div className={label}>{isBn ? "Dukan Ka" : "Expense"}</div>
              <div className={`${figure} text-ink`}>{expenseText}</div>
            </button>
            <button onClick={() => setScreen("reports")} className={`${cellNext} cursor-pointer`}>
              <div className={label}>{profit < 0 ? (isBn ? "Nkogu" : "Loss") : isBn ? "Mfasoɔ" : "Profit"}</div>
              <div className={`${figure} ${profit > 0 ? "text-em-700" : "text-ink"}`}>{profitText}</div>
            </button>
          </div>

          <div className="flex-1 min-h-0 flex flex-col">
            <div
              className="flex-1 min-h-0 flex items-stretch gap-1"
              style={{ minHeight: CHART_MIN, maxHeight: CHART_MAX }}
            >
            <span
              className="w-3 flex-shrink-0 flex items-center justify-center text-[10px] leading-none text-ink/40 select-none"
              style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
              aria-hidden
            >
              {isBn ? "Tɔn" : "Sales"}
            </span>
            <div
              className="relative grid items-end border-b border-nv-200 flex-1 min-w-0 h-full"
              style={{
                gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))`,
                columnGap: hourly ? 1 : dense ? 2 : 0,
              }}
            >
              {bars.map((b, i) => {
                const dark = picked !== null ? picked === i : b.inPeriod;
                return (
                  <button
                    key={b.key}
                    type="button"
                    onClick={() => setPicked(p => (p === i ? null : i))}
                    aria-label={`${b.full}: ${formatTaka(b.value)}`}
                    aria-pressed={picked === i}
                    className="h-full flex items-end justify-center cursor-pointer"
                  >
                    <span
                      className={`block w-full transition-colors ${
                        hourly ? "rounded-t-[2px]" : "max-w-4 rounded-t-[4px]"
                      } ${dark ? "bg-em-700" : "bg-em-200"}`}
                      style={{ height: b.value > 0 && tallest > 0 ? `${Math.max(6, (b.value / tallest) * 100)}%` : 0 }}
                    />
                  </button>
                );
              })}
            </div>
            </div>
            <div className="flex-shrink-0 flex gap-1 mt-[5px]">
            <span className="w-3 flex-shrink-0" aria-hidden />
            <div
              className={`relative flex-1 min-w-0 h-[13px] leading-[13px] text-ink/55 ${
                hourly ? "text-[9px] min-[340px]:text-[10px]" : "text-[11px]"
              }`}
            >
              {pickedBar ? (
                <span className="absolute top-0 whitespace-nowrap text-[11px] text-ink font-medium" style={readoutAt(picked as number)}>
                  {pickedBar.full} · <span className="num">{formatTaka(pickedBar.value)}</span>
                </span>
              ) : dense && !hourly ? (
                bars.map((b, i) =>
                  b.tick ? (
                    <span
                      key={b.key}
                      className={`absolute top-0 whitespace-nowrap ${i === bars.length - 1 && b.tick === todayWord ? "text-ink font-medium" : ""}`}
                      style={i === 0 ? { left: 0 } : i === bars.length - 1 ? { right: 0 } : { left: `${((i + 0.5) / bars.length) * 100}%`, transform: "translateX(-50%)" }}
                    >
                      {b.tick}
                    </span>
                  ) : null
                )
              ) : (
                <div
                  className="grid text-center"
                  style={{
                    gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))`,
                    columnGap: hourly ? 1 : 0,
                  }}
                >
                  {bars.map(b => (
                    <span key={b.key} className={b.tick === todayWord ? "text-ink font-medium" : ""}>
                      {b.tick}
                    </span>
                  ))}
                </div>
              )}
            </div>
            </div>
            <div className="flex-shrink-0 mt-[2px] text-right text-[10px] leading-[12px] text-ink/40 select-none" aria-hidden>
              {isBn ? "Bere" : "Time"}
            </div>
          </div>
        </section>

        {/* ---------- Today: money on hand, then who to collect from, what to buy, whom to pay ---------- */}
        <section className="flex-shrink-0 border-t border-nv-100 pt-2">
          <button
            onClick={() => setScreen("cash")}
            aria-label={isBn ? "Sika" : "Money"}
            className="w-full flex justify-between gap-3 cursor-pointer"
          >
            <span className={cell}>
              <span className={`block ${label}`}>{isBn ? "Sika Pɔtee" : "Cash drawer"}</span>
              <span className={`block ${moneyFigure}`}>{cashText}</span>
            </span>
            <span className={cell}>
              <span className={`block ${label}`}>MoMo</span>
              <span className={`block ${moneyFigure}`}>{momoText}</span>
            </span>
            <span className={cell}>
              <span className={`block ${label}`}>Bank</span>
              <span className={`block ${moneyFigure}`}>{bankText}</span>
            </span>
          </button>

          <div className="mt-2.5 border-b border-nv-100">
            {collect && (
              <TodayRow
                verb={isBn ? "Gye" : "Collect"}
                name={
                  isBn
                    ? `Atɔfoɔ ${tNum(collect.owingCount)}`
                    : `${tNum(collect.owingCount)} ${collect.owingCount === 1 ? "customer" : "customers"}`
                }
                note={isNaN(collect.days) ? undefined : `${isBn ? "" : "oldest "}${tNum(collect.days)}d`}
                amount={formatTaka(collect.owedInAll)}
                onClick={() => setScreen("dues")}
              />
            )}
            {buy && (
              <TodayRow
                verb={isBn ? "Tɔ" : "Buy"}
                name={
                  isBn
                    ? `Nnoɔma ${tNum(lowStock.length)}`
                    : `${tNum(lowStock.length)} ${lowStock.length === 1 ? "item" : "items"}`
                }
                note={isBn ? "aka" : "left"}
                amount={restockCost > 0 ? formatTaka(restockCost) : undefined}
                onClick={() => setScreen("advisory")}
              />
            )}
            {pay && (
              <TodayRow
                verb={isBn ? "Tua" : "Pay"}
                name={
                  isBn
                    ? `Ka ${tNum(pay.billCount)}`
                    : `${tNum(pay.billCount)} ${pay.billCount === 1 ? "bill" : "bills"}`
                }
                note={pay.label || undefined}
                amount={formatTaka(pay.owedInAll)}
                onClick={pay.open}
              />
            )}
            {shop && (
              <TodayRow
                verb={isBn ? "Dukan" : "Shop"}
                name={shop.last || ""}
                note={isBn ? "Tɔn" : shop.count === 1 ? "sale" : "sales"}
                amount={tNum(shop.count)}
                onClick={openSales}
              />
            )}
            {!collect && !buy && !pay && !shop && (
              <div className="h-[37px] flex items-center text-[13px] text-ink/55" style={{ height: ROW_HEIGHT }}>
                {isBn ? "Biribiara nhia ɛnnɛ" : "Nothing to collect, buy or pay today"}
              </div>
            )}
          </div>
        </section>

        {/* ---------- Services ---------- */}
        <section className="flex-shrink-0 grid grid-cols-3 gap-2 py-0.5">
          {services.map(s => (
            <button
              key={s.id}
              onClick={() => setScreen(s.id)}
              className="flex flex-col items-center justify-center gap-1 py-2 sm:py-2.5 px-1 rounded-2xl active:bg-nv-100/60 active:scale-95 transition-all relative group cursor-pointer"
            >
              {s.badge && (
                <span className="absolute top-1 right-3 w-4 h-4 rounded-full bg-em-600 text-white text-[9px] font-bold flex items-center justify-center shadow-xs">
                  {tNum(s.badge)}
                </span>
              )}
              <div className="w-10 h-10 flex items-center justify-center text-ink group-hover:text-em-700 transition-colors">
                <s.icon size={26} strokeWidth={1.6} />
              </div>
              <span className="text-[12px] font-medium text-ink text-center leading-tight">
                {isBn ? s.labelBn : s.label}
              </span>
            </button>
          ))}
        </section>
      </main>

      {/* ---------- Bottom navigation ---------- */}
      <nav className="flex-shrink-0 bg-white border-t border-nv-200 pb-[env(safe-area-inset-bottom)] relative z-50">
        <div className="flex items-stretch h-16">
          {bottomNav.map(item => {
            const isActive = moreOpen ? item.id === "more" : item.id === "home";
            return (
              <button
                key={item.id}
                onClick={() => {
                  if (item.id === "more") {
                    setMoreOpen(!moreOpen);
                  } else if (item.id === "home") {
                    setMoreOpen(false);
                  } else {
                    setMoreOpen(false);
                    setScreen(item.id);
                  }
                }}
                className={`flex-1 flex flex-col items-center justify-center gap-0.5 px-1 relative transition-colors ${
                  isActive ? "text-em-700" : "text-ink"
                }`}
              >
                {item.badge && (
                  <span className="absolute top-1.5 right-4 w-3.5 h-3.5 rounded-full bg-em-600 text-white text-[8px] font-bold flex items-center justify-center">
                    {tNum(item.badge)}
                  </span>
                )}
                <item.icon size={20} strokeWidth={isActive ? 2.5 : 1.75} />
                <span
                  className={`text-[10px] leading-tight text-center ${
                    isActive ? "font-extrabold" : "font-semibold"
                  }`}
                >
                  {isBn ? item.labelBn : item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ---------- Custom period: pick the two days on a calendar ---------- */}
      <BottomSheet
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        title={isBn ? "Bere" : "Custom period"}
        footer={
          <button
            onClick={showRange}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 text-white text-[15px] font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <Check size={18} />
            {isBn
              ? `Kyerɛ nna ${tNum(draftDays)}`
              : `Show ${tNum(draftDays)} ${draftDays === 1 ? "day" : "days"}`}
          </button>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-nv-200 px-3 py-2">
              <div className="text-xs text-ink/55 mb-0.5">{isBn ? "Firi" : "From"}</div>
              <div className="text-sm text-ink num">{dayText(draft.from, now)}</div>
            </div>
            <div className={`rounded-xl border px-3 py-2 ${draft.to === null ? "border-em-600 bg-em-50" : "border-nv-200"}`}>
              <div className="text-xs text-ink/55 mb-0.5">{isBn ? "Kɔsi" : "To"}</div>
              <div className={`text-sm ${draft.to === null ? "text-ink/45" : "text-ink num"}`}>
                {draft.to === null ? (isBn ? "Paw da" : "Pick a day") : dayText(draft.to, now)}
              </div>
            </div>
          </div>
          <DateRangeCalendar from={draft.from} to={draft.to} onPick={pickDay} max={now} />
        </div>
      </BottomSheet>

      {/* ---------- More sheet ---------- */}
      <MobileMoreSheet
        isOpen={moreOpen}
        onClose={() => setMoreOpen(false)}
        setScreen={setScreen}
        lang={lang}
      />
    </div>
  );
}
