import { useState } from "react";
import { Send, Check, RefreshCw, ExternalLink } from "lucide-react";
import { useApp } from "../context/AppContext";
import BottomSheet from "../components/BottomSheet";
import PlainPage, { UTabs, plain } from "../components/PlainPage";

interface MarketingProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

type CampaignType = "promotional" | "due_reminder" | "festival" | "new_arrival";
type Audience = "all" | "dues" | "vip";

const TYPE_LABEL: Record<CampaignType, { en: string; bn: string }> = {
  promotional: { en: "Offer", bn: "Dawubɔ" },
  due_reminder: { en: "Due reminder", bn: "Aka nkaebɔ" },
  festival: { en: "Festival", bn: "Afahyɛ" },
  new_arrival: { en: "New stock", bn: "Nneɛma foforɔ" },
};

/** SMS credit packs — the price per SMS is what the cost estimate uses. */
const PACKS = [
  { count: 500, price: 200 },
  { count: 1500, price: 550 },
  { count: 5000, price: 1750 },
];
const PRICE_PER_SMS = PACKS[0].price / PACKS[0].count;

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";

export default function Marketing({ lang }: MarketingProps) {
  const { smsCampaigns, smsBalance, metaAdSync, sendSMSCampaign, updateMetaSync, topupSMSBalance, customers, products, settings, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  const shop = settings.shopName || "our shop";

  const [tab, setTab] = useState<"campaigns" | "templates" | "facebook">("campaigns");
  const [sheet, setSheet] = useState<"new" | "buy" | null>(null);

  // New campaign
  const [title, setTitle] = useState("");
  const [type, setType] = useState<CampaignType>("promotional");
  const [audience, setAudience] = useState<Audience>("all");
  const [message, setMessage] = useState("");
  const [pack, setPack] = useState(1);

  const audienceCount: Record<Audience, number> = {
    all: customers.length,
    dues: customers.filter(c => c.due > 0).length,
    vip: customers.filter(c => c.status === "vip").length,
  };
  const recipients = audienceCount[audience];
  const parts = Math.max(1, Math.ceil(message.length / 160));
  const credits = recipients * parts;
  const enoughCredits = credits <= smsBalance;
  const canSend = message.trim().length > 0 && recipients > 0 && enoughCredits;

  const templates: Array<{ title: string; type: CampaignType; audience: Audience; text: string }> = [
    { title: isBn ? "Weekend nkabuom" : "Weekend offer", type: "promotional", audience: "all", text: `Hello! Get 10% off everything this Saturday at ${shop}. See you soon!` },
    { title: isBn ? "Aka nkaebɔ" : "Due reminder", type: "due_reminder", audience: "dues", text: `Hello, a friendly reminder that you have a balance at ${shop}. You can pay by MTN MoMo to ${settings.phone}. Medaase!` },
    { title: isBn ? "Akwasidae nkyia" : "Akwasidae greetings", type: "festival", audience: "all", text: `Happy Akwasidae from ${shop}! Free delivery on orders above ₵150 this week.` },
    { title: isBn ? "Nneɛma foforɔ aba" : "New stock arrived", type: "new_arrival", audience: "vip", text: `Fresh stock just arrived at ${shop} — Gino rice, Frytol oil and more. Come early!` },
  ];

  const openNew = (tpl?: (typeof templates)[number]) => {
    setTitle(tpl?.title || "");
    setType(tpl?.type || "promotional");
    setAudience(tpl?.audience || "all");
    setMessage(tpl?.text || "");
    setSheet("new");
  };

  const send = () => {
    if (!canSend) return;
    sendSMSCampaign({
      title: title.trim() || TYPE_LABEL[type].en,
      titleBn: title.trim() || TYPE_LABEL[type].bn,
      type,
      recipientCount: recipients,
      message: message.trim(),
      messageBn: message.trim(),
      cost: Math.round(credits * PRICE_PER_SMS * 100) / 100,
    });
    setSheet(null);
  };

  const sentCampaigns = smsCampaigns.filter(c => c.status === "sent");
  const totalSent = sentCampaigns.reduce((s, c) => s + c.recipientCount, 0);

  return (
    <PlainPage
      footer={
        tab === "facebook" ? undefined : (
          <button onClick={() => openNew()} className={plain.btn}>
            {isBn ? "SMS kampaen foforɔ" : "New SMS campaign"}
          </button>
        )
      }
    >
      {/* Summary */}
      <div>
        <div className={plain.label}>{isBn ? "SMS a aka" : "SMS left"}</div>
        <div className="flex items-baseline justify-between gap-3">
          <span className={plain.big}>{tNum(smsBalance)}</span>
          <button onClick={() => setSheet("buy")} className={plain.link}>
            {isBn ? "Tɔ bi ka ho" : "Buy more"}
          </button>
        </div>
      </div>
      <div className={plain.list}>
        <div className={plain.row}>
          <span className="text-ink/55">{isBn ? "SMS a wɔamane" : "SMS sent"}</span>
          <span className="num font-medium">{tNum(totalSent)}</span>
        </div>
        <div className={plain.row}>
          <span className="text-ink/55">{isBn ? "Kampaen" : "Campaigns"}</span>
          <span className="num font-medium">{tNum(sentCampaigns.length)}</span>
        </div>
      </div>

      <UTabs
        items={[
          { id: "campaigns", label: isBn ? "Kampaen" : "Campaigns" },
          { id: "templates", label: isBn ? "Nhwɛsodeɛ" : "Templates" },
          { id: "facebook", label: "Facebook" },
        ]}
        value={tab}
        onChange={setTab}
      />

      {/* Campaigns */}
      {tab === "campaigns" &&
        (smsCampaigns.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink/55">{isBn ? "Kampaen biara nni hɔ" : "No campaigns yet"}</p>
        ) : (
          <div className={plain.list}>
            {smsCampaigns.map(c => (
              <div key={c.id} className={plain.row}>
                <span className="min-w-0">
                  <span className="block truncate">{isBn ? c.titleBn : c.title}</span>
                  <span className={`block truncate ${plain.sub}`}>
                    {c.status === "sent" ? c.date.replace(/,\s*\d{4}$/, "") : isBn ? "Wɔahyehyɛ" : "Scheduled"} ·{" "}
                    {TYPE_LABEL[c.type] ? (isBn ? TYPE_LABEL[c.type].bn : TYPE_LABEL[c.type].en) : c.type}
                  </span>
                </span>
                <span className="text-right flex-shrink-0">
                  <span className="block num font-medium">{formatTaka(c.cost)}</span>
                  <span className={`block ${plain.sub}`}>
                    <span className="num">{tNum(c.recipientCount)}</span> {isBn ? "nnipa" : "people"}
                  </span>
                </span>
              </div>
            ))}
          </div>
        ))}

      {/* Templates */}
      {tab === "templates" && (
        <div className={plain.list}>
          {templates.map(tpl => (
            <div key={tpl.title} className={plain.row}>
              <span className="min-w-0">
                <span className="block truncate">{tpl.title}</span>
                <span className={`block truncate ${plain.sub}`}>{tpl.text}</span>
              </span>
              <button onClick={() => openNew(tpl)} className={`${plain.link} flex-shrink-0`}>
                {isBn ? "Fa" : "Use"}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Facebook */}
      {tab === "facebook" && (
        <>
          <div className={plain.section}>
            <span>{isBn ? "Facebook katalɔg" : "Facebook catalog"}</span>
            <button onClick={() => updateMetaSync({ catalogSynced: true, syncedProductsCount: products.length })} className={`${plain.link} flex items-center gap-1`}>
              <RefreshCw size={13} /> {isBn ? "San ka bom" : "Sync now"}
            </button>
          </div>
          <div className={`${plain.list} -mt-2.5`}>
            {[
              [isBn ? "Gyinabea" : "Status", metaAdSync.catalogSynced ? (isBn ? "Ɛreyɛ adwuma" : "Synced") : isBn ? "Ɛnka bom" : "Not synced"],
              [isBn ? "Nneɛma" : "Products", `${tNum(products.length)}`],
              ["Pixel ID", metaAdSync.pixelId],
              [isBn ? "Nkrataa a ɛfiri dawubɔ" : "Orders from ads", tNum(metaAdSync.conversions)],
            ].map(([k, v]) => (
              <div key={k} className={plain.row}>
                <span className="text-ink/55 flex-shrink-0">{k}</span>
                <span className="num font-medium truncate">{v}</span>
              </div>
            ))}
            <a href="https://adsmanager.facebook.com/" target="_blank" rel="noreferrer" className={plain.row}>
              <span>{isBn ? "Yɛ dawubɔ" : "Run an ad"}</span>
              <span className={`${plain.link} flex items-center gap-1 flex-shrink-0`}>
                {isBn ? "Bue" : "Open Ads Manager"} <ExternalLink size={13} />
              </span>
            </a>
          </div>
        </>
      )}

      {/* ---------------- New campaign ---------------- */}
      <BottomSheet
        open={sheet === "new"}
        onClose={() => setSheet(null)}
        title={isBn ? "SMS kampaen foforɔ" : "New SMS campaign"}
        footer={
          <div className="space-y-2">
            {!enoughCredits && recipients > 0 && (
              <button onClick={() => setSheet("buy")} className="w-full text-xs font-semibold text-ink text-center cursor-pointer">
                {isBn ? "SMS nnɔɔso — tɔ bi ka ho" : `Not enough credits (${tNum(smsBalance)}) — buy more`}
              </button>
            )}
            <button
              onClick={send}
              disabled={!canSend}
              className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              <Send size={17} />
              {recipients > 0 ? (isBn ? `Mane kɔ nnipa ${tNum(recipients)}` : `Send to ${tNum(recipients)} ${recipients === 1 ? "person" : "people"}`) : isBn ? "Obiara nni hɔ" : "No one to send to"}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className={label}>{isBn ? "Kɔ hwan" : "Send to"}</label>
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: "all", label: isBn ? "Nyinaa" : "Everyone" },
                { id: "dues", label: isBn ? "Wɔde ka" : "Owe you" },
                { id: "vip", label: "VIP" },
              ] as const).map(a => (
                <button
                  key={a.id}
                  onClick={() => setAudience(a.id)}
                  className={`h-9 rounded-xl border text-xs whitespace-nowrap cursor-pointer ${audience === a.id ? "border-em-600 bg-em-50 text-ink font-medium" : "border-nv-200 bg-white text-ink/70"}`}
                >
                  {a.label} · {tNum(audienceCount[a.id])}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={label}>
              {isBn ? "Din" : "Name"} <span className="font-normal text-ink/40">({isBn ? "wo nko ara hunu" : "only you see this"})</span>
            </label>
            <input value={title} onChange={e => setTitle(e.target.value)} placeholder={isBn ? "sɛ: Weekend nkabuom" : "e.g. Weekend offer"} className={field} />
          </div>
          <div>
            <label className={label}>{isBn ? "Nkrasɛm" : "Message"}</label>
            <textarea
              rows={4}
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder={isBn ? "Kyerɛw wo nkrasɛm..." : "Write your message..."}
              className="w-full px-3 py-2.5 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden resize-none"
            />
            <div className="flex justify-between text-[11px] text-ink/45 mt-1">
              <span>
                {parts > 1 ? (isBn ? `SMS ${parts} biara` : `${parts} SMS each`) : isBn ? "SMS 1" : "1 SMS each"}
              </span>
              <span className="num">{message.length}/160</span>
            </div>
          </div>
          <div className="rounded-xl bg-nv-50 border border-nv-200 px-3.5 py-3 flex items-center justify-between text-sm">
            <span className="text-ink/60">
              {tNum(credits)} {isBn ? "SMS" : "credits"} · {isBn ? "aka" : "you have"} {tNum(smsBalance)}
            </span>
            <span className="num font-semibold text-ink">≈ {formatTaka(Math.round(credits * PRICE_PER_SMS * 100) / 100)}</span>
          </div>
        </div>
      </BottomSheet>

      {/* ---------------- Buy credits ---------------- */}
      <BottomSheet
        open={sheet === "buy"}
        onClose={() => setSheet(null)}
        title={isBn ? "Tɔ SMS" : "Buy SMS credits"}
        footer={
          <button
            onClick={() => {
              topupSMSBalance(PACKS[pack].count);
              setSheet(null);
            }}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Check size={18} /> {isBn ? "Tɔ" : "Buy"} {tNum(PACKS[pack].count)} · <span className="num">{formatTaka(PACKS[pack].price)}</span>
          </button>
        }
      >
        <div className="space-y-2">
          {PACKS.map((p, i) => (
            <button
              key={p.count}
              onClick={() => setPack(i)}
              className={`w-full px-4 py-3.5 rounded-xl border flex items-center justify-between gap-3 text-left cursor-pointer ${
                pack === i ? "border-em-500 bg-em-50/60 ring-2 ring-em-500/10" : "border-nv-200 hover:bg-nv-50"
              }`}
            >
              <div>
                <div className="num text-sm font-semibold text-ink">
                  {tNum(p.count)} {isBn ? "SMS" : "credits"}
                </div>
                <div className="num text-xs text-ink/50">
                  {formatTaka(Math.round((p.price / p.count) * 100) / 100)} {isBn ? "baako" : "each"}
                </div>
              </div>
              <span className="num text-sm font-bold text-ink">{formatTaka(p.price)}</span>
            </button>
          ))}
          <p className="text-xs text-ink/45 pt-1">{isBn ? "Tua wɔ MTN MoMo anaa Telecel Cash so." : "Pay with MTN MoMo or Telecel Cash."}</p>
        </div>
      </BottomSheet>
    </PlainPage>
  );
}
