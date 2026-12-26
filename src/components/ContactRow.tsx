import { MessageCircle, MessageSquare, MessagesSquare, Phone } from "lucide-react";
import { isPhoneNumber } from "../utils/auth";
import { toWhatsAppNumber } from "../utils/receiptPdf";

type Way = "call" | "whatsapp" | "sms" | "chat";

interface ContactRowProps {
  isBn: boolean;
  phone: string;
  /** In the order they are shown. */
  ways: Way[];
  /** Written for them already, for WhatsApp and SMS. */
  message?: string;
  onChat?: () => void;
  /** Without the line under it. */
  end?: boolean;
}

/** The ways to reach a person, side by side. A way that needs a number shows only when there is one. */
export default function ContactRow({ isBn, phone, ways, message, onChat, end }: ContactRowProps) {
  const number = isPhoneNumber(phone) ? phone.replace(/\s/g, "") : "";
  const text = message ? encodeURIComponent(message) : "";
  const all = {
    call: { icon: Phone, label: isBn ? "Frɛ" : "Call", href: number && `tel:${number}` },
    whatsapp: { icon: MessageCircle, label: "WhatsApp", href: number && `https://wa.me/${toWhatsAppNumber(number)}${text && `?text=${text}`}` },
    sms: { icon: MessageSquare, label: "SMS", href: number && `sms:${number}${text && `?body=${text}`}` },
    chat: { icon: MessagesSquare, label: isBn ? "Nkɔmbɔ" : "Chat", href: "" },
  };
  const shown = ways.filter(w => (w === "chat" ? !!onChat : !!all[w].href));
  if (!shown.length) return null;
  const look = "flex-1 h-12 flex items-center justify-center gap-2 text-sm font-medium text-em-700 hover:text-em-800 cursor-pointer";
  return (
    <div className={`flex-1 flex border-b ${end ? "border-transparent" : "border-nv-100"}`}>
      {shown.map(w => {
        const { icon: Icon, label, href } = all[w];
        const inside = (
          <>
            <Icon size={17} strokeWidth={1.8} aria-hidden /> {label}
          </>
        );
        return w === "chat" ? (
          <button key={w} type="button" onClick={onChat} className={look}>
            {inside}
          </button>
        ) : (
          <a key={w} href={href} {...(w === "whatsapp" ? { target: "_blank", rel: "noreferrer" } : {})} className={look}>
            {inside}
          </a>
        );
      })}
    </div>
  );
}
