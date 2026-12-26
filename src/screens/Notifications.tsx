import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useApp, NotificationItem } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { useWhen } from "../context/useWhen";
import PlainPage, { plain } from "../components/PlainPage";
import { AT_RECOVERY, RECOVERY_NOTE } from "../utils/cloudWords";

interface NotificationsProps {
  lang: "en" | "bn";
  setScreen?: (s: string, focus?: number) => void;
}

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
  const when = useWhen(isBn);

  const [filter, setFilter] = useKept<"all" | "unread">("notifications.filter", "all");
  const [confirmClear, setConfirmClear] = useState(false);
  // The phone app bar's slot for this page's own action
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  useEffect(() => setBarEl(document.getElementById("mobile-bar-actions")), []);

  const unreadCount = notifications.filter(n => !n.read).length;
  const list = filter === "unread" ? notifications.filter(n => !n.read) : notifications;

  const open = (n: NotificationItem) => {
    markNotificationRead(n.id);
    if (n.title === RECOVERY_NOTE.title) return setScreen?.("settings", AT_RECOVERY);
    const target = targetFor(n);
    if (target && setScreen) setScreen(target);
  };

  const clearButton =
    notifications.length > 0 ? (
      <button
        onClick={() => {
          if (confirmClear) {
            clearNotifications();
            setConfirmClear(false);
          } else setConfirmClear(true);
        }}
        onBlur={() => setConfirmClear(false)}
        className={`h-8 px-2.5 rounded-lg text-[13px] cursor-pointer whitespace-nowrap ${confirmClear ? "bg-ink text-white font-medium" : "text-ink/55 hover:bg-nv-100"}`}
      >
        {confirmClear ? (isBn ? "Tap bio" : "Tap again") : isBn ? "Pepa" : "Clear"}
      </button>
    ) : null;

  return (
    <PlainPage>
      {/* "Clear" sits in the app bar on phones, beside the tabs on desktop */}
      {barEl && createPortal(clearButton, barEl)}

      <div className="flex items-end gap-[18px] border-b border-nv-200 text-sm">
        {(
          [
            { id: "all", label: isBn ? "Nyinaa" : "All", n: 0 },
            { id: "unread", label: isBn ? "Foforɔ" : "Unread", n: unreadCount },
          ] as const
        ).map(f => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            role="tab"
            aria-selected={filter === f.id}
            className={`pb-[9px] -mb-px whitespace-nowrap cursor-pointer border-b-2 ${
              filter === f.id ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"
            }`}
          >
            {f.label}
            {f.n ? <span className="num"> {tNum(f.n)}</span> : null}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-1 pb-[7px]">
          {unreadCount > 0 && (
            <button onClick={markAllNotificationsRead} className="font-medium text-em-700 hover:text-em-800 cursor-pointer whitespace-nowrap">
              {isBn ? "Kenkan nyinaa" : "Mark all read"}
            </button>
          )}
          <span className="hidden lg:inline-flex">{clearButton}</span>
        </span>
      </div>

      {list.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink/55">
          {filter === "unread" ? (isBn ? "Wokenkan nyinaa" : "All caught up") : isBn ? "Nkaebɔ biara nni hɔ" : "No notifications"}
        </p>
      ) : (
        <div className={plain.list}>
          {list.map(n => (
            <button key={n.id} onClick={() => open(n)} className={`${plain.row} items-start! cursor-pointer`}>
              <span className="flex items-baseline gap-2.5 min-w-0">
                {/* a dot marks what has not been read */}
                <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${n.read ? "" : "bg-em-700"}`} />
                <span className="min-w-0">
                  <span className={`block truncate ${n.read ? "font-normal" : "font-medium"}`}>{isBn ? n.titleBn || n.title : n.title}</span>
                  <span className={`block truncate ${plain.sub}`}>{isBn ? n.bodyBn || n.body : n.body}</span>
                </span>
              </span>
              <span className="text-[13px] text-ink/55 whitespace-nowrap flex-shrink-0">{when.row(n)}</span>
            </button>
          ))}
        </div>
      )}
    </PlainPage>
  );
}
