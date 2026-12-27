import type { ReactNode } from "react";
import { CreditCard, Plus, Receipt, ShoppingCart } from "lucide-react";
import { useApp, isReturn, paymentLabel } from "../context/AppContext";
import { useBuyAdvice } from "../context/useBuyAdvice";
import useHome from "../context/useHome";
import { usePaidNow } from "../context/usePaidNow";
import { HomeChart, HomeFigures, HomeJobs, HomeMoney, HomePeriods } from "../components/HomeParts";
import PlainPage, { ListRow, Split, Thumb, plain } from "../components/PlainPage";
import { returnMarks, returnWord } from "../utils/returns";

interface DashboardProps {
  lang: "en" | "bn";
  setScreen: (s: string, focusId?: number) => void;
}

/** Lines in "Recent sales" and in "Restock". */
const LINES = 5;

/** A computer's Home: the phone's, with the latest sales and what to buy beside it. */
export default function Dashboard({ lang, setScreen }: DashboardProps) {
  const { sales, products, setCurrentInvoice, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  const home = useHome(isBn, setScreen);
  const paidNow = usePaidNow();
  const marks = returnMarks(sales);
  // The same list as on Restock Advisory
  const { toBuy } = useBuyAdvice();
  const parts = { home, isBn, setScreen };

  const list = (title: string, onAll: () => void, lines: ReactNode[], none: string) => (
    <section>
      <div className={plain.section}>
        <h2>{title}</h2>
        {lines.length > 0 && (
          <button onClick={onAll} className={plain.link}>
            {isBn ? "Hwɛ ne nyinaa" : "See all"}
          </button>
        )}
      </div>
      {lines.length ? <div className={`${plain.list} mt-2.5`}>{lines}</div> : <p className="py-6 text-center text-sm text-ink/55">{none}</p>}
    </section>
  );

  return (
    <PlainPage
      bar={
        <>
          {[
            { label: isBn ? "Fa adeɛ ka ho" : "Add product", icon: Plus, screen: "addproduct" },
            { label: isBn ? "Kyerɛw ka" : "Add expense", icon: Receipt, screen: "expenses" },
            { label: isBn ? "Gye aka" : "Collect due", icon: CreditCard, screen: "dues" },
          ].map(a => (
            <button key={a.screen} onClick={() => setScreen(a.screen)} className={plain.headSide}>
              <a.icon size={16} /> {a.label}
            </button>
          ))}
          <button onClick={() => setScreen("pos")} className={plain.headMain}>
            <ShoppingCart size={16} /> {isBn ? "Tɔn foforɔ" : "New sale"}
          </button>
        </>
      }
    >
      <HomePeriods home={home} isBn={isBn} />
      <Split
        top={
          <>
            <HomeFigures {...parts} />
            <HomeChart {...parts} />
          </>
        }
        side={
          <>
            <HomeJobs home={home} />
            <HomeMoney {...parts} className="pt-5 border-t border-nv-100" />
            {list(
              isBn ? "Deɛ wobɛtɔ" : "Restock",
              () => setScreen("advisory"),
              toBuy.slice(0, LINES).map(a => {
                const p = products.find(x => x.id === a.productId);
                return (
                  <ListRow
                    key={a.productId}
                    tight
                    pic={<Thumb src={p?.image} />}
                    name={isBn ? p?.nameBn || a.productName : a.productName}
                    sub={`${a.tier === "urgent" ? (isBn ? "Tɔ seesei" : "Buy now") : isBn ? "Dapɛn yi" : "This week"} · ${isBn ? "Aka" : "Left"} ${tNum(Math.round(a.stock * 10) / 10)}`}
                    value={`${isBn ? "Tɔ" : "Buy"} ${tNum(a.suggestedQty)}`}
                    onClick={() => setScreen("advisory")}
                  />
                );
              }),
              isBn ? "Biribiara nhia seesei." : "Nothing needs buying right now."
            )}
          </>
        }
      >
        {list(
          isBn ? "Tɔn a aba nnansa yi" : "Recent sales",
          home.openSales,
          sales.slice(0, LINES).map(s => (
            <ListRow
              key={s.id}
              name={s.customer}
              sub={`${s.invoiceNo} · ${isBn ? "Nneɛma" : "Items"} ${tNum(s.items.length)} · ${
                isReturn(s) || marks.has(s.id) ? returnWord(marks.get(s.id), isBn) : paidNow(s).due > 0 ? (isBn ? "Aka" : "Owes") : paymentLabel(s.paymentMethod)
              }`}
              value={formatTaka(s.grandTotal)}
              onClick={() => {
                setCurrentInvoice(s);
                setScreen("invoice");
              }}
            />
          )),
          isBn ? "Tɔn biara nni hɔ." : "No sales yet."
        )}
      </Split>
    </PlainPage>
  );
}
