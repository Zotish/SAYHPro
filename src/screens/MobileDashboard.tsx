import { useState } from "react";
import {
  Bell, Headphones, User,
  ShoppingBag, Wallet, Receipt, Users,
  Menu, MessageCircle,
  Building2, FileText, type LucideIcon,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import useHome from "../context/useHome";
import { BOTTOM_NAV, MORE, navWord } from "../components/bottomNav";
import { HomeChart, HomeFigures, HomeJobs, HomeMoney, HomePeriods } from "../components/HomeParts";
import MobileMoreSheet from "../components/MobileMoreSheet";
import { getSession } from "../utils/auth";
import { initialsOf } from "../utils/avatar";
import { shopsFor } from "../utils/shops";
import { mayOpen } from "../utils/rights";
import { SUPPORT_CHAT } from "../utils/chats";
import { unreadMessages } from "../utils/demoChats";

interface MobileProps {
  lang: "en" | "bn";
  /** Opens a screen. `focusId` asks it to open one customer, supplier or chat straight away. */
  setScreen: (s: string, focusId?: number) => void;
  /** The More menu is open over Home. */
  moreOpen: boolean;
  setMoreOpen: (open: boolean) => void;
}

interface ServiceItem {
  id: string;
  icon: LucideIcon;
  label: string;
  labelBn: string;
  badge?: number;
}

export default function MobileDashboard({ lang, setScreen, moreOpen, setMoreOpen }: MobileProps) {
  const { settings, ownShop, user, notifications, messagesRead, tNum } = useApp();
  const opens = (page: string) => mayOpen(page, user?.rights || []);
  const isBn = lang === "bn";
  const home = useHome(isBn, setScreen);

  const unreadNotifs = notifications.filter(n => !n.read).length;
  const unreadMsgs = ownShop ? 0 : unreadMessages(messagesRead);

  // The six the owner opens every day. The advisory tools sit in More.
  const services: ServiceItem[] = [
    { id: "purchases", icon: ShoppingBag, label: "Purchases", labelBn: "Nnoɔma a Wɔatɔ" },
    { id: "cash", icon: Wallet, label: "Money", labelBn: "Sika" },
    { id: "expenses", icon: Receipt, label: "Expenses", labelBn: "Ka Kyerɛwtohɔ" },
    { id: "customers", icon: Users, label: "Customers", labelBn: "Atɔfoɔ Din" },
    { id: "suppliers", icon: Building2, label: "Suppliers", labelBn: "Agorɔfoɔ" },
    { id: "reports", icon: FileText, label: "Reports", labelBn: "Amanneɛbɔ" },
  ].filter(s => opens(s.id));

  const bottomNav: ServiceItem[] = [...BOTTOM_NAV.filter(item => opens(item.id)), { id: "more", icon: Menu, ...MORE }];

  // With staff sign-in this is whoever entered their PIN
  const userName = user?.name || settings.ownerName || "";
  // An owner with more than one shop sees which one is open. The name leads to the others
  const [severalShops] = useState(() => user?.id === "owner" && shopsFor(getSession()).length > 1);
  const initials = initialsOf(userName);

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
          {severalShops ? (
            <button type="button" onClick={() => setScreen("shops")} className="min-w-0 h-10 font-display text-base font-semibold text-ink truncate leading-tight cursor-pointer">
              {settings.shopName}
            </button>
          ) : (
            <span className="font-display text-base font-semibold text-ink truncate leading-tight">{userName}</span>
          )}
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
            onClick={() => setScreen("messages", SUPPORT_CHAT)}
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
        {/* ---------- Sales: period, figures, chart ----------
            It grows on a tall phone but never shrinks below its content, so on
            a short one the page scrolls instead of the rings covering the chart. */}
        <section className="flex-1 flex flex-col gap-2.5">
          <HomePeriods home={home} isBn={isBn} className="flex-shrink-0 -mx-4 px-4" />
          <HomeFigures home={home} isBn={isBn} setScreen={setScreen} />
          <HomeChart home={home} isBn={isBn} setScreen={setScreen} />
        </section>

        {/* ---------- Today: who to collect from, what to buy, whom to pay, then the money on hand ---------- */}
        <section className="flex-shrink-0 border-t border-nv-100 pt-3">
          <HomeJobs home={home} />
          <HomeMoney home={home} isBn={isBn} setScreen={setScreen} className="mt-4 pt-3.5 border-t border-nv-100" />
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
            const isActive = moreOpen ? item.id === "more" : item.id === "dashboard";
            return (
              <button
                key={item.id}
                onClick={() => {
                  if (item.id === "more") {
                    setMoreOpen(!moreOpen);
                  } else if (item.id === "dashboard") {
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
                  className={`${navWord} ${isActive ? "font-semibold" : "font-medium"}`}
                >
                  {isBn ? item.labelBn : item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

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
