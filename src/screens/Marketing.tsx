import { useState } from "react";
import { RefreshCw, ExternalLink } from "lucide-react";
import { useApp } from "../context/AppContext";
import { useKept } from "../context/Trail";
import PlainPage, { Split, UTabs, plain } from "../components/PlainPage";
import PlainSheet, { Ends, Field, LongField, MainButton, Row, Tap, Words, greenLink, mainButton, type Need } from "../components/SheetKit";
import { isPhoneNumber } from "../utils/auth";

interface MarketingProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

type CampaignType = "promotional" | "due_reminder" | "festival" | "new_arrival";
type Audience = "all" | "dues" | "vip";

interface Template {
  title: string;
  type: CampaignType;
  audience: Audience;
  text: string;
}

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

export default function Marketing({ lang }: MarketingProps) {
  const { smsCampaigns, smsBalance, metaAdSync, updateMetaSync, topupSMSBalance, askIfShort, accounts, products, settings, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  const shop = settings.shopName || "our shop";

  const [tab, setTab] = useKept<"campaigns" | "templates" | "facebook">("marketing.tab", "campaigns");
  /** The new SMS being written, and the ready message it starts from. */
  const [writing, setWriting] = useState<{ start: number | null } | null>(null);
  const [buying, setBuying] = useState(false);
  const [pack, setPack] = useState(1);

  const templates: Template[] = [
    { title: isBn ? "Weekend nkabuom" : "Weekend offer", type: "promotional", audience: "all", text: `Hello! Get 10% off everything this Saturday at ${shop}. See you soon!` },
    { title: isBn ? "Aka nkaebɔ" : "Due reminder", type: "due_reminder", audience: "dues", text: `Hello, a friendly reminder that you have a balance at ${shop}. You can pay by MTN MoMo to ${settings.phone}. Medaase!` },
    { title: isBn ? "Akwasidae nkyia" : "Akwasidae greetings", type: "festival", audience: "all", text: `Happy Akwasidae from ${shop}! Free delivery on orders above ₵150 this week.` },
    { title: isBn ? "Nneɛma foforɔ aba" : "New stock arrived", type: "new_arrival", audience: "vip", text: `Fresh stock just arrived at ${shop} — Gino rice, Frytol oil and more. Come early!` },
  ];

  // Credits are paid with mobile money: from the wallet that holds enough
  const wallets = accounts.filter(a => a.id === "bkash" || a.id === "nagad");
  const wallet = wallets.find(a => a.balance >= PACKS[pack].price) || wallets[0] || accounts[0];

  const sentCampaigns = smsCampaigns.filter(c => c.status === "sent");
  const totalSent = sentCampaigns.reduce((s, c) => s + c.recipientCount, 0);

  return (
    <PlainPage
      footer={
        tab === "facebook" ? undefined : (
          <button onClick={() => setWriting({ start: null })} className={plain.btn}>
            {isBn ? "SMS kampaen foforɔ" : "New SMS campaign"}
          </button>
        )
      }
    >
      <Split
        side={
          <>
            <div>
              <div className={plain.label}>{isBn ? "SMS a aka" : "SMS left"}</div>
              <div className="flex items-baseline justify-between gap-3">
                <span className={plain.big}>{tNum(smsBalance)}</span>
                <button onClick={() => setBuying(true)} className={plain.link}>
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
          </>
        }
      >
        <UTabs
          fit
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
            {templates.map((tpl, i) => (
              <div key={tpl.title} className={plain.row}>
                <span className="min-w-0">
                  <span className="block truncate">{tpl.title}</span>
                  <span className={`block truncate ${plain.sub}`}>{tpl.text}</span>
                </span>
                <button onClick={() => setWriting({ start: i })} className={`${plain.link} flex-shrink-0`}>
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
      </Split>

      {/* Kept while credits are bought, so nothing written is lost */}
      {writing && <NewSmsSheet isBn={isBn} open={!buying} templates={templates} start={writing.start} onBuy={() => setBuying(true)} onClose={() => setWriting(null)} />}

      {/* ---------------- Buy credits ---------------- */}
      {buying ? (
        <PlainSheet
          isBn={isBn}
          onClose={() => setBuying(false)}
          depth={writing ? 2 : 1}
          title={isBn ? "Tɔ SMS" : "Buy SMS credits"}
          footer={
            <button
              onClick={() =>
                askIfShort(wallet.id, PACKS[pack].price, () => {
                  topupSMSBalance(PACKS[pack].count, PACKS[pack].price, wallet.id);
                  setBuying(false);
                })
              }
              className={mainButton}
            >
              {isBn ? "Tɔ" : "Buy"} {tNum(PACKS[pack].count)} · <span className="num -ml-1">{formatTaka(PACKS[pack].price)}</span>
            </button>
          }
        >
          {PACKS.map((p, i) => (
            <Tap
              key={p.count}
              on={pack === i}
              onClick={() => setPack(i)}
              label={
                <span className="num">
                  {tNum(p.count)} {isBn ? "SMS" : "credits"}
                </span>
              }
              note={`${formatTaka(Math.round((p.price / p.count) * 100) / 100)} ${isBn ? "baako" : "each"}`}
              value={formatTaka(p.price)}
            />
          ))}
          <Row label={isBn ? "Tua fi" : "Paid from"} end>
            {isBn ? wallet.nameBn : wallet.name}
          </Row>
        </PlainSheet>
      ) : null}
    </PlainPage>
  );
}

interface NewSmsSheetProps {
  isBn: boolean;
  open: boolean;
  templates: Template[];
  start: number | null;
  onBuy: () => void;
  onClose: () => void;
}

/** An SMS to many people: pick a ready message, or write one. */
function NewSmsSheet({ isBn, open, templates, start, onBuy, onClose }: NewSmsSheetProps) {
  const { customers, smsBalance, sendSMSCampaign, tNum, formatTaka } = useApp();
  const [audience, setAudience] = useState<Audience>(start === null ? "all" : templates[start].audience);
  const [picked, setPicked] = useState<number | null>(start);
  const [texts, setTexts] = useState(() => templates.map(t => t.text));
  /** The page for a message of their own. What is written there stays when they go back. */
  const [ownOpen, setOwnOpen] = useState(false);
  const [own, setOwn] = useState({ text: "", name: "" });

  // An SMS goes to a number: whoever has none is not counted
  const reached = customers.filter(c => isPhoneNumber(c.phone));
  const count: Record<Audience, number> = {
    all: reached.length,
    dues: reached.filter(c => c.due > 0).length,
    vip: reached.filter(c => c.status === "vip").length,
  };
  const message = (ownOpen ? own.text : picked === null ? "" : texts[picked]).trim();
  const people = count[audience];
  const parts = Math.max(1, Math.ceil(message.length / 160));
  const credits = people * parts;
  const cost = Math.round(credits * PRICE_PER_SMS * 100) / 100;
  const enough = credits <= smsBalance;
  const need: Need = !message
    ? !ownOpen && picked === null
      ? { say: isBn ? "Paw nkrasɛm" : "Choose a message" }
      : isBn ? "Nkrasɛm" : "Message"
    : people === 0 ? { say: isBn ? "Obiara nni hɔ" : "No one to send to" }
    : !enough && { say: isBn ? "SMS nnɔɔso" : "Not enough credits" };

  const send = () => {
    if (need) return;
    const ready = ownOpen || picked === null ? null : templates[picked];
    const type = ready?.type || "promotional";
    const name = ready ? ready.title : own.name.trim();
    sendSMSCampaign({
      title: name || TYPE_LABEL[type].en,
      titleBn: name || TYPE_LABEL[type].bn,
      type,
      recipientCount: people,
      message,
      messageBn: message,
      cost,
    });
    onClose();
  };

  const audiences = (
    <Words
      fit
      value={audience}
      onChange={setAudience}
      items={[
        { id: "all", label: `${isBn ? "Nyinaa" : "Everyone"} ${tNum(count.all)}` },
        { id: "dues", label: `${isBn ? "Wɔde ka" : "Owe you"} ${tNum(count.dues)}` },
        { id: "vip", label: `VIP ${tNum(count.vip)}` },
      ]}
    />
  );
  const price = (
    <Row label={isBn ? `SMS ${tNum(credits)} / ${tNum(smsBalance)}` : `${tNum(credits)} of ${tNum(smsBalance)} credits`} end>
      {formatTaka(cost)}
    </Row>
  );

  return (
    <PlainSheet
      isBn={isBn}
      open={open}
      onClose={onClose}
      onBack={ownOpen ? () => setOwnOpen(false) : undefined}
      title={isBn ? "SMS foforɔ" : "New SMS"}
      footer={
        <>
          {!enough && message ? (
            <button type="button" onClick={onBuy} className={`${greenLink} block w-full pb-3 text-center`}>
              {isBn ? "SMS nnɔɔso — tɔ bi ka ho" : "Not enough credits — buy more"}
            </button>
          ) : null}
          <MainButton isBn={isBn} onClick={send} need={need}>
            {people > 0
              ? isBn
                ? `Mane kɔ nnipa ${tNum(people)}`
                : `Send to ${tNum(people)} ${people === 1 ? "person" : "people"}`
              : isBn
              ? "Obiara nni hɔ"
              : "No one to send to"}
          </MainButton>
        </>
      }
    >
      {audiences}
      {ownOpen ? (
        <>
          <div className="border-b border-nv-100 focus-within:border-em-700 focus-within:shadow-[0_1px_0_0_var(--color-em-700)]">
            <LongField
              autoFocus
              name={isBn ? "Nkrasɛm" : "Message"}
              placeholder={isBn ? "Kyerɛw wo nkrasɛm..." : "Write your message..."}
              value={own.text}
              onChange={text => setOwn({ ...own, text })}
              className="py-3.5 text-[15px] leading-[22px] min-h-[94px]"
            />
          </div>
          <Ends
            left={isBn ? `${tNum(own.text.length)} / 160` : `${tNum(own.text.length)} of 160`}
            right={parts > 1 ? (isBn ? `SMS ${parts} biara` : `${parts} SMS each`) : isBn ? "SMS 1" : "1 SMS each"}
          />
          <Field label={isBn ? "Din" : "Name"} value={own.name} onChange={name => setOwn({ ...own, name })} placeholder={isBn ? "Fa ka ho" : "Add"} />
          {price}
        </>
      ) : (
        <>
          {templates.map((t, i) => {
            const on = picked === i;
            return (
              <div key={t.title} className={on ? "border-b border-nv-100" : ""}>
                <Tap
                  label={t.title}
                  on={on}
                  end={on}
                  onClick={() => {
                    setPicked(i);
                    setAudience(t.audience);
                  }}
                />
                {on ? (
                  <LongField
                    name={isBn ? "Nkrasɛm" : "Message"}
                    value={texts[i]}
                    onChange={text => setTexts(texts.map((old, n) => (n === i ? text : old)))}
                    className="-mt-1.5 pb-3 pr-8 text-sm leading-[21px] text-ink/55! focus:text-ink!"
                  />
                ) : null}
              </div>
            );
          })}
          <Tap label={isBn ? "Kyerɛw wo deɛ" : "Write my own"} go onClick={() => setOwnOpen(true)} />
          {price}
        </>
      )}
    </PlainSheet>
  );
}
