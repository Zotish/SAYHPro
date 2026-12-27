import { useMemo, useState } from "react";
import { customerOf, useApp, type Sale } from "../context/AppContext";
import PlainSheet, { Hero, MainButton, Part, Stepper, Tap, greenLink } from "./SheetKit";
import { linesLeft, planReturn } from "../utils/returns";

interface ReturnSheetProps {
  sale: Sale;
  isBn: boolean;
  onClose: () => void;
}

/** Off what the customer owes, instead of money from an account. */
const DUE = "due";

/** Goods of a sale come back: which, how many, and where the money comes from. All of them = the sale is cancelled. */
export default function ReturnSheet({ sale, isBn, onClose }: ReturnSheetProps) {
  const { sales, products, customers, accounts, returnSale, askIfShort, tNum, formatTaka } = useApp();
  const lines = useMemo(() => linesLeft(sale, sales).filter(l => l.qty > 0), [sale, sales]);
  const customer = customerOf(customers, sale);

  // One single item leaves nothing to choose
  const single = lines.length === 1 && lines[0].qty <= 1;
  const [qty, setQty] = useState<string[]>(() => sale.items.map((_, i) => (single && lines[0].line === i ? String(lines[0].qty) : "0")));
  const [damaged, setDamaged] = useState(false);
  // The money goes back the way it came
  const [to, setTo] = useState(() => {
    const paidInto = sale.paymentMethod === "card" ? "bank" : sale.paymentMethod;
    return accounts.some(a => a.id === paidInto) ? paidInto : accounts[0]?.id || "cash";
  });

  const everything = sale.items.map((_, i) => lines.find(l => l.line === i)?.qty || 0);
  const units = qty.map(n => Number(n) || 0);
  const data = { sales, products, customer };
  const plan = planReturn(sale, units, data, damaged);
  const goods = useMemo(() => !!planReturn(sale, everything, data)?.shelf.size, [sale, sales, products]);
  const all = lines.every(l => units[l.line] >= l.qty);

  const offDue = !plan ? 0 : to === DUE ? Math.min(plan.total, Math.max(0, customer?.due || 0)) : plan.offDue;
  const money = plan ? Math.round((plan.total - offDue) * 100) / 100 : 0;
  // More of it could come off what they owe
  const canOffDue = !!plan && !!customer && customer.due > plan.offDue && plan.money > 0;

  const save = () => {
    if (!plan) return;
    askIfShort(to === DUE ? "cash" : to, money, () => {
      if (returnSale(sale.id, units, { accountId: to, damaged })) onClose();
    });
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Nneɛma asan aba" : "Return"}
      footer={
        <MainButton isBn={isBn} onClick={save} need={!plan && { say: isBn ? "Paw deɛ asan aba" : "Choose what came back" }}>
          {plan?.last && all ? (isBn ? "Gyae tɔn no" : "Cancel sale") : isBn ? "Gye san" : "Return"}
          {plan ? ` · ${formatTaka(plan.total)}` : ""}
        </MainButton>
      }
    >
      <Hero
        label={`${sale.invoiceNo} · ${sale.customer}`}
        right={
          single ? null : (
            <button type="button" className={greenLink} onClick={() => setQty(all ? sale.items.map(() => "0") : everything.map(String))}>
              {all ? (isBn ? "Biara nni mu" : "None") : isBn ? "Ne nyinaa" : "All"}
            </button>
          )
        }
      >
        {formatTaka(plan?.total || 0)}
      </Hero>

      {lines.map(l => (
        <div key={l.line} className="flex items-center gap-3 min-h-[56px] border-b border-nv-100">
          <span className="flex-1 min-w-0 py-2">
            <span className="block truncate text-base sm:text-[15px] text-ink">{l.item.name}</span>
            <span className="num block text-[13px] text-ink/55">
              {formatTaka(l.item.price)} · {tNum(l.qty)} {isBn ? "atɔn" : "sold"}
            </span>
          </span>
          <Stepper
            name={l.item.name}
            decimals={Number.isInteger(l.qty) ? 0 : 3}
            value={qty[l.line]}
            onChange={raw => setQty(now => now.map((n, i) => (i === l.line ? (Number(raw) > l.qty ? String(l.qty) : raw) : n)))}
          />
        </div>
      ))}
      {goods ? <Tap tick bare label={isBn ? "Asɛe" : "Damaged"} note={isBn ? "Ɛnkɔ stock mu" : "Not back in stock"} on={damaged} onClick={() => setDamaged(d => !d)} /> : null}

      {plan && (money > 0 || to === DUE) ? (
        <>
          <Part>{isBn ? "Sika no firi" : "Money back from"}</Part>
          {accounts.map(a => (
            <Tap key={a.id} label={isBn ? a.nameBn : a.name} value={formatTaka(a.balance)} on={to === a.id} onClick={() => setTo(a.id)} />
          ))}
          {canOffDue ? <Tap label={isBn ? "Yi firi wɔn ka mu" : "Off their due"} value={formatTaka(customer.due)} on={to === DUE} onClick={() => setTo(DUE)} /> : null}
        </>
      ) : null}
      {plan && offDue > 0 && money > 0 ? (
        <div className="pt-3 space-y-1 text-sm text-ink/55">
          <div className="flex justify-between gap-3">
            <span>{isBn ? "Yi firi wɔn ka mu" : "Off their due"}</span>
            <span className="num text-ink">{formatTaka(offDue)}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span>{(a => (a ? (isBn ? a.nameBn : a.name) : ""))(accounts.find(a => a.id === to) || accounts.find(a => a.id === "cash"))}</span>
            <span className="num text-ink">{formatTaka(money)}</span>
          </div>
        </div>
      ) : null}
    </PlainSheet>
  );
}
