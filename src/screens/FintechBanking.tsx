import { useMemo, useState } from "react";
import { ChevronRight, Copy, Plus, Share2 } from "lucide-react";
import { useApp, BankAccountApplication, SMELoanOffer, PaymentLinkItem } from "../context/AppContext";
import { toast } from "../components/Toast";
import BottomSheet from "../components/BottomSheet";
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
    tNum,
    formatTaka,
  } = useApp();
  const isBn = lang === "bn";
  const [tab, setTab] = useState<Tab>("accounts");

  // Sheets
  const [openAccount, setOpenAccount] = useState<BankAccountApplication | null>(null);
  const [openLoan, setOpenLoan] = useState<SMELoanOffer | null>(null);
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
  const activeLoans = smeLoanOffers.filter(l => l.status === "disbursed");
  const loanOwed = activeLoans.reduce(
    (s, l) => s + Math.max(0, (l.totalInstallments || l.tenureMonths) - (l.paidInstallments || 0)) * l.monthlyEMI,
    0
  );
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

  return (
    <div className="max-w-3xl mx-auto p-3 sm:p-5 space-y-4 pb-6 lg:pb-8">
      {/* Summary */}
      <div className="bg-white rounded-2xl border border-nv-200">
        <div className="grid grid-cols-2 divide-x divide-nv-100">
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Bosea a aka" : "Loan left"}</div>
            <div className={`num text-lg sm:text-xl font-medium tracking-tight mt-1 truncate ${loanOwed > 0 ? "text-ink" : "text-ink"}`}>
              {formatTaka(Math.round(loanOwed))}
            </div>
          </div>
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Sika a ɛbɛba" : "To receive"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(waiting)}</div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-2.5 border-t border-nv-100 text-xs text-ink/55">
          <span>
            {isBn ? "Akawnt" : "Accounts"} <span className="num font-semibold text-ink">{tNum(bankApplications.length)}</span>
          </span>
          <span>
            {isBn ? "Link a wɔntuaeɛ" : "Unpaid links"} <span className="num font-semibold text-ink">{tNum(pendingLinks.length)}</span>
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex p-0.5 bg-nv-100 border border-nv-200 rounded-lg">
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 h-9 rounded-md text-sm whitespace-nowrap cursor-pointer ${
              tab === t.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink/70 font-medium"
            }`}
          >
            {isBn ? t.bn : t.en}
          </button>
        ))}
      </div>

      {/* ACCOUNTS */}
      {tab === "accounts" && (
        <>
          <button
            onClick={() => setShowKyc(true)}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus size={17} /> {isBn ? "Bue akawnt foforɔ" : "Open a bank account"}
          </button>

          <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-nv-100 flex items-center justify-between">
              <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Wo akawnt" : "Your accounts"}</h3>
              <span className="text-xs text-ink/45 num">{tNum(bankApplications.length)}</span>
            </div>
            {bankApplications.length === 0 ? (
              <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Akawnt biara nni hɔ." : "No accounts yet."}</div>
            ) : (
              <div className="divide-y divide-nv-100">
                {bankApplications.map(a => (
                  <button
                    key={a.id}
                    onClick={() => setOpenAccount(a)}
                    className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{shortBank(a.bankName)}</div>
                      <div className="text-xs text-ink/50 truncate mt-0.5">
                        {accountTypeText(a.accountType)} · <span className="num">{a.accountNumber || "—"}</span>
                      </div>
                    </div>
                    <span className={`text-xs font-semibold flex-shrink-0 ${a.status === "active" ? "text-em-700" : "text-ink/50"}`}>
                      {a.status === "active" ? (isBn ? "Ɛreyɛ adwuma" : "Active") : a.status === "approved" ? (isBn ? "Wɔapene so" : "Approved") : (isBn ? "Ɛretwɛn" : "Pending")}
                    </span>
                    <ChevronRight size={16} className="text-ink/25 flex-shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* LOANS */}
      {tab === "loans" && (
        <>
          <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-nv-100">
              <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Bosea a wobɛtumi anya" : "Loans you can get"}</h3>
              <p className="text-xs text-ink/50 mt-0.5">
                {isBn ? "Wo tɔn nna 30:" : "Your sales, last 30 days:"} <span className="num font-semibold text-ink/70">{formatTaka(Math.round(monthlySales))}</span>
              </p>
            </div>
            <div className="divide-y divide-nv-100">
              {smeLoanOffers.map(l => {
                const active = l.status === "disbursed";
                return (
                  <button
                    key={l.id}
                    onClick={() => setOpenLoan(l)}
                    className="w-full px-4 py-3.5 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{l.bankPartner}</div>
                      <div className="text-xs text-ink/50 truncate mt-0.5 num">
                        {l.interestRate}% · {tNum(l.tenureMonths)} {isBn ? "bosome" : "months"} · {formatTaka(l.monthlyEMI)}/{isBn ? "bosome" : "mo"}
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <div className="num text-sm font-bold text-ink">{formatTaka(l.eligibleAmount)}</div>
                      <div className={`text-xs ${active ? "text-em-700 font-semibold" : "text-ink/45"}`}>
                        {active ? (isBn ? "Wɔagye" : "Active") : isBn ? "Wɔapene so" : "Pre-approved"}
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-ink/25 flex-shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* GET PAID */}
      {tab === "paid" && (
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          {/* Pay me card */}
          <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-nv-100">
              <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Sɛ wobɛtua me a" : "How customers pay you"}</h3>
              <p className="text-xs text-ink/50 mt-0.5 truncate">{settings.shopName}</p>
            </div>
            <div className="divide-y divide-nv-100">
              {[
                { k: "MTN MoMo", v: digitalPayments.bkashMerchantNumber },
                { k: "Telecel Cash", v: digitalPayments.nagadMerchantNumber },
              ].map(r => (
                <div key={r.k} className="px-4 py-3 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="text-xs text-ink/50">{r.k}</div>
                    <div className="num text-sm font-semibold text-ink">{r.v}</div>
                  </div>
                  <button
                    onClick={() => copy(r.v, r.k)}
                    className="h-8 px-3 rounded-lg border border-nv-200 text-xs font-semibold text-ink hover:bg-nv-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy size={13} /> {isBn ? "Kɔpi" : "Copy"}
                  </button>
                </div>
              ))}
            </div>
            <div className="p-3 border-t border-nv-100">
              <button
                onClick={sharePayDetails}
                className="w-full h-11 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Share2 size={15} /> {isBn ? "Kyɛ akatua nsɛm" : "Share payment details"}
              </button>
            </div>
          </div>

          {/* Payment links */}
          <div className="space-y-3">
            <button
              onClick={() => setShowNewLink(true)}
              className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus size={17} /> {isBn ? "Yɛ payment link" : "Create a payment link"}
            </button>
            <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-nv-100 flex items-center justify-between">
                <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Payment links" : "Payment links"}</h3>
                <span className="text-xs text-ink/45 num">{tNum(paymentLinks.length)}</span>
              </div>
              {paymentLinks.length === 0 ? (
                <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Link biara nni hɔ." : "No links yet."}</div>
              ) : (
                <div className="divide-y divide-nv-100">
                  {paymentLinks.map(l => (
                    <button
                      key={l.id}
                      onClick={() => setOpenLink(l)}
                      className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-ink truncate">{l.customerName}</div>
                        <div className="text-xs text-ink/50 truncate mt-0.5">
                          {l.purpose} · {l.createdDate}
                        </div>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <div className="num text-sm font-bold text-ink">{formatTaka(l.amount)}</div>
                        <div className={`text-xs ${l.status === "paid" ? "text-em-700 font-semibold" : "text-ink/45"}`}>
                          {l.status === "paid" ? (isBn ? "Wɔatua" : "Paid") : l.status === "expired" ? (isBn ? "Atwam" : "Expired") : isBn ? "Ɛretwɛn" : "Waiting"}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SHEET: account details */}
      <BottomSheet
        open={!!openAccount}
        onClose={() => setOpenAccount(null)}
        title={openAccount ? shortBank(openAccount.bankName) : ""}
        subtitle={openAccount ? accountTypeText(openAccount.accountType) : undefined}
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
        subtitle={openLoan?.status === "disbursed" ? (isBn ? "Bosea a wɔagye" : "Active loan") : isBn ? "Wɔapene so dedaw" : "Pre-approved offer"}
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
        subtitle={openLink ? `${openLink.purpose} · ${openLink.createdDate}` : undefined}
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
        subtitle={isBn ? "Otɔfoɔ betumi atua wɔ MoMo anaa kaad so" : "Your customer pays by MoMo or card"}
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
        subtitle={isBn ? "Ghana Card ne RGD nɔma" : "Ghana Card and RGD number needed"}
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
            <div className="flex p-0.5 bg-nv-100 border border-nv-200 rounded-lg">
              {ACCOUNT_TYPES.map(t => (
                <button
                  key={t.id}
                  onClick={() => setAccountType(t.id)}
                  className={`flex-1 h-9 rounded-md text-xs whitespace-nowrap cursor-pointer ${
                    accountType === t.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink/70 font-medium"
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
    </div>
  );
}
