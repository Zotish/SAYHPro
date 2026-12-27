import { useMemo, useState } from "react";
import { ChevronRight, Copy, Landmark, MessageCircle, Share2, Smartphone } from "lucide-react";
import { useApp, BankAccountApplication, SMELoanOffer, PaymentLinkItem } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { useWhen } from "../context/useWhen";
import { loanBalances } from "../utils/financialStatements";
import { toast } from "../components/Toast";
import PlainPage, { Split, UTabs, plain } from "../components/PlainPage";
import PlainSheet, { Bars, Ends, Field, Hero, HeroField, MainButton, Question, Row, Steps, Tap, canType, mainButton, rawAmount, type Need } from "../components/SheetKit";
import useAccountPick from "../components/useAccountPick";
import { toWhatsAppNumber } from "../utils/receiptPdf";

interface FintechBankingProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

type Tab = "accounts" | "loans" | "paid";

const BANKS = [
  { name: "Ecobank Ghana Business Account", icon: Landmark },
  { name: "GCB Bank SME Account", icon: Landmark },
  { name: "MTN MoMo Enterprise Wallet", icon: Smartphone },
  { name: "Telecel Cash Merchant Wallet", icon: Smartphone },
];

const ACCOUNT_TYPES: { id: BankAccountApplication["accountType"]; en: string; bn: string }[] = [
  { id: "current", en: "Current", bn: "Current" },
  { id: "merchant_wallet", en: "Merchant wallet", bn: "MoMo wallet" },
  { id: "islamic_business", en: "Business", bn: "Adwuma" },
];

const shortBank = (name: string) =>
  name
    .replace(/ (Merchant|Business|SME|Enterprise) .*$/, "")
    .replace(/ (Account|Wallet|Commercial)$/, "")
    .trim();

