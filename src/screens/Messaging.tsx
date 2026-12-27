import { useState, useRef, useEffect } from "react";
import { Search, Send, Phone, ArrowLeft, CheckCheck } from "lucide-react";
import { useApp } from "../context/AppContext";
import { useBack, useKept } from "../context/Trail";
import { UTabs, plain } from "../components/PlainPage";
import { initialsOf } from "../utils/avatar";

interface MessagingProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack: () => void;
  /** Opens this chat straight away: SUPPORT_CHAT, from Home's headphones. */
  focusId?: number;
}

export const SUPPORT_CHAT = 1;

interface Message {
  id: string;
  sender: "me" | "them";
  text: string;
  time: string;
  status: "sent" | "delivered" | "read";
  channel: "chat" | "whatsapp" | "sms";
  attachment?: {
    type: "invoice" | "receipt" | "order";
    title: string;
    amount?: number;
  };
}

interface Conversation {
  id: string;
  type: "customer" | "supplier" | "other";
  name: string;
  nameBn: string;
  phone: string;
  roleOrTag: string;
  roleOrTagBn: string;
  avatar: string;
  online: boolean;
  unreadCount: number;
  lastMessage: string;
  lastMessageTime: string;
  channel: "chat" | "whatsapp" | "sms";
  messages: Message[];
}

/** Whoever made the app. It has no phone number, so this chat stays inside the app. */
const supportChat = (isBn: boolean): Conversation => ({
  id: "support",
  type: "other",
  name: "HAID Support",
  nameBn: "HAID Mmoa",
  phone: "",
  roleOrTag: "",
  roleOrTagBn: "",
  avatar: "H",
  online: true,
  unreadCount: 0,
  lastMessage: isBn ? "Yɛbɛtumi aboa wo dɛn?" : "How can we help?",
  lastMessageTime: "",
  channel: "chat",
  messages: [{ id: "h1", sender: "them", text: isBn ? "Yɛbɛtumi aboa wo dɛn?" : "How can we help?", time: "", status: "read", channel: "chat" }],
});

