import { useMemo, useState } from "react";
import { Building2, CreditCard, Boxes, FileText, LockKeyhole, MessageSquare, Receipt, Scissors, ShoppingBag, ShoppingCart, Truck, Users, UtensilsCrossed, Wallet, Calculator, type LucideIcon } from "lucide-react";
import { businessKindOf, isReturn, useApp } from "../context/AppContext";
import DrawerSheet from "../components/DrawerSheet";
import { Split, plain } from "../components/PlainPage";
import { inRange, lastDaysRange, recordTime } from "../utils/erpCalculations";
import { initialsOf } from "../utils/avatar";
import { returnMarks, returnWord } from "../utils/returns";
import { mayOpen } from "../utils/rights";
import { atWork } from "../utils/timeClock";

interface StaffHomeProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
}

/** Home for someone who may not see the shop's sales, profit and money: their own sales today and the pages they may open. */
export default function StaffHome({ lang, setScreen }: StaffHomeProps) {
  const { user, can, lock, sales, employees, settings, timeEntries, clock, setCurrentInvoice, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  const [counting, setCounting] = useState(false);
  const marks = useMemo(() => returnMarks(sales), [sales]);
  const person = employees.find(e => e.id === user?.id);
  const shift = person && atWork(timeEntries, person.id);

  const today = lastDaysRange(1);
  const mine = sales.filter(s => s.byId === user?.id && inRange(recordTime(s), today));
  const sold = mine.reduce((sum, s) => sum + s.grandTotal, 0);
  const count = mine.filter(s => !isReturn(s)).length;

  // Like in More: jobs for an artisan, the restaurant for a shop
  const kind = businessKindOf(settings.businessType);
  const pages: Array<{ id: string; icon: LucideIcon; label: string; labelBn: string }> = [
    ...(kind === "artisan"
      ? [{ id: "jobs", icon: Scissors, label: "Job Orders", labelBn: "Adwuma" }]
      : kind === "farm"
        ? []
        : [{ id: "restaurant", icon: UtensilsCrossed, label: "Restaurant", labelBn: "Adidibea" }]),
    { id: "delivery", icon: Truck, label: "Delivery Hub", labelBn: "Kɔmafoɔ Hub" },
    { id: "marketing", icon: MessageSquare, label: "Marketing", labelBn: "Dawubɔ" },
    { id: "inventory", icon: Boxes, label: "Stock", labelBn: "Akorae" },
    { id: "dues", icon: CreditCard, label: "Dues", labelBn: "Aka" },
    { id: "customers", icon: Users, label: "Customers", labelBn: "Atɔfoɔ" },
    { id: "purchases", icon: ShoppingBag, label: "Purchases", labelBn: "Nnoɔma a Wɔatɔ" },
    { id: "suppliers", icon: Building2, label: "Suppliers", labelBn: "Agorɔfoɔ" },
    { id: "cash", icon: Wallet, label: "Money", labelBn: "Sika" },
    { id: "expenses", icon: Receipt, label: "Expenses", labelBn: "Ka" },
    { id: "reports", icon: FileText, label: "Reports", labelBn: "Amanneɛbɔ" },
  ];
  const open = pages.filter(p => mayOpen(p.id, user?.rights || []));
  const tile = "flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl hover:bg-nv-50 active:bg-nv-100/60 cursor-pointer text-ink";

  return (
    <div className="relative bg-white min-h-full after:absolute after:inset-x-0 after:top-full after:h-20 after:bg-white lg:after:hidden">
      <div className="w-full max-w-xl lg:max-w-[1400px] mx-auto flex flex-col gap-5 px-5 lg:px-8 pt-[calc(env(safe-area-inset-top)+12px)] lg:pt-[17px] pb-6 lg:pb-10">
        <div className="flex items-center gap-3">
          {person?.photo ? (
            <img src={person.photo} alt="" className="w-[38px] h-[38px] rounded-full object-cover border border-nv-200 flex-shrink-0" />
          ) : (
            <span className={`${plain.avatar} w-[38px] h-[38px]`}>{initialsOf(user?.name || "")}</span>
          )}
          <div className="flex-1 min-w-0">
            <h1 className="font-display text-base font-semibold text-ink truncate leading-tight">{user?.name}</h1>
            <div className="text-[13px] text-ink/55 truncate">{isBn ? person?.roleBn : person?.role}</div>
          </div>
          <button onClick={lock} aria-label={isBn ? "Sesa onipa" : "Switch user"} title={isBn ? "Sesa onipa" : "Switch user"} className="w-10 h-10 -mr-2 rounded-full flex items-center justify-center text-ink hover:bg-nv-100 active:bg-nv-100 cursor-pointer">
            <LockKeyhole size={20} strokeWidth={1.8} />
          </button>
        </div>

        <Split
          after
          side={
            mine.length > 0 && (
              <div>
                <div className={`${plain.section} pb-1.5`}>{isBn ? "Me rasiid" : "My receipts"}</div>
                <div className={plain.list}>
                  {mine.slice(0, 8).map(s => (
                    <button
                      key={s.id}
                      onClick={() => {
                        setCurrentInvoice(s);
                        setScreen("invoice");
                      }}
                      className={`${plain.row} cursor-pointer`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate">{s.customer}</span>
                        <span className="block num text-[13px] text-ink/55 truncate">
                          {s.invoiceNo} · {s.time}
                        </span>
                      </span>
                      <span className="text-right flex-shrink-0">
                        <span className={`block num ${marks.get(s.id) === "all" ? "text-ink/55" : ""}`}>{formatTaka(s.grandTotal)}</span>
                        {isReturn(s) || marks.has(s.id) ? <span className="block text-[13px] text-ink/55">{returnWord(marks.get(s.id), isBn)}</span> : null}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )
          }
        >
          {person && (
            <div className="flex items-center justify-between gap-3">
              <span className="num text-[15px] text-ink">
                {shift
                  ? `${isBn ? "Adwuma mu efi" : "At work since"} ${new Date(shift.in).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`
                  : isBn
                    ? "Wonni adwuma mu"
                    : "Not at work"}
              </span>
              <button onClick={() => clock(person.id)} className={plain.act}>
                {shift ? (isBn ? "Kɔ fie" : "Clock out") : isBn ? "Ba adwuma" : "Clock in"}
              </button>
            </div>
          )}

          {can("sell") && (
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <span className={plain.label}>{isBn ? "Me tɔn, ɛnnɛ" : "My sales today"}</span>
                <span className={`num ${plain.label}`}>{isBn ? `Tɔn ${tNum(count)}` : `${tNum(count)} ${count === 1 ? "sale" : "sales"}`}</span>
              </div>
              <div className={`${plain.big} mt-[3px] truncate`}>{formatTaka(sold)}</div>
            </div>
          )}

          {can("sell") && (
            <button onClick={() => setScreen("pos")} className={plain.btn}>
              <ShoppingCart size={18} strokeWidth={1.8} /> {isBn ? "Tɔn" : "Sell"}
            </button>
          )}

          {(open.length > 0 || can("drawer")) && (
            <div className="grid grid-cols-3 lg:grid-cols-6 gap-2">
              {can("drawer") && (
                <button onClick={() => setCounting(true)} className={tile}>
                  <span className="w-10 h-10 flex items-center justify-center">
                    <Calculator size={26} strokeWidth={1.6} />
                  </span>
                  <span className="text-[12px] font-medium text-center leading-tight">{isBn ? "Kan sika adaka" : "Count drawer"}</span>
                </button>
              )}
              {open.map(p => (
                <button key={p.id} onClick={() => setScreen(p.id)} className={tile}>
                  <span className="w-10 h-10 flex items-center justify-center">
                    <p.icon size={26} strokeWidth={1.6} />
                  </span>
                  <span className="text-[12px] font-medium text-center leading-tight">{isBn ? p.labelBn : p.label}</span>
                </button>
              ))}
            </div>
          )}
        </Split>
      </div>

      {counting && <DrawerSheet isBn={isBn} onClose={() => setCounting(false)} />}
    </div>
  );
}