export default function FintechBanking({ lang }: FintechBankingProps) {
  const {
    bankApplications,
    smeLoanOffers,
    digitalPayments,
    paymentLinks,
    customers,
    sales,
    settings,
    applySMELoan,
    accounts,
    ledger,
    repayLoan,
    markLinkPaid,
    askIfShort,
    tNum,
    formatTaka,
  } = useApp();
  const isBn = lang === "bn";
  const when = useWhen(isBn);
  const [tab, setTab] = useKept<Tab>("banking.tab", "accounts");

  // Sheets
  const [openAccount, setOpenAccount] = useState<BankAccountApplication | null>(null);
  const [openLoan, setOpenLoan] = useState<SMELoanOffer | null>(null);
  // Account an instalment is paid from
  const from = useAccountPick(isBn ? "Tua fi" : "Pay from", accounts.find(a => a.id === "bank")?.id);
  /** One instalment of an active loan: the part that pays the loan down, and the interest on top. */
  const instalmentOf = (l: SMELoanOffer) => {
    const booked = loanBalances(ledger).find(x => x.ref === l.id);
    if (!booked || booked.outstanding <= 0) return null;
    const total = l.totalInstallments || l.tenureMonths;
    const loanPart = Math.min(booked.outstanding, Math.round((booked.received / total) * 100) / 100);
    const whole = l.eligibleAmount > 0 ? l.monthlyEMI * (booked.received / l.eligibleAmount) : loanPart;
    return { loanPart, interest: Math.max(0, Math.round((whole - loanPart) * 100) / 100) };
  };
  const [openLink, setOpenLink] = useState<PaymentLinkItem | null>(null);
  const [showKyc, setShowKyc] = useState(false);
  const [showNewLink, setShowNewLink] = useState(false);

  // Real numbers
  // What is still owed on every loan in the books: the same figure as "Loans" on the balance sheet
  const loanOwed = loanBalances(ledger).reduce((s, l) => s + l.outstanding, 0);
  const pendingLinks = paymentLinks.filter(l => l.status === "pending");
  const waiting = pendingLinks.reduce((s, l) => s + l.amount, 0);

  const monthlySales = useMemo(() => {
    const since = Date.now() - 30 * 86400000;
    return sales.filter(s => new Date(s.date).getTime() >= since).reduce((sum, s) => sum + s.grandTotal, 0);
  }, [sales]);

  const copy = (text: string, what: string) => {
    navigator.clipboard?.writeText(text);
    toast({ type: "success", title: isBn ? "Wɔakɔpi" : "Copied" });
  };

  const payDetailsText = () =>
    `${settings.shopName}\n` +
    `MTN MoMo: ${digitalPayments.bkashMerchantNumber}\n` +
    `Telecel Cash: ${digitalPayments.nagadMerchantNumber}\n` +
    (isBn ? "Medaase!" : "Thank you!");

  const sharePayDetails = async () => {
    const text = payDetailsText();
    try {
      if (navigator.share) {
        await navigator.share({ title: settings.shopName, text });
        return;
      }
    } catch {
      return; // user closed the share sheet
    }
    copy(text, isBn ? "Akatua nsɛm" : "Payment details");
  };

  const accountTypeText = (t: BankAccountApplication["accountType"]) => {
    const found = ACCOUNT_TYPES.find(a => a.id === t);
    return found ? (isBn ? found.bn : found.en) : t;
  };

  const tabs: { id: Tab; en: string; bn: string }[] = [
    { id: "accounts", en: "Accounts", bn: "Akawnt" },
    { id: "loans", en: "Loans", bn: "Bosea" },
    { id: "paid", en: "Get paid", bn: "Gye akatua" },
  ];

  /** "•••8201": enough to tell accounts apart; the full number is on the account's own sheet. */
  const masked = (n?: string) => {
    const digits = (n || "").replace(/\D/g, "");
    return digits ? `•••${digits.slice(-4)}` : "—";
  };
  const linkStatus = (s: PaymentLinkItem["status"]) =>
    s === "paid" ? (isBn ? "Wɔatua" : "Paid") : s === "expired" ? (isBn ? "Atwam" : "Expired") : isBn ? "Ɛretwɛn" : "Waiting";
  const statusText = (s: BankAccountApplication["status"]) =>
    s === "active" ? (isBn ? "Ɛreyɛ adwuma" : "Active") : s === "approved" ? (isBn ? "Wɔapene so" : "Approved") : isBn ? "Ɛretwɛn" : "Pending";

  const loanSheet = (loan: SMELoanOffer) => {
    const total = loan.monthlyEMI * loan.tenureMonths;
    const interest = Math.max(0, total - loan.eligibleAmount);
    const share = monthlySales > 0 ? Math.round((loan.monthlyEMI / monthlySales) * 100) : null;
    const taken = loan.status === "disbursed";
    const left = Math.max(0, (loan.totalInstallments || loan.tenureMonths) - (loan.paidInstallments || 0));
    const part = taken ? instalmentOf(loan) : null;
    const close = () => setOpenLoan(null);
    return (
      <PlainSheet
        isBn={isBn}
        onClose={close}
        title={loan.bankPartner}
        list={from.list}
        onPickClose={from.close}
        footer={
          part ? (
            <button
              onClick={() =>
                askIfShort(from.accountId, part.loanPart + part.interest, () => {
                  repayLoan(loan.id, part.loanPart, part.interest, from.accountId);
                  close();
                })
              }
              className={mainButton}
            >
              {isBn ? "Tua" : "Pay"} · {formatTaka(part.loanPart + part.interest)}
            </button>
          ) : taken ? undefined : (
            <button
              onClick={() => {
                applySMELoan(loan.id, loan.eligibleAmount);
                close();
              }}
              className={mainButton}
            >
              {isBn ? "Gye" : "Take"} · {formatTaka(loan.eligibleAmount)}
            </button>
          )
        }
      >
        <Hero label={isBn ? "Sika a wobɛnya" : "You get"}>{formatTaka(loan.eligibleAmount)}</Hero>
        <Row label={isBn ? "Bosome biara" : "Every month"}>{formatTaka(loan.monthlyEMI)}</Row>
        <Row label={isBn ? "Bere" : "For"}>
          {tNum(loan.tenureMonths)} {isBn ? "bosome" : "months"}
        </Row>
        <Row label={isBn ? "Mfɛntom" : "Interest rate"}>{loan.interestRate}%</Row>
        <Row label={isBn ? "Mfɛntom sika" : "Interest you pay"}>{formatTaka(interest)}</Row>
        <Row label={isBn ? "Nyinaa a wobɛtua" : "Total you repay"} end={!taken}>
          <span className="font-medium">{formatTaka(total)}</span>
        </Row>
        {taken ? (
          <Row label={isBn ? "Ka a aka" : "Payments left"} end={!part}>
            <span className="font-medium">
              {tNum(left)} × {formatTaka(loan.monthlyEMI)}
            </span>
          </Row>
        ) : null}
        {part ? from.accountLine(true) : null}
        {share !== null && !taken ? (
          <Ends
            left={
              isBn
                ? `Ka a wobɛtua bosome biara yɛ wo tɔn ${share}%.${share > 30 ? " Ɛyɛ pii." : ""}`
                : `The monthly payment is ${share}% of your last 30 days of sales.${share > 30 ? " That is a lot." : ""}`
            }
          />
        ) : null}
      </PlainSheet>
    );
  };

  const linkSheet = (link: PaymentLinkItem) => {
    const phone = customers.find(c => c.name === link.customerName)?.phone;
    const msg = isBn
      ? `Akwaaba ${link.customerName}, tua ${formatTaka(link.amount)} wɔ ha: ${link.linkUrl} — ${settings.shopName}`
      : `Hello ${link.customerName}, please pay ${formatTaka(link.amount)} here: ${link.linkUrl} — ${settings.shopName}`;
    const wa = phone ? `https://wa.me/${toWhatsAppNumber(phone)}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    const pending = link.status === "pending";
    return (
      <PlainSheet
        isBn={isBn}
        onClose={() => setOpenLink(null)}
        title={link.customerName}
        footer={
          pending ? (
            <button
              onClick={() => {
                markLinkPaid(link.id);
                setOpenLink(null);
              }}
              className={mainButton}
            >
              {isBn ? "Wɔatua" : "Mark as paid"} · {formatTaka(link.amount)}
            </button>
          ) : undefined
        }
      >
        <Hero label={isBn ? "Sika" : "Amount"} right={<span className={link.status === "paid" ? "font-medium text-em-700" : ""}>{linkStatus(link.status)}</span>}>
          {formatTaka(link.amount)}
        </Hero>
        <div className="flex items-center justify-between gap-4 min-h-[47px] border-y border-nv-100 text-[15px]">
          <span className="min-w-0 truncate text-ink/55">{link.linkUrl.replace(/^https?:\/\//, "")}</span>
          <button onClick={() => copy(link.linkUrl, "Link")} className={`${plain.link} h-11 flex items-center gap-1 flex-shrink-0`}>
            <Copy size={14} /> {isBn ? "Kɔpi" : "Copy"}
          </button>
        </div>
        {pending ? (
          <a href={wa} target="_blank" rel="noreferrer" className="h-12 flex items-center justify-center gap-2 text-sm font-medium text-em-700 hover:text-em-800">
            <MessageCircle size={17} strokeWidth={1.8} aria-hidden /> {isBn ? "Fa WhatsApp mane" : "Send on WhatsApp"}
          </a>
        ) : null}
      </PlainSheet>
    );
  };

  return (
    <PlainPage
      footer={
        tab === "accounts" ? (
          <button onClick={() => setShowKyc(true)} className={plain.btn}>
            {isBn ? "Bue akawnt foforɔ" : "Open a bank account"}
          </button>
        ) : tab === "paid" ? (
          <button onClick={() => setShowNewLink(true)} className={plain.btn}>
            {isBn ? "Yɛ payment link" : "Create a payment link"}
          </button>
        ) : undefined
      }
    >
      <Split
        side={
          <>
            <div>
              <div className={plain.label}>{isBn ? "Sika a ɛbɛba" : "To receive"}</div>
              <div className={plain.big}>{formatTaka(waiting)}</div>
            </div>
            <div className={plain.list}>
              <div className={plain.row}>
                <span className="text-ink/55">{isBn ? "Bosea a aka" : "Loan left"}</span>
                <span className="num font-medium">{formatTaka(Math.round(loanOwed))}</span>
              </div>
              <button onClick={() => setTab("paid")} className={`${plain.row} cursor-pointer`}>
                <span className="text-ink/55">{isBn ? "Link a wɔntuaeɛ" : "Unpaid links"}</span>
                <span className="flex items-center gap-1 flex-shrink-0">
                  <span className="num font-medium">{tNum(pendingLinks.length)}</span>
                  <ChevronRight size={15} className="text-ink/30" />
                </span>
              </button>
            </div>
          </>
        }
      >
        <UTabs
          fit
          items={tabs.map(t => ({
            id: t.id,
            label:
              t.id === "accounts" ? (
                <>
                  {isBn ? t.bn : t.en} <span className="num">{tNum(bankApplications.length)}</span>
                </>
              ) : isBn ? t.bn : t.en,
          }))}
          value={tab}
          onChange={setTab}
        />

        {/* ACCOUNTS */}
        {tab === "accounts" &&
          (bankApplications.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink/55">{isBn ? "Akawnt biara nni hɔ" : "No accounts yet"}</p>
          ) : (
            <div className={plain.list}>
              {bankApplications.map(a => (
                <button key={a.id} onClick={() => setOpenAccount(a)} className={`${plain.row} cursor-pointer`}>
                  <span className="min-w-0">
                    <span className="block truncate">{shortBank(a.bankName)}</span>
                    <span className={`block truncate ${plain.sub}`}>
                      {accountTypeText(a.accountType)} · <span className="num">{masked(a.accountNumber)}</span>
                    </span>
                  </span>
                  <span className={`flex items-center gap-1 flex-shrink-0 text-[13px] ${a.status === "active" ? "text-ink" : "text-ink/55"}`}>
                    {statusText(a.status)}
                    <ChevronRight size={15} className="text-ink/30" />
                  </span>
                </button>
              ))}
            </div>
          ))}

        {/* LOANS */}
        {tab === "loans" && (
          <>
            <div className={plain.section}>
              <span>{isBn ? "Wo tɔn nna 30" : "Sales, last 30 days"}</span>
              <span className="num">{formatTaka(Math.round(monthlySales))}</span>
            </div>
            <div className={plain.list}>
              {smeLoanOffers.map(l => {
                const active = l.status === "disbursed";
                return (
                  <button key={l.id} onClick={() => setOpenLoan(l)} className={`${plain.row} cursor-pointer`}>
                    <span className="min-w-0">
                      <span className="block truncate">{l.bankPartner}</span>
                      <span className={`block truncate num ${plain.sub}`}>
                        {l.interestRate}% · {tNum(l.tenureMonths)} {isBn ? "bosome" : "months"} · {formatTaka(l.monthlyEMI)}/{isBn ? "bosome" : "mo"}
                      </span>
                    </span>
                    <span className="flex items-center gap-1 flex-shrink-0">
                      <span className="text-right">
                        <span className="block num font-medium">{formatTaka(l.eligibleAmount)}</span>
                        <span className={`block text-[13px] ${active ? "text-em-700 font-medium" : "text-ink/55"}`}>
                          {active ? (isBn ? "Wɔagye" : "Active") : isBn ? "Wɔapene so" : "Pre-approved"}
                        </span>
                      </span>
                      <ChevronRight size={15} className="text-ink/30" />
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* GET PAID */}
        {tab === "paid" && (
          <>
            <div className={plain.section}>
              <span>{isBn ? "Sɛ wobɛtua me a" : "How customers pay you"}</span>
              <button onClick={sharePayDetails} className={`${plain.link} flex items-center gap-1`}>
                <Share2 size={14} /> {isBn ? "Kyɛ" : "Share"}
              </button>
            </div>
            <div className={plain.list}>
              {[
                { k: "MTN MoMo", v: digitalPayments.bkashMerchantNumber },
                { k: "Telecel Cash", v: digitalPayments.nagadMerchantNumber },
              ].map(r => (
                <div key={r.k} className={plain.row}>
                  <span className="min-w-0">
                    <span className="block truncate">{r.k}</span>
                    <span className={`block num ${plain.sub}`}>{r.v}</span>
                  </span>
                  <button onClick={() => copy(r.v, r.k)} className={`${plain.link} flex items-center gap-1 flex-shrink-0`}>
                    <Copy size={14} /> {isBn ? "Kɔpi" : "Copy"}
                  </button>
                </div>
              ))}
            </div>

            <div className={plain.section}>
              <span>Payment links</span>
              <span className="num">{tNum(paymentLinks.length)}</span>
            </div>
            {paymentLinks.length === 0 ? (
              <p className="py-6 text-center text-sm text-ink/55">{isBn ? "Link biara nni hɔ" : "No links yet"}</p>
            ) : (
              <div className={plain.list}>
                {paymentLinks.map(l => (
                  <button key={l.id} onClick={() => setOpenLink(l)} className={`${plain.row} cursor-pointer`}>
                    <span className="min-w-0">
                      <span className="block truncate">{l.customerName}</span>
                      <span className={`block truncate ${plain.sub}`}>
                        {l.purpose} · {when.words(l.createdDate, l.id)}
                      </span>
                    </span>
                    <span className="text-right flex-shrink-0">
                      <span className="block num font-medium">{formatTaka(l.amount)}</span>
                      <span className={`block text-[13px] ${l.status === "paid" ? "text-em-700 font-medium" : "text-ink/55"}`}>
                        {linkStatus(l.status)}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </Split>

      {/* SHEET: account details */}
      {openAccount ? (
        <PlainSheet isBn={isBn} onClose={() => setOpenAccount(null)} title={shortBank(openAccount.bankName)}>
          <Hero
            label={isBn ? "Akawnt nɔma" : "Account number"}
            right={
              openAccount.accountNumber ? (
                <button onClick={() => copy(openAccount.accountNumber!, isBn ? "Akawnt nɔma" : "Account number")} className={`${plain.link} -my-2 py-2 flex items-center gap-1`}>
                  <Copy size={14} /> {isBn ? "Kɔpi" : "Copy"}
                </button>
              ) : null
            }
          >
            <span className="text-2xl tracking-normal">{openAccount.accountNumber || "—"}</span>
          </Hero>
          <Row label="Bank">{openAccount.bankName}</Row>
          <Row label={isBn ? "Tebea" : "Status"}>{statusText(openAccount.status)}</Row>
          <Row label="Ghana Card">{openAccount.nidNumber}</Row>
          <Row label={isBn ? "RGD nɔma" : "RGD number"} end>
            {openAccount.tradeLicense}
          </Row>
        </PlainSheet>
      ) : null}

      {/* SHEET: loan */}
      {openLoan ? loanSheet(openLoan) : null}

      {/* SHEET: payment link */}
      {openLink ? linkSheet(openLink) : null}

      {showNewLink && <NewLinkSheet isBn={isBn} onClose={() => setShowNewLink(false)} />}
      {showKyc && <NewBankSheet isBn={isBn} onClose={() => setShowKyc(false)} />}
    </PlainPage>
  );
}

/** How many of the largest debts are drawn. */
const TOP_DEBTORS = 4;

/** A link that asks one customer for money: tap who owes, or find someone else. */
function NewLinkSheet({ isBn, onClose }: { isBn: boolean; onClose: () => void }) {
  const { customers, createPaymentLink, formatTaka } = useApp();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [purpose, setPurpose] = useState("");
  const [picking, setPicking] = useState(false);

  const debtors = useMemo(() => customers.filter(c => c.due > 0).sort((a, b) => b.due - a.due).slice(0, TOP_DEBTORS), [customers]);
  const asked = Number(amount) || 0;
  const someone = debtors.length ? (isBn ? "Obi foforɔ" : "Someone else") : isBn ? "Otɔfoɔ" : "Customer";
  const need: Need = !name ? { say: isBn ? "Paw otɔfoɔ" : "Choose customer", at: someone } : asked <= 0 && (isBn ? "Sika dodoɔ" : "Amount");
  const forDebt = isBn ? "Ka a wobɛtua" : "Pay what you owe";

  const owedBy = (who: string) => customers.find(c => c.name === who)?.due || 0;
  const pick = (who: string) => {
    const due = owedBy(who);
    // What the last person owes does not carry over to the next one
    if (due > 0 || amount === rawAmount(owedBy(name))) setAmount(rawAmount(due));
    setName(who);
    setPicking(false);
    // The reason fills itself in for a debt, and leaves one that was typed alone
    if (!purpose || purpose === forDebt) setPurpose(due > 0 ? forDebt : "");
  };

  const create = () => {
    if (need) return;
    createPaymentLink(name, asked, purpose.trim() || (isBn ? "Adetɔ" : "Shop order"));
    onClose();
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Payment link foforɔ" : "Payment link"}
      footer={
        <MainButton isBn={isBn} onClick={create} need={need}>
          {isBn ? "Yɛ link" : "Create link"}
          {asked > 0 ? ` · ${formatTaka(asked)}` : ""}
        </MainButton>
      }
      list={
        picking
          ? {
              title: isBn ? "Otɔfoɔ" : "Customer",
              value: name,
              items: customers.map(c => ({ id: c.name, label: c.name, value: c.due > 0 ? formatTaka(c.due) : "" })),
              onPick: pick,
              onNew: pick,
            }
          : null
      }
      onPickClose={() => setPicking(false)}
    >
      <HeroField label={isBn ? "Sika dodoɔ" : "Amount"} value={amount} onChange={setAmount} autoFocus={canType()} />
      <Bars format={formatTaka} onPick={pick} rows={debtors.map(c => ({ id: c.name, label: c.name, value: c.due, on: c.name === name }))} />
      <div className="h-1.5" />
      <Row label={someone} item onClick={() => setPicking(true)}>
        {debtors.some(c => c.name === name) ? null : name}
      </Row>
      <Field label={isBn ? "Deɛ nti" : "For"} value={purpose} onChange={setPurpose} placeholder={isBn ? "Adetɔ" : "Shop order"} end />
    </PlainSheet>
  );
}

const isWallet = (bank: string) => bank.includes("Wallet");

/** A new account, one question at a time: which bank, which kind, and the two numbers they ask for. */
function NewBankSheet({ isBn, onClose }: { isBn: boolean; onClose: () => void }) {
  const { applyBankKYC } = useApp();
  const [step, setStep] = useState(1);
  const [bank, setBank] = useState(BANKS[0].name);
  const [type, setType] = useState<BankAccountApplication["accountType"]>("current");
  const [ghanaCard, setGhanaCard] = useState("");
  const [rgdNo, setRgdNo] = useState("");

  const need = step === 3 && (!ghanaCard.trim() ? "Ghana Card" : !rgdNo.trim() && (isBn ? "RGD nɔma" : "RGD number"));
  const next = () => {
    if (need) return;
    if (step < 3) return setStep(step + 1);
    applyBankKYC(bank, type, ghanaCard.trim(), rgdNo.trim());
    onClose();
  };
  // A mobile money wallet is always a merchant wallet to begin with
  const pickBank = (name: string) => {
    setBank(name);
    if (isWallet(name)) setType("merchant_wallet");
    else if (type === "merchant_wallet") setType("current");
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      onBack={step > 1 ? () => setStep(step - 1) : undefined}
      depth={step}
      title={step > 1 ? shortBank(bank) : isBn ? "Bue akawnt foforɔ" : "New bank account"}
      footer={
        <MainButton isBn={isBn} onClick={next} need={need}>
          {step < 3 ? (isBn ? "Toa so" : "Next") : isBn ? "Mane kɔ" : "Submit"}
        </MainButton>
      }
    >
      <Steps at={step} of={3} />
      {step === 1 ? (
        <>
          <Question>{isBn ? "Paw bank" : "Which bank?"}</Question>
          {BANKS.map((b, i) => (
            <Tap key={b.name} label={shortBank(b.name)} icon={b.icon} on={b.name === bank} end={i === BANKS.length - 1} onClick={() => pickBank(b.name)} />
          ))}
        </>
      ) : step === 2 ? (
        <>
          <Question>{isBn ? "Akawnt su" : "Which type?"}</Question>
          {ACCOUNT_TYPES.map((t, i) => (
            <Tap key={t.id} label={isBn ? t.bn : t.en} on={t.id === type} end={i === ACCOUNT_TYPES.length - 1} onClick={() => setType(t.id)} />
          ))}
        </>
      ) : (
        <>
          <Question>{isBn ? "Wo nsɛm" : "Your details"}</Question>
          <Field label="Ghana Card" value={ghanaCard} onChange={v => setGhanaCard(v.toUpperCase())} placeholder="GHA-000000000-0" autoFocus={canType()} />
          <Field label={isBn ? "RGD nɔma" : "RGD number"} value={rgdNo} onChange={v => setRgdNo(v.toUpperCase())} placeholder="BN000000000" end />
        </>
      )}
    </PlainSheet>
  );
}