const defaultConversations: Conversation[] = [
  // 1. Customers
  {
    id: "conv-c1",
    type: "customer",
    name: "Kwame Mensah",
    nameBn: "Kwame Mensah",
    phone: "024 412 3456",
    roleOrTag: "VIP Customer",
    roleOrTagBn: "Otɔfo Titiriw (VIP)",
    avatar: "KM",
    online: true,
    unreadCount: 2,
    lastMessage: "Is the fresh 5L Frytol cooking oil in stock today?",
    lastMessageTime: "10:45 AM",
    channel: "whatsapp",
    messages: [
      { id: "m1", sender: "them", text: "Hello Kofi, do you have fresh Frytol cooking oil 5L available?", time: "10:40 AM", status: "read", channel: "whatsapp" },
      { id: "m2", sender: "me", text: "Yes Kwame, fresh shipment of Frytol and Gino Jasmine rice arrived today!", time: "10:42 AM", status: "read", channel: "whatsapp" },
      { id: "m3", sender: "them", text: "Great! Please keep 1 gallon reserved for me, will pick up in evening.", time: "10:45 AM", status: "read", channel: "whatsapp" },
    ]
  },
  {
    id: "conv-c2",
    type: "customer",
    name: "Abena Osei",
    nameBn: "Abena Osei",
    phone: "055 892 1234",
    roleOrTag: "Due Customer",
    roleOrTagBn: "Otɔfo a Ɔde Ka (Due)",
    avatar: "AO",
    online: false,
    unreadCount: 0,
    lastMessage: "I will clear the ₵1,200 balance via MTN MoMo by tomorrow.",
    lastMessageTime: "Yesterday",
    channel: "sms",
    messages: [
      { id: "m11", sender: "me", text: "Dear Abena, your store ledger shows pending balance of ₵1,200.", time: "Yesterday, 3:00 PM", status: "read", channel: "sms", attachment: { type: "receipt", title: "Due Ledger Statement", amount: 1200 } },
      { id: "m12", sender: "them", text: "Received it Kofi. I will clear the ₵1,200 balance via MTN MoMo by tomorrow.", time: "Yesterday, 3:20 PM", status: "read", channel: "sms" },
    ]
  },
  {
    id: "conv-c3",
    type: "customer",
    name: "Akosua Addo",
    nameBn: "Akosua Addo",
    phone: "020 345 6789",
    roleOrTag: "Regular Customer",
    roleOrTagBn: "Daa Tɔfoɔ",
    avatar: "AA",
    online: true,
    unreadCount: 0,
    lastMessage: "Thanks for delivering quickly to East Legon!",
    lastMessageTime: "2 days ago",
    channel: "chat",
    messages: [
      { id: "m21", sender: "me", text: "Your parcel has been handed to Yango Delivery. Tracking: YG-9941", time: "2 days ago", status: "read", channel: "chat", attachment: { type: "invoice", title: "Invoice #INV-1002", amount: 320 } },
      { id: "m22", sender: "them", text: "Thanks for delivering quickly to East Legon!", time: "2 days ago", status: "read", channel: "chat" }
    ]
  },

  // 2. Suppliers
  {
    id: "conv-s1",
    type: "supplier",
    name: "Nestlé Ghana Distribution",
    nameBn: "Nestlé Ghana Distribution",
    phone: "030 200 1122",
    roleOrTag: "Primary Supplier",
    roleOrTagBn: "Ɔgorɔfo Titiriw",
    avatar: "NG",
    online: true,
    unreadCount: 1,
    lastMessage: "Order dispatched with van to Osu today at 2 PM.",
    lastMessageTime: "11:15 AM",
    channel: "chat",
    messages: [
      { id: "s1", sender: "me", text: "Good morning, please confirm PO for 20 cartons Milo 400g and 10 cartons Ideal Milk.", time: "Yesterday", status: "read", channel: "chat", attachment: { type: "order", title: "Purchase Order #PO-882", amount: 4850 } },
      { id: "s2", sender: "them", text: "Confirmed! Order dispatched with van to Osu today at 2 PM.", time: "11:15 AM", status: "read", channel: "chat" }
    ]
  },
  {
    id: "conv-s2",
    type: "supplier",
    name: "Wilmar Africa (Frytol Ghana)",
    nameBn: "Wilmar Africa (Frytol Ghana)",
    phone: "030 399 8877",
    roleOrTag: "FMCG Supplier",
    roleOrTagBn: "FMCG Ɔgorɔfo",
    avatar: "WA",
    online: false,
    unreadCount: 0,
    lastMessage: "Updated wholesale price list for Frytol Vegetable Oil attached.",
    lastMessageTime: "3 days ago",
    channel: "whatsapp",
    messages: [
      { id: "sq1", sender: "them", text: "Updated wholesale price list for Frytol Vegetable Oil attached.", time: "3 days ago", status: "read", channel: "whatsapp" }
    ]
  },

  // 3. Team & Others
  {
    id: "conv-o1",
    type: "other",
    name: "Kofi Boateng (Cashier)",
    nameBn: "Kofi Boateng (Cashier)",
    phone: "024 112 2334",
    roleOrTag: "Store Staff",
    roleOrTagBn: "Dukan Adwumayɛfoɔ",
    avatar: "KB",
    online: true,
    unreadCount: 0,
    lastMessage: "Closing cash count matched with system POS.",
    lastMessageTime: "Yesterday",
    channel: "chat",
    messages: [
      { id: "o1", sender: "them", text: "Closing cash count matched with system POS. Total cash in drawer: ₵ 4,235.", time: "Yesterday, 10:15 PM", status: "read", channel: "chat" },
      { id: "o2", sender: "me", text: "Well done Kofi, lock the safe.", time: "Yesterday, 10:20 PM", status: "read", channel: "chat" }
    ]
  },
  {
    id: "conv-o2",
    type: "other",
    name: "Yango Delivery Support",
    nameBn: "Yango Delivery Support",
    phone: "020 000 0999",
    roleOrTag: "Delivery Partner",
    roleOrTagBn: "Kɔmafoɔ Boafoɔ",
    avatar: "YD",
    online: true,
    unreadCount: 0,
    lastMessage: "Rider is picking up 8 parcels from your outlet at 1:30 PM.",
    lastMessageTime: "9:30 AM",
    channel: "chat",
    messages: [
      { id: "sf1", sender: "them", text: "Rider is picking up 8 parcels from your outlet at 1:30 PM.", time: "9:30 AM", status: "read", channel: "chat" }
    ]
  }
];

/** How many of the demo's messages are still unread, given the conversations already opened. */
export const unreadMessages = (read: string[]) =>
  defaultConversations.reduce((n, c) => n + (read.includes(c.id) ? 0 : c.unreadCount), 0);

