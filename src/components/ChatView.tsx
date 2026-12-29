import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import { ArrowLeft, Check, ChevronDown, ClipboardList, FileText, Phone, SendHorizontal, ShoppingBag, Undo2, Wallet } from "lucide-react";
import { useApp } from "../context/AppContext";
import { useBack, useKept } from "../context/Trail";
import { isPhoneNumber } from "../utils/auth";
import { customerDeals, onlyDay, supplierDeals, talkOf, talkStart, type ChatFile, type ChatMessage, type Deal, type Way } from "../utils/chats";
import { newId } from "../utils/ids";
import { toWhatsAppNumber } from "../utils/receiptPdf";
import { mayOpen } from "../utils/rights";
import { KEYBOARD } from "../utils/typeOver";
import { dayText } from "../utils/when";
import { DueSheet, PaySheet } from "./DebtSheet";
import { menuLine } from "./DropMenu";
import { canType } from "./SheetKit";

/** Someone to write to. */
export interface Chat {
  id: string;
  type: "customer" | "supplier" | "other";
  /** Their number on the list of customers, or of suppliers. */
  recordId?: number;
  name: string;
  avatar: string;
  /** None for support: that chat stays inside the app. */
  phone: string;
}

const WAYS: Array<{ id: Way; label: string }> = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "sms", label: "SMS" },
];

/** Lines of the talk drawn at first. Scrolling up draws the older ones. */
const LINES = 60;
/** The box grows up to six lines of text, then it scrolls. */
const TALLEST = 150;

const clock = (at: number) => new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** A press on something beside the box leaves the cursor in it, and the keyboard open. */
const stayInBox = (e: MouseEvent) => e.preventDefault();

/** The part of a phone's screen that its keyboard leaves free, while that is open for this box. */
function useRoom(typing: boolean, frame: RefObject<HTMLElement | null>, box: RefObject<HTMLTextAreaElement | null>) {
  const [room, setRoom] = useState<{ top: number; left: number; height: number } | null>(null);
  useEffect(() => {
    const view = window.visualViewport;
    if (!typing || !view) return;
    let was = false;
    const look = () => {
      const open = view.scale < 1.05 && document.documentElement.clientHeight - view.height > KEYBOARD;
      const left = Math.round(frame.current?.getBoundingClientRect().left || 0);
      setRoom(open ? { top: Math.round(view.offsetTop), left, height: Math.round(view.height) } : null);
      // Android puts its keyboard away and leaves the cursor in the box
      if (was && !open) box.current?.blur();
      was = open;
    };
    look();
    view.addEventListener("resize", look);
    view.addEventListener("scroll", look);
    return () => {
      view.removeEventListener("resize", look);
      view.removeEventListener("scroll", look);
      setRoom(null);
    };
  }, [typing, frame, box]);
  return room;
}

interface ChatViewProps {
  isBn: boolean;
  chat: Chat;
  /** Oldest first. */
  messages: ChatMessage[];
  /** Said before anything else, by support. */
  greeting?: string;
  onSend: (message: ChatMessage) => void;
  onBack: () => void;
  setScreen: (s: string, focusId?: number) => void;
}

