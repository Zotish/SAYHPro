import { useState } from "react";
import { AlertTriangle, ShoppingCart, CreditCard, Truck, Bell, Package, ChevronRight } from "lucide-react";
import { useApp, NotificationItem } from "../context/AppContext";

interface NotificationsProps {
  lang: "en" | "bn";
  setScreen?: (s: string) => void;
}

const ICONS: Record<NotificationItem["type"], typeof Bell> = {
  sale: ShoppingCart,
  due: CreditCard,
  stock: Package,
  alert: AlertTriangle,
  supplier: Truck,
  system: Bell,
};

/** Where tapping a notification takes you. */
const targetFor = (n: NotificationItem): string | null => {
  if (n.type === "sale") return "cash";
  if (n.type === "due") return "dues";
  if (n.type === "stock") return "inventory";
  if (n.type === "supplier") return "purchases";
  if (n.type === "alert") {
    const t = `${n.title} ${n.body}`.toLowerCase();
    if (t.includes("stock")) return "inventory";
    if (t.includes("personal") || t.includes("family") || t.includes("expense")) return "expenses";
    return "reports";
  }
  return null;
};

export default function Notifications({ lang, setScreen }: NotificationsProps) {
  const { notifications, markNotificationRead, markAllNotificationsRead, clearNotifications, tNum } = useApp();
  const isBn = lang === "bn";

  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [confirmClear, setConfirmClear] = useState(false);

  const unreadCount = notifications.filter(n => !n.read).length;
  const list = filter === "unread" ? notifications.filter(n => !n.read) : notifications;

  const open = (n: NotificationItem) => {
    markNotificationRead(n.id);
    const target = targetFor(n);
    if (target && setScreen) setScreen(target);
  };

  return (
    <div className="p-3 sm:p-6 pb-6 lg:pb-8">
      <div className="max-w-2xl mx-auto space-y-4">
        {/* Filter + actions */}
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex items-center p-0.5 bg-nv-100 border border-nv-200 rounded-lg">
            {([
              { id: "all", label: isBn ? "Nyinaa" : "All" },
              { id: "unread", label: `${isBn ? "Foforɔ" : "Unread"}${unreadCount ? ` · ${tNum(unreadCount)}` : ""}` },
            ] as const).map(f => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`px-3 py-1 rounded-md text-xs whitespace-nowrap cursor-pointer ${
                  filter === f.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink font-medium"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 text-xs font-semibold">
            {unreadCount > 0 && (
              <button onClick={markAllNotificationsRead} className="px-2 py-1.5 rounded-lg text-em-700 hover:bg-em-50 cursor-pointer whitespace-nowrap">
                {isBn ? "Kenkan nyinaa" : "Mark all read"}
              </button>
            )}
            {notifications.length > 0 && (
              <button
                onClick={() => {
                  if (confirmClear) {
                    clearNotifications();
                    setConfirmClear(false);
                  } else setConfirmClear(true);
                }}
                onBlur={() => setConfirmClear(false)}
                className={`px-2 py-1.5 rounded-lg cursor-pointer whitespace-nowrap ${confirmClear ? "bg-ink text-white" : "text-ink/50 hover:bg-nv-100"}`}
              >
                {confirmClear ? (isBn ? "Tap bio" : "Tap to clear all") : isBn ? "Pepa" : "Clear"}
              </button>
            )}
          </div>
        </div>

        {/* List */}
        {list.length === 0 ? (
          <div className="bg-white rounded-2xl border border-nv-200 px-6 py-14 text-center">
            <div className="text-sm font-semibold text-ink">{filter === "unread" ? (isBn ? "Wokenkan nyinaa" : "All caught up") : isBn ? "Nkaebɔ biara nni hɔ" : "No notifications"}</div>
            <p className="text-xs text-ink/50 mt-1">{isBn ? "Yɛbɛkyerɛ wo sɛ biribi ba a." : "We'll let you know when something needs your attention."}</p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-nv-200 divide-y divide-nv-100 overflow-hidden">
            {list.map(n => {
              const Icon = ICONS[n.type] || Bell;
              const target = targetFor(n);
              return (
                <button key={n.id} onClick={() => open(n)} className="w-full px-4 py-3.5 flex items-start gap-3 text-left hover:bg-nv-50 cursor-pointer">
                  <div className="relative flex-shrink-0">
                    <div className="w-9 h-9 rounded-full bg-white border border-nv-200 text-ink/60 flex items-center justify-center">
                      <Icon size={16} />
                    </div>
                    {!n.read && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-em-600 border-2 border-white" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className={`text-sm truncate ${n.read ? "text-ink/80" : "text-ink font-semibold"}`}>{isBn ? n.titleBn || n.title : n.title}</span>
                      <span className="text-[11px] text-ink/45 whitespace-nowrap flex-shrink-0">{n.time}</span>
                    </div>
                    <p className="text-xs text-ink/55 mt-0.5 leading-relaxed line-clamp-2">{isBn ? n.bodyBn || n.body : n.body}</p>
                  </div>
                  {target && setScreen ? <ChevronRight size={16} className="text-ink/25 flex-shrink-0 mt-2.5" /> : null}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
