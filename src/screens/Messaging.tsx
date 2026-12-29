import { useEffect, useMemo } from "react";
import { ArrowLeft, Search } from "lucide-react";
import ChatView, { type Chat } from "../components/ChatView";
import { UTabs, plain } from "../components/PlainPage";
import { useApp } from "../context/AppContext";
import { useBack, useKept } from "../context/Trail";
import { isPhoneNumber } from "../utils/auth";
import { initialsOf } from "../utils/avatar";
import { chatAsked, chatOf, SUPPORT, type ChatMessage } from "../utils/chats";
import { DEMO_CHATS, demoTalk } from "../utils/demoChats";
import { whenText } from "../utils/when";

interface MessagingProps {
  lang: "en" | "bn";
  setScreen: (s: string, focusId?: number) => void;
  onBack: () => void;
  /** Opens this chat straight away, see chatAsked. */
  focusId?: number;
}

export default function Messaging({ lang, setScreen, onBack, focusId }: MessagingProps) {
  const { customers, suppliers, employees, ownShop, tNum, chatMessages, addChatMessages, messagesRead, markMessagesRead } = useApp();
  const isBn = lang === "bn";
  const asked = focusId === undefined ? undefined : chatAsked(focusId);

  // ---------- Everybody to write to ----------

  const support: Chat = { id: SUPPORT, type: "other", name: isBn ? "HAID Mmoa" : "HAID Support", avatar: "H", phone: "" };
  const greeting = isBn ? "Yɛbɛtumi aboa wo dɛn?" : "How can we help?";
  const people: Chat[] = [
    ...customers.map(c => ({ id: chatOf("customer", c.id), type: "customer" as const, recordId: c.id, name: isBn ? c.nameBn || c.name : c.name, avatar: initialsOf(c.name), phone: c.phone })),
    ...suppliers.map(s => ({ id: chatOf("supplier", s.id), type: "supplier" as const, recordId: s.id, name: isBn ? s.nameBn || s.name : s.name, avatar: initialsOf(s.name), phone: s.contact })),
  ];
  if (!ownShop) {
    // The demo's cashier and courier, and anyone of its chats who was taken off the lists
    for (const { id, type, name, phone } of DEMO_CHATS) {
      const cashier = employees.find(e => `staff-${e.id}` === id);
      if (!people.some(p => p.id === id)) people.push({ id, type, name: cashier ? `${cashier.name} (Cashier)` : name, avatar: initialsOf(name), phone: cashier?.phone || phone });
    }
  }

  /** What was written in each chat, oldest first. */
  const talks = useMemo(() => {
    const all = new Map<string, ChatMessage[]>();
    for (const m of [...chatMessages].reverse()) {
      const talk = all.get(m.chat);
      if (talk) talk.push(m);
      else all.set(m.chat, [m]);
    }
    if (!ownShop) for (const c of DEMO_CHATS) if (!all.has(c.id)) all.set(c.id, demoTalk(c, Date.now()));
    return all;
  }, [chatMessages, ownShop]);
  const talkWith = (id: string) => talks.get(id) || [];
  const lastTime = (id: string) => Date.parse(talkWith(id).at(-1)?.at || "") || 0;

  // The latest on top. In the owner's own shop everyone with a number follows; in the demo only the one who was asked for
  const chats = [...people.filter(p => talks.has(p.id) || p.id === asked || (ownShop && isPhoneNumber(p.phone))), support].sort((a, b) => lastTime(b.id) - lastTime(a.id));

  const [tab, setTab] = useKept<"all" | Chat["type"]>("messages.tab", "all");
  const [search, setSearch] = useKept("messages.search", "");
  const [openId, setOpenId] = useKept("messages.chat", asked ?? chats[0].id);
  const [chatOpen, setChatOpen] = useKept("messages.open", asked !== undefined);
  const found = chats.find(c => c.id === openId);
  const active = found || chats[0];
  // Someone who was taken off the lists meanwhile: the list shows, not the next person's chat
  const reading = chatOpen && !!found;
  // Opened for this one chat, "back" leaves the page: the list was never seen
  const only = asked === active.id;
  // Only a phone shows the chat instead of the list
  useBack(reading && !only && window.innerWidth < 640 ? 1 : 0, () => setChatOpen(false));

  // A chat opened on an earlier visit stays read
  useEffect(() => {
    if (reading) markMessagesRead(active.id);
  }, [reading, active.id]);
  const unreadIn = (id: string) => (ownShop || messagesRead.includes(id) ? 0 : DEMO_CHATS.find(c => c.id === id)?.unread || 0);

  const q = search.trim().toLowerCase();
  const filtered = chats.filter(
    c => (tab === "all" || c.type === tab) && (!q || c.name.toLowerCase().includes(q) || c.phone.replace(/\s/g, "").includes(q.replace(/\s/g, "")))
  );

  return (
    <div className="h-full flex-1 flex bg-white overflow-hidden">
      {/* ---------------- Chat list ---------------- */}
      <div className={`${reading ? "hidden sm:flex" : "flex"} w-full sm:w-80 md:w-96 lg:w-[400px] sm:border-r border-nv-200 flex-col flex-shrink-0`}>
        <h1 className="hidden lg:flex items-center h-[72px] pl-8 flex-shrink-0 font-display text-xl font-semibold text-ink">{isBn ? "Nkrasɛm" : "Messages"}</h1>
        <div className="flex items-center gap-1 px-2 h-14 sm:h-[62px] border-b border-nv-200 lg:hidden flex-shrink-0">
          <button
            onClick={onBack}
            aria-label={isBn ? "San Kɔ Akyi" : "Go back"}
            className="w-10 h-10 rounded-full flex items-center justify-center text-ink active:bg-nv-100 flex-shrink-0 cursor-pointer"
          >
            <ArrowLeft size={20} />
          </button>
          <h2 className="font-display font-bold text-[15px] text-ink flex-1 truncate">{isBn ? "Nkrasɛm" : "Messages"}</h2>
        </div>

        <div className="px-5 pt-[18px] lg:pl-8 lg:pt-0 flex flex-col gap-5 flex-shrink-0">
          <div className="relative">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              aria-label={isBn ? "Hwehwɛ" : "Search"}
              placeholder={isBn ? "Hwehwɛ din anaa fon" : "Search name or phone"}
              className="w-full h-[46px] pl-10 pr-3 text-[15px] bg-white border border-nv-200 rounded-xl placeholder:text-ink/40 focus:border-ink focus:outline-hidden focus:shadow-none!"
            />
          </div>
          <UTabs
            fit
            items={[
              { id: "all", label: isBn ? "Nyinaa" : "All" },
              { id: "customer", label: isBn ? "Atɔfoɔ" : "Customers" },
              { id: "supplier", label: isBn ? "Agorɔfoɔ" : "Suppliers" },
              { id: "other", label: isBn ? "Afoforɔ" : "Staff" },
            ]}
            value={tab}
            onChange={setTab}
          />
        </div>

        <div className="flex-1 overflow-y-auto px-5 lg:pl-8 pt-5 pb-4">
          {filtered.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink/55">{isBn ? "Biribiara nni ha" : "No chats here"}</p>
          ) : (
            <div className={plain.list}>
              {filtered.map(c => {
                const last = talkWith(c.id).at(-1);
                const unread = unreadIn(c.id);
                return (
                  <button
                    key={c.id}
                    onClick={() => {
                      setOpenId(c.id);
                      setChatOpen(true);
                    }}
                    className={`${plain.row} cursor-pointer ${c.id === active.id ? "sm:bg-nv-50" : ""}`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span className={plain.avatar}>{c.avatar}</span>
                      <span className="min-w-0">
                        <span className={`block truncate ${unread ? "font-medium" : "font-normal"}`}>{c.name}</span>
                        <span className={`block truncate ${plain.sub}`}>{last?.text || c.phone || greeting}</span>
                      </span>
                    </span>
                    <span className="flex flex-col items-end gap-1 flex-shrink-0">
                      <span className={`text-[13px] whitespace-nowrap ${unread ? "text-ink" : "text-ink/55"}`}>{last ? whenText(Date.parse(last.at), isBn) : ""}</span>
                      {unread ? (
                        <span className="num min-w-5 h-5 px-1 rounded-full bg-em-700 text-white text-[11px] font-medium flex items-center justify-center">{tNum(unread)}</span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ---------------- Chat ---------------- */}
      <div className={`${reading ? "flex" : "hidden sm:flex"} flex-1 min-w-0`}>
        <ChatView
          key={active.id}
          isBn={isBn}
          chat={active}
          messages={talkWith(active.id)}
          greeting={active.id === SUPPORT ? greeting : undefined}
          // Once the owner writes in a demo chat, what stood there is kept with it, on the days it has now
          onSend={mine => addChatMessages(chatMessages.some(m => m.chat === mine.chat) ? [mine] : [...talkWith(mine.chat), mine])}
          onBack={() => (only ? onBack() : setChatOpen(false))}
          setScreen={setScreen}
        />
      </div>
    </div>
  );
}