/** One person's chat: what is owed, the talk with their sales and payments in it, and the box to write in. */
export default function ChatView({ isBn, chat, messages, greeting, onSend, onBack, setScreen }: ChatViewProps) {
  const {
    customers, suppliers, sales, purchases, purchaseOrders, ledger, accounts, settings, user,
    recordCustomerPayment, recordSupplierPayment, askIfShort, setCurrentInvoice, formatTaka,
  } = useApp();
  const opens = (page: string) => mayOpen(page, user?.rights || []);
  const customer = chat.type === "customer" ? customers.find(c => c.id === chat.recordId) : undefined;
  // What the shop buys and owes is for those who may see that
  const supplier = chat.type === "supplier" && opens("suppliers") ? suppliers.find(s => s.id === chat.recordId) : undefined;
  const due = (customer || supplier)?.due ?? 0;
  const inApp = !chat.phone;

  const [text, setText] = useKept(`chat.text.${chat.id}`, "");
  const [way, setWay] = useKept<Way>(`chat.way.${chat.id}`, () => [...messages].reverse().find(m => m.way)?.way ?? "whatsapp");
  const [typing, setTyping] = useState(false);
  const [paying, setPaying] = useState(false);
  const [count, setCount] = useState(LINES);
  const frame = useRef<HTMLElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const room = useRoom(typing, frame, box);

  const deals = useMemo(
    () => (customer ? customerDeals(customer, sales, ledger) : supplier ? supplierDeals(supplier, purchases, purchaseOrders, ledger) : []),
    [customer, supplier, sales, purchases, purchaseOrders, ledger]
  );
  // Fixed as long as the chat is open, so a new line takes no older one away
  const [start] = useState(() => talkStart(messages, deals, Date.now()));
  const lines = useMemo(() => talkOf(messages, deals, start), [messages, deals, start]);
  const shown = lines.slice(-count);

  // The area is measured from its foot: it opens there, and stays there while a keyboard takes its room
  const newest = lines.at(-1)?.id;
  useLayoutEffect(() => {
    if (area.current) area.current.scrollTop = 0;
  }, [newest]);
  const onScroll = () => {
    const el = area.current;
    if (el && count < lines.length && el.scrollHeight - el.clientHeight + el.scrollTop < 300) setCount(n => n + LINES);
  };

  const openCard = customer ? () => setScreen("customers", customer.id) : supplier ? () => setScreen("suppliers", supplier.id) : undefined;
  const openFile = (file: ChatFile) => (file.of === "account" ? openCard : opens("purchases") ? () => setScreen("purchases") : undefined);
  const openDeal = (deal: Deal) => {
    const sale = deal.saleId && opens("invoice") ? sales.find(s => s.id === deal.saleId) : undefined;
    if (!sale) return undefined;
    return () => {
      setCurrentInvoice(sale);
      setScreen("invoice");
    };
  };

  const reminder =
    !customer || due <= 0
      ? ""
      : isBn
        ? `${chat.name}, nkaebɔ: wo ka wɔ ${settings.shopName} yɛ ${formatTaka(due)}. Tua wɔ MTN MoMo so kɔ ${settings.phone}. Medaase!`
        : `Hello ${chat.name}, a friendly reminder that your balance at ${settings.shopName} is ${formatTaka(due)}. You can pay by MTN MoMo to ${settings.phone}. Thank you!`;
  const [reminded, setReminded] = useKept(`chat.reminder.${chat.id}`, "");
  // Paid before it was sent: a reminder nobody changed never asks for the old amount
  useEffect(() => {
    if (!reminded || reminded === reminder) return;
    if (text === reminded) setText(reminder);
    setReminded(reminder);
  }, [reminder]);
  const remind = () => {
    setText(reminder);
    setReminded(reminder);
    // On a phone the keyboard would come up over what is to be read first
    if (canType()) box.current?.focus();
  };

  const send = () => {
    const words = text.trim();
    if (!words) return;
    onSend({ id: `MSG-${newId()}`, chat: chat.id, from: "me", text: words, at: new Date().toISOString(), ...(inApp ? {} : { way }) });
    setText("");
    if (inApp) return;
    if (!canType()) box.current?.blur();
    // They go out through the phone's own apps
    if (way === "whatsapp") window.open(`https://wa.me/${toWhatsAppNumber(chat.phone)}?text=${encodeURIComponent(words)}`, "_blank", "noopener");
    else window.open(`sms:${chat.phone.replace(/\s/g, "")}?body=${encodeURIComponent(words)}`, "_self");
  };

  // One tap writes them in the box, a second one sends them
  const answers =
    chat.type === "customer"
      ? isBn
        ? ["Wo ntɔdeɛ no ayɛ krado.", "Yɛanya wo sika no. Medaase!", "Nnoɔma foforɔ bɛba ɔkyena."]
        : ["Your order is ready.", "Payment received. Thank you!", "New stock arrives tomorrow."]
      : chat.type === "supplier"
        ? isBn
          ? ["Da bɛn na ɛbɛba?", "Nnoɔma no aba. Medaase!", "Yɛsrɛ wo, mane yɛn boɔ foforɔ no."]
          : ["When will it arrive?", "Goods received. Thank you!", "Please send the new price list."]
        : [];

  const money: Omit<MoneyLineProps, "amount"> | undefined =
    customer && due > 0
      ? {
          label: isBn ? "Ɔde wo ka" : "Owes",
          side: isPhoneNumber(chat.phone) ? { label: isBn ? "Kae no" : "Remind", onClick: remind } : undefined,
          main: { label: isBn ? "Gye" : "Collect", onClick: () => setPaying(true) },
        }
      : supplier
        ? {
            label: due > 0 ? (isBn ? "Aka" : "To pay") : isBn ? "Wɔatua" : "Paid up",
            side: { label: isBn ? "Ahyɛdeɛ" : "Order", onClick: () => setScreen("purchases", supplier.id) },
            main: due > 0 ? { label: isBn ? "Tua" : "Pay", onClick: () => setPaying(true) } : undefined,
          }
        : undefined;

  const who = (
    <>
      <span className="w-[38px] h-[38px] rounded-full border border-nv-200 flex items-center justify-center text-xs font-medium text-ink/70 flex-shrink-0">{chat.avatar}</span>
      <span className="min-w-0 pl-1">
        <span className="block truncate text-base leading-5 font-semibold text-ink">{chat.name}</span>
        {chat.phone ? <span className="num block truncate text-[13px] leading-[18px] text-ink/55">{chat.phone}</span> : null}
      </span>
    </>
  );

  return (
    <section
      ref={frame}
      aria-label={chat.name}
      style={room ? { position: "fixed", zIndex: 20, right: 0, ...room } : undefined}
      className="flex-1 min-w-0 flex flex-col bg-white overflow-hidden"
    >
      <div className="h-[62px] lg:h-[72px] pl-1.5 pr-2 sm:px-5 flex items-center gap-2 border-b border-nv-200 flex-shrink-0">
        <button onClick={onBack} aria-label={isBn ? "San kɔ akyi" : "Go back"} className="sm:hidden w-10 h-11 rounded-full flex items-center justify-center text-ink active:bg-nv-100 flex-shrink-0 cursor-pointer">
          <ArrowLeft size={21} strokeWidth={1.9} />
        </button>
        {openCard ? (
          <button onClick={openCard} className="flex-1 min-w-0 self-stretch flex items-center gap-2 text-left cursor-pointer">
            {who}
          </button>
        ) : (
          <div className="flex-1 min-w-0 flex items-center gap-2">{who}</div>
        )}
        {inApp ? null : (
          <a
            href={`tel:${chat.phone.replace(/\s/g, "")}`}
            aria-label={isBn ? "Frɛ" : "Call"}
            className="w-11 h-11 rounded-full flex items-center justify-center text-ink hover:bg-nv-50 active:bg-nv-100 flex-shrink-0"
          >
            <Phone size={20} strokeWidth={1.8} />
          </a>
        )}
      </div>

      {money ? <MoneyLine {...money} amount={due > 0 ? formatTaka(due) : ""} /> : null}

      <div ref={area} onScroll={onScroll} role="log" className="flex-1 min-h-0 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] flex flex-col-reverse">
        <div className="px-4 sm:px-6 pt-2 pb-4 flex flex-col gap-2">
          {greeting && shown.length === lines.length ? <Bubble>{greeting}</Bubble> : null}
          {shown.map((line, i) => {
            const day = dayText(line.at, isBn);
            const newDay = !i || day !== dayText(shown[i - 1].at, isBn);
            return (
              <div key={line.id} className="flex flex-col gap-2">
                {newDay ? <div className="py-2 text-center text-[13px] text-ink/55">{day}</div> : null}
                {line.message ? (
                  <Bubble
                    mine={line.message.from === "me"}
                    time={clock(line.at)}
                    file={line.message.file && <FileLine file={line.message.file} mine={line.message.from === "me"} onOpen={openFile(line.message.file)} formatTaka={formatTaka} />}
                  >
                    {line.message.text}
                  </Bubble>
                ) : (
                  <DealLine
                    isBn={isBn}
                    deal={line.deal}
                    byShop={!!supplier}
                    account={accounts.find(a => a.id === line.deal.accountId)}
                    onOpen={openDeal(line.deal)}
                    formatTaka={formatTaka}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {inApp || isPhoneNumber(chat.phone) ? (
        <Writer isBn={isBn} box={box} text={text} setText={setText} way={inApp ? undefined : way} setWay={setWay} answers={answers} typing={typing} setTyping={setTyping} onSend={send} />
      ) : (
        <button onClick={openCard} className="h-14 flex-shrink-0 border-t border-nv-200 text-sm font-medium text-em-700 cursor-pointer">
          {isBn ? "Fa fon nɔma ka ho" : "Add phone number"}
        </button>
      )}

      {paying && due > 0 && customer ? (
        <DueSheet
          customer={customer}
          isBn={isBn}
          onClose={() => setPaying(false)}
          onCollect={(amount, account) => {
            recordCustomerPayment(customer.id, amount, account);
            setPaying(false);
          }}
          formatTaka={formatTaka}
        />
      ) : null}
      {paying && due > 0 && supplier ? (
        <PaySheet
          supplier={supplier}
          isBn={isBn}
          onClose={() => setPaying(false)}
          onPay={(amount, account) =>
            askIfShort(account, amount, () => {
              recordSupplierPayment(supplier.id, amount, account);
              setPaying(false);
            })
          }
          formatTaka={formatTaka}
        />
      ) : null}
    </section>
  );
}

interface MoneyLineProps {
  label: string;
  amount: string;
  side?: { label: string; onClick: () => void };
  main?: { label: string; onClick: () => void };
}

/** What is owed, and what can be done about it. */
function MoneyLine({ label, amount, side, main }: MoneyLineProps) {
  const look = "h-10 px-4 rounded-xl flex items-center text-sm whitespace-nowrap flex-shrink-0 cursor-pointer";
  return (
    <div className="h-[60px] pl-5 pr-4 sm:px-6 flex items-center gap-2 border-b border-nv-200 flex-shrink-0">
      {/* A long amount goes under its label: it is never cut */}
      <span className="flex-1 min-w-0 flex flex-wrap items-baseline gap-x-2 whitespace-nowrap">
        <span className="text-sm leading-[18px] text-ink/60">{label}</span>
        <span className="num text-[19px] leading-[22px] font-medium text-ink">{amount}</span>
      </span>
      {side ? (
        <button onClick={side.onClick} className={`${look} border border-nv-200 bg-white hover:bg-nv-50 active:bg-nv-100 text-ink`}>
          {side.label}
        </button>
      ) : null}
      {main ? (
        <button onClick={main.onClick} className={`${look} bg-em-700 hover:bg-em-800 active:bg-em-900 text-white font-medium`}>
          {main.label}
        </button>
      ) : null}
    </div>
  );
}

function Bubble({ mine, time, file, children }: { mine?: boolean; time?: string; file?: ReactNode; children: ReactNode }) {
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[min(304px,92%)] sm:max-w-md rounded-[18px] border px-3.5 pt-2.5 pb-2 text-[15px] leading-[21px] text-ink ${
          mine ? "bg-em-50 border-em-200 rounded-br-md" : "bg-white border-nv-200 rounded-bl-md"
        }`}
      >
        {file}
        <span className="whitespace-pre-wrap break-words">{children}</span>
        {time ? (
          <span className="num float-right ml-3 mt-1.5 flex items-center gap-1 text-xs text-ink/55 whitespace-nowrap">
            {time}
            {mine ? <Check size={14} strokeWidth={1.8} className="text-em-700" aria-hidden /> : null}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** What hangs on a message. */
function FileLine({ file, mine, onOpen, formatTaka }: { file: ChatFile; mine: boolean; onOpen?: () => void; formatTaka: (n: number) => string }) {
  const Tag = onOpen ? "button" : "div";
  return (
    <Tag onClick={onOpen} className={`mb-2 -mx-1.5 w-[calc(100%+12px)] h-11 px-3 rounded-xl border bg-white flex items-center gap-2.5 text-sm text-left ${mine ? "border-em-200" : "border-nv-200"} ${onOpen ? "cursor-pointer" : ""}`}>
      <FileText size={17} strokeWidth={1.7} className="text-ink/60 flex-shrink-0" aria-hidden />
      <span className="flex-1 min-w-0 truncate">{file.title}</span>
      {file.amount ? <span className="num font-medium flex-shrink-0">{formatTaka(file.amount)}</span> : null}
    </Tag>
  );
}

const DEAL_ICON = { bought: ShoppingBag, returned: Undo2, paid: Wallet, ordered: ClipboardList };

interface DealLineProps {
  isBn: boolean;
  deal: Deal;
  /** The shop is the one that bought and paid. */
  byShop: boolean;
  account?: { id: string; name: string };
  onOpen?: () => void;
  formatTaka: (n: number) => string;
}

/** A sale, an order or a payment, where it happened in the talk. */
function DealLine({ isBn, deal, byShop, account, onOpen, formatTaka }: DealLineProps) {
  const Icon = DEAL_ICON[deal.what];
  const credit = deal.credit || 0;
  const all = credit >= deal.amount;
  const bought = isBn ? (byShop ? "Woatɔ" : "Wɔatɔ") : "Bought";
  const name = {
    bought: all ? `${bought} ${isBn ? "bosea" : "on credit"}` : bought,
    returned: isBn ? "Asan aba" : "Returned",
    ordered: isBn ? "Ahyɛdeɛ" : "Ordered",
    paid:
      !account || (isBn && account.id === "cash") ? (isBn ? "Wɔatua" : "Paid")
      : account.id === "cash" ? "Paid in cash"
      : isBn ? `Wɔatua wɔ ${account.name} so`
      : `Paid by ${account.name}`,
  }[deal.what];
  const Tag = onOpen ? "button" : "div";
  return (
    <Tag onClick={onOpen} className={`self-center max-w-full py-1.5 flex flex-wrap items-center justify-center gap-x-1.5 text-[13px] leading-5 text-ink/60 ${onOpen ? "cursor-pointer" : ""}`}>
      <Icon size={14} strokeWidth={1.7} aria-hidden />
      <span>{name}</span>
      <span className="num font-medium text-ink">{formatTaka(deal.amount)}</span>
      {credit > 0 && !all ? (
        <span className="num">
          · {formatTaka(credit)} {isBn ? "bosea" : "on credit"}
        </span>
      ) : null}
      {onlyDay(deal.at) ? null : <span className="num">· {clock(deal.at)}</span>}
    </Tag>
  );
}

interface WriterProps {
  isBn: boolean;
  box: RefObject<HTMLTextAreaElement | null>;
  text: string;
  setText: (text: string) => void;
  /** None inside the app. */
  way?: Way;
  setWay: (way: Way) => void;
  /** Offered while the box is entered and still empty. */
  answers: string[];
  typing: boolean;
  setTyping: (typing: boolean) => void;
  onSend: () => void;
}

/** The box to write in: it grows with the text, and the send button comes with the first word. */
function Writer({ isBn, box, text, setText, way, setWay, answers, typing, setTyping, onSend }: WriterProps) {
  /** Longer than one line: the way it is sent then stands over the text instead of beside it. */
  const [tall, setTall] = useState(false);
  /** Just sent: the ready answers wait until the box is entered again. */
  const [sent, setSent] = useState(false);

  useLayoutEffect(() => {
    const el = box.current!;
    let width = 0;
    const fit = () => {
      width = el.clientWidth;
      // Not on screen yet: a phone shows the list first
      if (!width) return;
      el.style.height = "0px";
      const needs = el.scrollHeight;
      el.style.height = `${Math.min(needs, TALLEST)}px`;
      if (!text) setTall(false);
      else if (needs > 50) setTall(true);
    };
    fit();
    // Also when it comes on screen, or the phone is turned
    const seen = new ResizeObserver(() => el.clientWidth !== width && fit());
    seen.observe(el);
    return () => seen.disconnect();
  }, [box, text, tall]);

  const send = () => {
    setSent(true);
    onSend();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // A phone's return key starts a new line, as in its other chats
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || !canType()) return;
    e.preventDefault();
    send();
  };

  return (
    <>
      {typing && !text && !sent && answers.length ? (
        <div className="px-5 sm:px-6 border-t border-nv-200 flex-shrink-0">
          {answers.map((answer, i) => (
            <button
              key={answer}
              type="button"
              onMouseDown={stayInBox}
              onClick={() => setText(answer)}
              className={`block w-full h-[46px] text-left text-[15px] text-ink truncate cursor-pointer ${i ? "border-t border-nv-100" : ""}`}
            >
              {answer}
            </button>
          ))}
        </div>
      ) : null}
      <div data-foot className="flex-shrink-0">
        {/* A toast stands above this line, however tall the box is */}
        <div className="border-t border-nv-200" />
        <form
          onSubmit={e => {
            e.preventDefault();
            send();
          }}
          className="px-3 sm:px-5 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] flex items-end gap-2"
        >
          <div className={`flex-1 min-w-0 px-4 rounded-[23px] border ${typing || text ? "border-em-700" : "border-nv-200"} ${tall ? "" : "flex items-center"}`}>
            {way ? <WayPick isBn={isBn} way={way} setWay={setWay} over={tall} /> : null}
            <textarea
              ref={box}
              rows={1}
              value={text}
              onChange={e => {
                setSent(false);
                setText(e.target.value);
              }}
              onFocus={() => {
                setSent(false);
                setTyping(true);
              }}
              onBlur={() => setTyping(false)}
              onKeyDown={onKeyDown}
              aria-label={isBn ? "Nkrasɛm" : "Message"}
              placeholder={isBn ? "Nkrasɛm" : "Message"}
              className={`block flex-1 w-full min-w-0 resize-none bg-transparent border-0 px-0 pb-3 ${way && tall ? "pt-1.5" : "pt-3"} text-base sm:text-[15px] leading-[21px]! text-ink placeholder:text-ink/45 focus:outline-hidden focus:shadow-none!`}
            />
          </div>
          {text.trim() ? (
            <button
              type="submit"
              onMouseDown={stayInBox}
              aria-label={isBn ? "Mane" : "Send"}
              className="w-[46px] h-[46px] rounded-full bg-em-700 hover:bg-em-800 active:bg-em-900 text-white flex items-center justify-center flex-shrink-0 cursor-pointer"
            >
              <SendHorizontal size={19} strokeWidth={1.9} />
            </button>
          ) : null}
        </form>
      </div>
    </>
  );
}

/** WhatsApp or SMS. */
function WayPick({ isBn, way, setWay, over }: { isBn: boolean; way: Way; setWay: (way: Way) => void; over: boolean }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  useBack(open ? 1 : 0, close);
  useEffect(() => {
    if (!open) return;
    // The cursor stays in the text, so it is not heard here
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const label = isBn ? "Fa so mane" : "Send by";
  return (
    <span className={over ? "relative block w-fit pt-2.5" : "relative flex-shrink-0 pr-3 mr-3 border-r border-nv-200"}>
      <button
        type="button"
        onMouseDown={stayInBox}
        onClick={() => setOpen(!open)}
        aria-label={`${label} ${WAYS.find(w => w.id === way)!.label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        className="relative flex items-center gap-1 text-sm leading-[21px] text-ink whitespace-nowrap cursor-pointer after:absolute after:-left-4 after:-right-3 after:-inset-y-3"
      >
        {WAYS.find(w => w.id === way)!.label}
        <ChevronDown size={15} strokeWidth={1.8} className="text-ink/60" aria-hidden />
      </button>
      {open ? (
        <>
          <div className="fixed inset-0 z-[70]" onMouseDown={stayInBox} onClick={close} aria-hidden />
          <div role="menu" aria-label={label} className="absolute z-[71] -left-4 bottom-full mb-4 w-44 py-1.5 bg-white rounded-xl border border-nv-200 shadow-lg">
            {WAYS.map(w => (
              <button
                key={w.id}
                type="button"
                role="menuitemradio"
                aria-checked={w.id === way}
                onMouseDown={stayInBox}
                onClick={() => {
                  setWay(w.id);
                  close();
                }}
                className={`${menuLine} justify-between`}
              >
                {w.label}
                {w.id === way ? <Check size={17} strokeWidth={1.9} className="text-em-700" aria-hidden /> : null}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </span>
  );
}