export default function Messaging({ lang, setScreen, onBack, focusId }: MessagingProps) {
  const { customers, suppliers, settings, ownShop, tNum, formatTaka, messagesRead, markMessagesRead } = useApp();
  const isBn = lang === "bn";

  /** In the owner's own shop: everybody there is a number for, to write to. */
  const people = (): Conversation[] =>
    [...customers.map(c => ({ ...c, type: "customer" as const })), ...suppliers.map(x => ({ ...x, phone: x.contact, type: "supplier" as const }))]
      .filter(x => x.phone)
      .map(x => ({
        id: `${x.type}-${x.id}`, name: x.name, nameBn: x.nameBn || x.name, avatar: initialsOf(x.name), type: x.type, phone: x.phone,
        roleOrTag: "", roleOrTagBn: "", online: false,
        lastMessage: x.phone, lastMessageTime: "", unreadCount: 0, channel: "whatsapp" as const, messages: [],
      }));

  // A conversation opened on an earlier visit stays read
  const [conversations, setConversations] = useKept<Conversation[]>("messages.chats", () => [
    ...(ownShop ? people() : defaultConversations.map(c => (messagesRead.includes(c.id) ? { ...c, unreadCount: 0 } : c))),
    supportChat(isBn),
  ]);
  const [activeTab, setActiveTab] = useKept<"all" | "customer" | "supplier" | "other">("messages.tab", "all");
  const [activeConvId, setActiveConvId] = useKept<string>("messages.chat", () => (focusId === SUPPORT_CHAT ? "support" : conversations[0].id));
  const [search, setSearch] = useKept("messages.search", "");
  const [inputText, setInputText] = useState("");
  const [channel, setChannel] = useKept<"chat" | "whatsapp" | "sms">("messages.channel", () => (focusId === SUPPORT_CHAT ? "chat" : conversations[0].channel));
  const [mobileChatOpen, setMobileChatOpen] = useKept("messages.open", focusId === SUPPORT_CHAT);
  // Opened for this one chat, "back" leaves the page: the list was never seen
  const only = focusId === SUPPORT_CHAT && activeConvId === "support";
  // Only a phone shows the chat instead of the list
  useBack(mobileChatOpen && !only && window.innerWidth < 640 ? 1 : 0, () => setMobileChatOpen(false));

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeConv = conversations.find(c => c.id === activeConvId) || conversations[0];

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeConv.messages, mobileChatOpen]);

  const q = search.trim().toLowerCase();
  const filtered = conversations.filter(
    c =>
      (activeTab === "all" || c.type === activeTab) &&
      (!q || c.name.toLowerCase().includes(q) || c.nameBn.toLowerCase().includes(q) || c.phone.replace(/\s/g, "").includes(q.replace(/\s/g, "")))
  );

  // Customer record behind this chat (for the real amount owed)
  const digits = (p: string) => p.replace(/\D/g, "");
  const customer =
    activeConv.type === "customer"
      ? customers.find(c => c.name.toLowerCase() === activeConv.name.toLowerCase() || (c.phone && digits(c.phone) === digits(activeConv.phone)))
      : undefined;

  const openChat = (c: Conversation) => {
    setActiveConvId(c.id);
    setChannel(c.channel);
    setMobileChatOpen(true);
    setConversations(prev => prev.map(item => (item.id === c.id ? { ...item, unreadCount: 0 } : item)));
    markMessagesRead(c.id);
  };

  const send = (textToSend?: string) => {
    const msg = (textToSend ?? inputText).trim();
    if (!msg) return;
    const time = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    const newMsg: Message = { id: `msg-${Date.now()}`, sender: "me", text: msg, time, status: "sent", channel };
    setConversations(prev =>
      prev.map(c => (c.id === activeConvId ? { ...c, lastMessage: msg, lastMessageTime: time, messages: [...c.messages, newMsg] } : c))
    );
    setInputText("");
    // WhatsApp and SMS go out through the phone's own apps
    const wa = digits(activeConv.phone).replace(/^0/, "233");
    if (channel === "whatsapp") window.open(`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
    if (channel === "sms") window.open(`sms:${activeConv.phone.replace(/\s/g, "")}?body=${encodeURIComponent(msg)}`, "_self");
  };

  const reminderText = () =>
    isBn
      ? `${activeConv.name}, nkaebɔ: wo ka wɔ ${settings.shopName} yɛ ${formatTaka(customer?.due || 0)}. Tua wɔ MTN MoMo so kɔ ${settings.phone}. Medaase!`
      : `Hello ${activeConv.name}, a friendly reminder that your balance at ${settings.shopName} is ${formatTaka(customer?.due || 0)}. You can pay by MTN MoMo to ${settings.phone}. Thank you!`;

  // Ready answers are for customers and suppliers, not for support
  const quickReplies = activeConv.id === "support" ? [] : [
    isBn ? "Wo ntɔdeɛ no ayɛ krado." : "Your order is ready.",
    isBn ? "Yɛanya wo sika no. Medaase!" : "Payment received. Thank you!",
    isBn ? "Nnoɔma foforɔ bɛba ɔkyena." : "New stock arrives tomorrow.",
  ];

  const tabs = [
    { id: "all" as const, en: "All", bn: "Nyinaa" },
    { id: "customer" as const, en: "Customers", bn: "Atɔfoɔ" },
    { id: "supplier" as const, en: "Suppliers", bn: "Agorɔfoɔ" },
    { id: "other" as const, en: "Staff", bn: "Afoforɔ" },
  ];

  const chipBase = "px-3 h-8 rounded-full border text-ink text-xs whitespace-nowrap flex-shrink-0 cursor-pointer";
  const chip = `${chipBase} border-nv-200 bg-white hover:bg-nv-50 font-medium`;
  const chipMain = `${chipBase} border-em-600 bg-em-50 font-semibold`;

  return (
    <div className="h-full flex-1 flex flex-col bg-nv-50 overflow-hidden">
      <div className="flex-1 flex overflow-hidden">
        {/* ---------------- Chat list ---------------- */}
        <div className={`${mobileChatOpen ? "hidden sm:flex" : "flex"} w-full sm:w-80 md:w-96 lg:w-[400px] border-r border-nv-200 bg-white flex-col flex-shrink-0`}>
          <h1 className="hidden lg:flex items-center h-[72px] pl-8 flex-shrink-0 font-display text-xl font-semibold text-ink">{isBn ? "Nkrasɛm" : "Messages"}</h1>
          <div className="flex items-center gap-1 px-2 h-14 border-b border-nv-200 bg-white sm:hidden flex-shrink-0">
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
            <UTabs fit items={tabs.map(t => ({ id: t.id, label: isBn ? t.bn : t.en }))} value={activeTab} onChange={setActiveTab} />
          </div>

          <div className="flex-1 overflow-y-auto px-5 lg:pl-8 pt-5 pb-4">
            {filtered.length === 0 ? (
              <p className="py-10 text-center text-sm text-ink/55">{isBn ? "Biribiara nni ha" : "No chats here"}</p>
            ) : (
              <div className={plain.list}>
                {filtered.map(c => {
                  const unread = c.unreadCount > 0;
                  return (
                    <button key={c.id} onClick={() => openChat(c)} className={`${plain.row} cursor-pointer ${c.id === activeConvId ? "sm:bg-nv-50" : ""}`}>
                      <span className="flex items-center gap-3 min-w-0">
                        <span className={plain.avatar}>{c.avatar}</span>
                        <span className="min-w-0">
                          <span className={`block truncate ${unread ? "font-medium" : "font-normal"}`}>{isBn ? c.nameBn : c.name}</span>
                          <span className={`block truncate ${plain.sub}`}>{c.lastMessage}</span>
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-1 flex-shrink-0">
                        <span className={`text-[13px] whitespace-nowrap ${unread ? "text-ink" : "text-ink/55"}`}>{c.lastMessageTime}</span>
                        {unread && (
                          <span className="num min-w-5 h-5 px-1 rounded-full bg-em-700 text-white text-[11px] font-medium flex items-center justify-center">
                            {tNum(c.unreadCount)}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ---------------- Chat ---------------- */}
        <div className={`${mobileChatOpen ? "flex" : "hidden sm:flex"} flex-1 flex-col bg-nv-50 overflow-hidden`}>
          <div className="bg-white border-b border-nv-200 px-2 sm:px-5 h-14 sm:h-16 lg:h-[72px] flex items-center gap-2 sm:gap-3 flex-shrink-0">
            <button
              onClick={() => (only ? onBack() : setMobileChatOpen(false))}
              className="sm:hidden w-10 h-10 rounded-full flex items-center justify-center text-ink active:bg-nv-100 flex-shrink-0 cursor-pointer"
              aria-label={isBn ? "San kɔ akyi" : "Back to chats"}
            >
              <ArrowLeft size={20} />
            </button>
            <span className="w-9 h-9 rounded-full bg-white border border-nv-200 text-ink/70 text-xs font-bold flex items-center justify-center flex-shrink-0">
              {activeConv.avatar}
            </span>
            <div className="min-w-0 flex-1">
              <div className="font-display font-bold text-sm sm:text-base text-ink truncate leading-tight">{isBn ? activeConv.nameBn : activeConv.name}</div>
              {activeConv.phone ? <div className="text-xs text-ink/55 truncate">{activeConv.phone}</div> : null}
            </div>
            {activeConv.phone ? (
              <a
                href={`tel:${activeConv.phone.replace(/\s/g, "")}`}
                className="w-10 h-10 rounded-full border border-nv-200 hover:bg-nv-50 flex items-center justify-center text-ink flex-shrink-0"
                aria-label={isBn ? "Frɛ" : "Call"}
              >
                <Phone size={16} />
              </a>
            ) : null}
          </div>

          <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-2.5">
            {activeConv.messages.map(msg => {
              const isMe = msg.sender === "me";
              return (
                <div key={msg.id} className={`flex ${isMe ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] sm:max-w-md px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed ${
                      isMe ? "bg-em-700 text-white rounded-br-md" : "bg-white text-ink border border-nv-200 rounded-bl-md"
                    }`}
                  >
                    {msg.attachment && (
                      <div className={`mb-2 px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-xs ${isMe ? "bg-white/10" : "bg-nv-50 border border-nv-200"}`}>
                        <span className="font-semibold truncate">{msg.attachment.title}</span>
                        {msg.attachment.amount !== undefined && <span className="num font-bold whitespace-nowrap">{formatTaka(msg.attachment.amount)}</span>}
                      </div>
                    )}
                    <p>{msg.text}</p>
                    <div className={`flex items-center justify-end gap-1 mt-1 text-[11px] ${isMe ? "text-white" : "text-ink/55"}`}>
                      <span>{msg.time}</span>
                      {isMe && <CheckCheck size={13} />}
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick actions */}
          <div className={`${quickReplies.length ? "flex" : "hidden"} px-3 sm:px-4 py-2 bg-white border-t border-nv-100 items-center gap-2 overflow-x-auto flex-shrink-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}>
            {customer && customer.due > 0 && (
              <button onClick={() => send(reminderText())} className={chipMain}>
                {isBn ? "Kae no ka" : "Send reminder"} <span className="num">{formatTaka(customer.due)}</span>
              </button>
            )}
            {activeConv.type === "supplier" && (
              <button onClick={() => setScreen("purchases")} className={chipMain}>
                {isBn ? "Ntɔdeɛ foforɔ" : "New order"}
              </button>
            )}
            {quickReplies.map(r => (
              <button key={r} onClick={() => send(r)} className={chip}>
                {r}
              </button>
            ))}
          </div>

          {/* Composer */}
          <div className="px-3 sm:px-4 pt-2 bg-white border-t border-nv-200 flex-shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2">
            {activeConv.phone ? (
              <UTabs
                fit
                className="-mx-3 px-4 sm:-mx-4"
                items={[
                  { id: "chat", label: "App" },
                  { id: "whatsapp", label: "WhatsApp" },
                  { id: "sms", label: "SMS" },
                ]}
                value={channel}
                onChange={setChannel}
              />
            ) : null}
            <form
              onSubmit={e => {
                e.preventDefault();
                send();
              }}
              className="flex items-center gap-2"
            >
              <input
                value={inputText}
                onChange={e => setInputText(e.target.value)}
                placeholder={isBn ? "Kyerɛw nkrasɛm" : "Type a message"}
                className="flex-1 min-w-0 h-11 px-4 bg-nv-50 border border-nv-200 rounded-full text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden"
              />
              <button
                type="submit"
                disabled={!inputText.trim()}
                className="w-11 h-11 rounded-full bg-em-700 hover:bg-em-800 disabled:opacity-40 text-white flex items-center justify-center flex-shrink-0 cursor-pointer disabled:cursor-not-allowed"
                aria-label={isBn ? "Mane" : "Send"}
              >
                <Send size={17} />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
