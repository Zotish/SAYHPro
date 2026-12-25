import { useMemo, useState } from "react";
import { ChevronRight, Copy, Landmark, Share2, Smartphone } from "lucide-react";
import { useApp, BankAccountApplication, SMELoanOffer, PaymentLinkItem } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { loanBalances } from "../utils/financialStatements";
import { toast } from "../components/Toast";
import BottomSheet from "../components/BottomSheet";
import PlainPage, { UTabs, plain } from "../components/PlainPage";
import PlainSheet, { Bars, Field, HeroField, Question, Row, Steps, Tap, canType, mainButton, rawAmount } from "../components/SheetKit";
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
    askIfShort,
    tNum,
    formatTaka,
  } = useApp();
  const isBn = lang === "bn";
  const [tab, setTab] = useKept<Tab>("banking.tab", "accounts");

  // Sheets
  const [openAccount, setOpenAccount] = useState<BankAccountApplication | null>(null);
  const [openLoan, setOpenLoan] = useState<SMELoanOffer | null>(null);
  // Account an instalment is paid from
  const [payFrom, setPayFrom] = useState(accounts.find(a => a.id === "bank")?.id || accounts[0]?.id || "cash");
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
  const statusText = (s: BankAccountApplication["status"]) =>
    s === "active" ? (isBn ? "Ɛreyɛ adwuma" : "Active") : s === "approved" ? (isBn ? "Wɔapene so" : "Approved") : isBn ? "Ɛretwɛn" : "Pending";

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
      {/* Summary */}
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

      <UTabs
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
                      {l.purpose} · {l.createdDate}
                    </span>
                  </span>
                  <span className="text-right flex-shrink-0">
                    <span className="block num font-medium">{formatTaka(l.amount)}</span>
                    <span className={`block text-[13px] ${l.status === "paid" ? "text-em-700 font-medium" : "text-ink/55"}`}>
                      {l.status === "paid" ? (isBn ? "Wɔatua" : "Paid") : l.status === "expired" ? (isBn ? "Atwam" : "Expired") : isBn ? "Ɛretwɛn" : "Waiting"}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {/* SHEET: account details */}
      <BottomSheet
        open={!!openAccount}
        onClose={() => setOpenAccount(null)}
        title={openAccount ? shortBank(openAccount.bankName) : ""}
      >
        {openAccount && (
          <div className="divide-y divide-nv-100 -my-1">
            <div className="py-3 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="text-xs text-ink/50">{isBn ? "Akawnt nɔma" : "Account number"}</div>
                <div className="num text-lg font-bold text-ink">{openAccount.accountNumber || "—"}</div>
              </div>
              {openAccount.accountNumber && (
                <button
                  onClick={() => copy(openAccount.accountNumber!, isBn ? "Akawnt nɔma" : "Account number")}
                  className="h-9 px-3 rounded-lg border border-nv-200 text-xs font-semibold text-ink hover:bg-nv-50 flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy size={13} /> {isBn ? "Kɔpi" : "Copy"}
                </button>
              )}
            </div>
            {[
              { k: isBn ? "Bank" : "Bank", v: openAccount.bankName },
              { k: isBn ? "Tebea" : "Status", v: openAccount.status === "active" ? (isBn ? "Ɛreyɛ adwuma" : "Active") : openAccount.status === "approved" ? (isBn ? "Wɔapene so" : "Approved") : isBn ? "Ɛretwɛn" : "Pending" },
              { k: "Ghana Card", v: openAccount.nidNumber },
              { k: isBn ? "RGD nɔma" : "RGD number", v: openAccount.tradeLicense },
            ].map(r => (
              <div key={r.k} className="py-3 flex items-center justify-between gap-3 text-sm">
                <span className="text-ink/60">{r.k}</span>
                <span className="text-ink font-medium text-right truncate">{r.v}</span>
              </div>
            ))}
          </div>
        )}
      </BottomSheet>

      {/* SHEET: loan */}
      <BottomSheet
        open={!!openLoan}
        onClose={() => setOpenLoan(null)}
        title={openLoan?.bankPartner || ""}
        footer={
          openLoan && openLoan.status !== "disbursed" ? (
            <div className="flex gap-2">
              <button
                onClick={() => setOpenLoan(null)}
                className="flex-1 h-12 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer"
              >
                {isBn ? "Gyae" : "Cancel"}
              </button>
              <button
                onClick={() => {
                  applySMELoan(openLoan.id, openLoan.eligibleAmount);
                  setOpenLoan(null);
                }}
                className="flex-[2] h-12 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer"
              >
                {isBn ? "Gye" : "Take"} {formatTaka(openLoan.eligibleAmount)}
              </button>
            </div>
          ) : openLoan && instalmentOf(openLoan) ? (
            <div className="grid grid-cols-2 gap-2">
              <select
                value={payFrom}
                onChange={e => setPayFrom(e.target.value)}
                aria-label={isBn ? "Tua fi" : "Pay from"}
                className="h-12 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink cursor-pointer min-w-0"
              >
                {accounts.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <button
                onClick={() => {
                  const part = instalmentOf(openLoan);
                  if (!part) return setOpenLoan(null);
                  askIfShort(payFrom, part.loanPart + part.interest, () => {
                    repayLoan(openLoan.id, part.loanPart, part.interest, payFrom);
                    setOpenLoan(null);
                  });
                }}
                className="h-12 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer"
              >
                {isBn ? "Tua" : "Pay"} {formatTaka((instalmentOf(openLoan)?.loanPart || 0) + (instalmentOf(openLoan)?.interest || 0))}
              </button>
            </div>
          ) : undefined
        }
      >
        {openLoan && (() => {
          const total = openLoan.monthlyEMI * openLoan.tenureMonths;
          const interest = Math.max(0, total - openLoan.eligibleAmount);
          const share = monthlySales > 0 ? Math.round((openLoan.monthlyEMI / monthlySales) * 100) : null;
          const left = Math.max(0, (openLoan.totalInstallments || openLoan.tenureMonths) - (openLoan.paidInstallments || 0));
          return (
            <div className="space-y-4">
              <div>
                <div className="text-xs text-ink/50">{isBn ? "Sika a wobɛnya" : "You get"}</div>
                <div className="num text-3xl font-bold text-ink">{formatTaka(openLoan.eligibleAmount)}</div>
              </div>
              <div className="rounded-xl border border-nv-200 divide-y divide-nv-100">
                {[
                  { k: isBn ? "Bosome biara" : "Every month", v: formatTaka(openLoan.monthlyEMI) },
                  { k: isBn ? "Bere" : "For", v: `${tNum(openLoan.tenureMonths)} ${isBn ? "bosome" : "months"}` },
                  { k: isBn ? "Mfɛntom" : "Interest rate", v: `${openLoan.interestRate}%` },
                  { k: isBn ? "Mfɛntom sika" : "Interest you pay", v: formatTaka(interest) },
                  { k: isBn ? "Nyinaa a wobɛtua" : "Total you repay", v: formatTaka(total), strong: true },
                  ...(openLoan.status === "disbursed"
                    ? [{ k: isBn ? "Ka a aka" : "Payments left", v: `${tNum(left)} × ${formatTaka(openLoan.monthlyEMI)}`, strong: true }]
                    : []),
                ].map(r => (
                  <div key={r.k} className="px-3.5 py-2.5 flex items-center justify-between text-sm">
                    <span className="text-ink/60">{r.k}</span>
                    <span className={`num text-ink ${"strong" in r && r.strong ? "font-bold" : "font-medium"}`}>{r.v}</span>
                  </div>
                ))}
              </div>
              {share !== null && openLoan.status !== "disbursed" && (
                <p className={`text-xs ${share > 30 ? "text-ink" : "text-ink/55"}`}>
                  {isBn
                    ? `Ka a wobɛtua bosome biara yɛ wo tɔn ${share}%.`
                    : `The monthly payment is ${share}% of your last 30 days of sales.`}
                  {share > 30 ? (isBn ? " Ɛyɛ pii." : " That is a lot.") : ""}
                </p>
              )}
            </div>
          );
        })()}
      </BottomSheet>

      {/* SHEET: payment link */}
      <BottomSheet
        open={!!openLink}
        onClose={() => setOpenLink(null)}
        title={openLink?.customerName || ""}
      >
        {openLink && (() => {
          const phone = customers.find(c => c.name === openLink.customerName)?.phone;
          const msg = isBn
            ? `Akwaaba ${openLink.customerName}, tua ${formatTaka(openLink.amount)} wɔ ha: ${openLink.linkUrl} — ${settings.shopName}`
            : `Hello ${openLink.customerName}, please pay ${formatTaka(openLink.amount)} here: ${openLink.linkUrl} — ${settings.shopName}`;
          const wa = phone ? `https://wa.me/${toWhatsAppNumber(phone)}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
          return (
            <div className="space-y-4">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <div className="text-xs text-ink/50">{isBn ? "Sika" : "Amount"}</div>
                  <div className="num text-3xl font-bold text-ink">{formatTaka(openLink.amount)}</div>
                </div>
                <span className={`text-sm font-semibold ${openLink.status === "paid" ? "text-em-700" : "text-ink/50"}`}>
                  {openLink.status === "paid" ? (isBn ? "Wɔatua" : "Paid") : openLink.status === "expired" ? (isBn ? "Atwam" : "Expired") : isBn ? "Ɛretwɛn" : "Waiting"}
                </span>
              </div>
              <div className="flex items-center gap-2 p-3 rounded-xl bg-nv-50 border border-nv-200">
                <span className="flex-1 min-w-0 truncate text-xs font-mono text-ink/70">{openLink.linkUrl}</span>
                <button
                  onClick={() => copy(openLink.linkUrl, isBn ? "Link" : "Link")}
                  className="h-8 px-3 rounded-lg bg-white border border-nv-200 text-xs font-semibold text-ink flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy size={13} /> {isBn ? "Kɔpi" : "Copy"}
                </button>
              </div>
              {openLink.status === "pending" && (
                <a
                  href={wa}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold flex items-center justify-center gap-2"
                >
                  {isBn ? "Fa WhatsApp mane" : "Send on WhatsApp"}
                </a>
              )}
            </div>
          );
        })()}
      </BottomSheet>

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
  const ready = !!name && asked > 0;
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
    if (!ready) return;
    createPaymentLink(name, asked, purpose.trim() || (isBn ? "Adetɔ" : "Shop order"));
    onClose();
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Payment link foforɔ" : "Payment link"}
      footer={
        <button onClick={create} disabled={!ready} className={mainButton}>
          {isBn ? "Yɛ link" : "Create link"}
          {asked > 0 ? ` · ${formatTaka(asked)}` : ""}
        </button>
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
      <Row label={debtors.length ? (isBn ? "Obi foforɔ" : "Someone else") : isBn ? "Otɔfoɔ" : "Customer"} item onClick={() => setPicking(true)}>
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

  const ready = step < 3 || (!!ghanaCard.trim() && !!rgdNo.trim());
  const next = () => {
    if (!ready) return;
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
        <button onClick={next} disabled={!ready} className={mainButton}>
          {step < 3 ? (isBn ? "Toa so" : "Next") : isBn ? "Mane kɔ" : "Submit"}
        </button>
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
