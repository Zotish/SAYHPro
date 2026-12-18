import { useMemo, useState } from "react";
import { ChevronRight, Copy, Share2 } from "lucide-react";
import { useApp, BankAccountApplication, SMELoanOffer, PaymentLinkItem } from "../context/AppContext";
import { loanBalances } from "../utils/financialStatements";
import { toast } from "../components/Toast";
import BottomSheet from "../components/BottomSheet";
import PlainPage, { UTabs, plain } from "../components/PlainPage";
import { toWhatsAppNumber } from "../utils/receiptPdf";

interface FintechBankingProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

type Tab = "accounts" | "loans" | "paid";

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";

const BANKS = [
  { name: "Ecobank Ghana Business Account", hint: "Current account · branches nationwide", hintBn: "Akawnt · wɔ baabiara" },
  { name: "GCB Bank SME Account", hint: "For small and growing shops", hintBn: "Ma nnwumakuo nketewa" },
  { name: "MTN MoMo Enterprise Wallet", hint: "Merchant wallet · instant MoMo", hintBn: "MoMo ntɛmntɛm" },
  { name: "Telecel Cash Merchant Wallet", hint: "Merchant wallet · Telecel Cash", hintBn: "Telecel Cash" },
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
    applyBankKYC,
    applySMELoan,
    createPaymentLink,
    accounts,
    ledger,
    repayLoan,
    tNum,
    formatTaka,
  } = useApp();
  const isBn = lang === "bn";
  const [tab, setTab] = useState<Tab>("accounts");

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

  // KYC form
  const [bankName, setBankName] = useState(BANKS[0].name);
  const [accountType, setAccountType] = useState<BankAccountApplication["accountType"]>("current");
  const [ghanaCard, setGhanaCard] = useState("");
  const [rgdNo, setRgdNo] = useState("");

  // Payment link form
  const [custName, setCustName] = useState("");
  const [linkAmount, setLinkAmount] = useState("");
  const [linkPurpose, setLinkPurpose] = useState("");

  // Real numbers
  // What is still owed on every loan in the books: the same figure as "Loans" on the balance sheet
  const loanOwed = loanBalances(ledger).reduce((s, l) => s + l.outstanding, 0);
  const pendingLinks = paymentLinks.filter(l => l.status === "pending");
  const waiting = pendingLinks.reduce((s, l) => s + l.amount, 0);

  const monthlySales = useMemo(() => {
    const since = Date.now() - 30 * 86400000;
    return sales.filter(s => new Date(s.date).getTime() >= since).reduce((sum, s) => sum + s.grandTotal, 0);
  }, [sales]);

  const debtors = useMemo(
    () => customers.filter(c => c.due > 0).sort((a, b) => b.due - a.due).slice(0, 4),
    [customers]
  );

  const copy = (text: string, what: string) => {
    navigator.clipboard?.writeText(text);
    toast({ type: "success", title: isBn ? "Wɔakɔpi" : "Copied", message: what });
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

  const submitKyc = () => {
    if (!ghanaCard.trim() || !rgdNo.trim()) return;
    applyBankKYC(bankName, accountType, ghanaCard.trim(), rgdNo.trim());
    setShowKyc(false);
    setGhanaCard("");
    setRgdNo("");
  };

  const submitLink = () => {
    const amt = Number(linkAmount);
    if (!custName.trim() || !(amt > 0)) return;
    createPaymentLink(custName.trim(), amt, linkPurpose.trim() || (isBn ? "Adetɔ" : "Shop order"));
    setShowNewLink(false);
    setCustName("");
    setLinkAmount("");
    setLinkPurpose("");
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
                  if (part) repayLoan(openLoan.id, part.loanPart, part.interest, payFrom);
                  setOpenLoan(null);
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

      {/* SHEET: new payment link */}
      <BottomSheet
        open={showNewLink}
        onClose={() => setShowNewLink(false)}
        title={isBn ? "Payment link foforɔ" : "New payment link"}
        footer={
          <button
            onClick={submitLink}
            disabled={!custName.trim() || !(Number(linkAmount) > 0)}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold cursor-pointer disabled:cursor-not-allowed"
          >
            {isBn ? "Yɛ link" : "Create link"}
            {Number(linkAmount) > 0 ? ` · ${formatTaka(Number(linkAmount))}` : ""}
          </button>
        }
      >
        <div className="space-y-4">
          {debtors.length > 0 && (
            <div>
              <div className={label}>{isBn ? "Wɔn a wɔde wo ka" : "Customers who owe you"}</div>
              <div className="flex flex-wrap gap-2">
                {debtors.map(c => (
                  <button
                    key={c.id}
                    onClick={() => {
                      setCustName(c.name);
                      setLinkAmount(String(c.due));
                      setLinkPurpose(isBn ? "Ka a wobɛtua" : "Pay what you owe");
                    }}
                    className={`h-8 px-3 rounded-full border text-xs font-medium cursor-pointer ${
                      custName === c.name ? "bg-em-50 border-em-600 text-ink" : "bg-white border-nv-200 text-ink/70 hover:bg-nv-50"
                    }`}
                  >
                    {c.name} · <span className="num">{formatTaka(c.due)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <label className={label}>{isBn ? "Otɔfoɔ din" : "Customer name"}</label>
            <input value={custName} onChange={e => setCustName(e.target.value)} placeholder="e.g. Kwame Mensah" className={field} />
          </div>
          <div>
            <label className={label}>{isBn ? "Sika (₵)" : "Amount (₵)"}</label>
            <input
              type="number"
              inputMode="decimal"
              value={linkAmount}
              onChange={e => setLinkAmount(e.target.value)}
              placeholder="0"
              className={`${field} h-14 font-bold num`}
              style={{ fontSize: 24 }}
            />
          </div>
          <div>
            <label className={label}>
              {isBn ? "Deɛ nti" : "What for"} <span className="font-normal text-ink/40">({isBn ? "ɛnhia" : "optional"})</span>
            </label>
            <input value={linkPurpose} onChange={e => setLinkPurpose(e.target.value)} placeholder="e.g. Provisions delivery" className={field} />
          </div>
        </div>
      </BottomSheet>

      {/* SHEET: open bank account (KYC) */}
      <BottomSheet
        open={showKyc}
        onClose={() => setShowKyc(false)}
        title={isBn ? "Bue akawnt foforɔ" : "Open a bank account"}
        footer={
          <button
            onClick={submitKyc}
            disabled={!ghanaCard.trim() || !rgdNo.trim()}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold cursor-pointer disabled:cursor-not-allowed"
          >
            {isBn ? "Mane kɔ" : "Submit application"}
          </button>
        }
      >
        <div className="space-y-4">
          <div>
            <div className={label}>{isBn ? "Paw bank" : "Choose a bank"}</div>
            <div className="rounded-xl border border-nv-200 divide-y divide-nv-100 overflow-hidden">
              {BANKS.map(b => {
                const on = bankName === b.name;
                return (
                  <button
                    key={b.name}
                    onClick={() => {
                      setBankName(b.name);
                      if (b.name.includes("Wallet")) setAccountType("merchant_wallet");
                      else if (accountType === "merchant_wallet") setAccountType("current");
                    }}
                    className={`w-full px-3.5 py-3 flex items-center gap-3 text-left cursor-pointer ${on ? "bg-em-50" : "hover:bg-nv-50"}`}
                  >
                    <span className={`w-4 h-4 rounded-full border-2 flex-shrink-0 ${on ? "border-em-700 bg-em-700 shadow-[inset_0_0_0_2px_white]" : "border-nv-300"}`} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-ink truncate">{shortBank(b.name)}</span>
                      <span className="block text-xs text-ink/50 truncate">{isBn ? b.hintBn : b.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div className={label}>{isBn ? "Akawnt su" : "Account type"}</div>
            <div className="flex gap-2">
              {ACCOUNT_TYPES.map(t => (
                <button
                  key={t.id}
                  onClick={() => setAccountType(t.id)}
                  className={`flex-1 h-9 rounded-xl border text-xs whitespace-nowrap cursor-pointer ${
                    accountType === t.id ? "border-em-600 bg-em-50 text-ink font-medium" : "border-nv-200 bg-white text-ink/70"
                  }`}
                >
                  {isBn ? t.bn : t.en}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={label}>Ghana Card PIN</label>
            <input value={ghanaCard} onChange={e => setGhanaCard(e.target.value.toUpperCase())} placeholder="GHA-000000000-0" className={`${field} font-mono`} />
          </div>
          <div>
            <label className={label}>{isBn ? "RGD adwuma krataa nɔma" : "RGD business registration no."}</label>
            <input value={rgdNo} onChange={e => setRgdNo(e.target.value.toUpperCase())} placeholder="BN000000000" className={`${field} font-mono`} />
          </div>
        </div>
      </BottomSheet>
    </PlainPage>
  );
}
