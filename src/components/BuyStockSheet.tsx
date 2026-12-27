import { useState } from "react";
import { useApp, cleanProductName, type NewPurchase } from "../context/AppContext";
import { lastCost } from "../utils/averageCost";
import { type RestockAdvice } from "../utils/erpCalculations";
import { itemKey, usualSuppliers } from "../utils/purchaseHistory";
import PlainSheet, { AmountInput, MainButton, Row, TickBox } from "./SheetKit";

/** What the shop should buy, to set how many and pay. Paid from one account, booked with the supplier each item usually comes from. */
export default function BuyStockSheet({ advice, isBn, onClose }: { advice: RestockAdvice[]; isBn: boolean; onClose: () => void }) {
  const { products, purchases, accounts, addPurchases, askIfShort, formatTaka, tNum } = useApp();
  const [lines, setLines] = useState(() =>
    advice.map(a => {
      const item = products.find(p => p.id === a.productId);
      return {
        id: a.productId,
        name: a.productName,
        qty: String(a.suggestedQty),
        cost: item ? Math.round(lastCost(item, item.buyPrice, purchases) * 100) / 100 : 0,
        daysLeft: a.stock > 0 ? a.daysLeft : 0,
        out: a.stock <= 0,
        on: true,
      };
    })
  );
  const [accountId, setAccountId] = useState(accounts[0]?.id || "cash");
  const [picking, setPicking] = useState(false);

  const account = accounts.find(a => a.id === accountId);
  const change = (id: number, patch: { qty?: string; on?: boolean }) => setLines(prev => prev.map(l => (l.id === id ? { ...l, ...patch } : l)));
  const buying = lines.filter(l => l.on && Number(l.qty) > 0);
  const total = Math.round(buying.reduce((sum, l) => sum + Number(l.qty) * l.cost, 0) * 100) / 100;

  const save = () => {
    if (buying.length === 0) return;
    const usual = usualSuppliers(purchases);
    const orders = new Map<string, NewPurchase>();
    for (const l of buying) {
      // Never bought before: better no name at all than the wrong supplier's
      const supplier = usual.get(itemKey(l.name)) || "Market";
      const order = orders.get(supplier) || {
        supplier,
        date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
        items: [],
        paid: 0,
        paymentMethod: accountId,
      };
      order.items.push({ product: l.name, qty: Number(l.qty), cost: l.cost });
      order.paid = Math.round((order.paid + Number(l.qty) * l.cost) * 100) / 100;
      orders.set(supplier, order);
    }
    askIfShort(accountId, total, () => {
      addPurchases([...orders.values()]);
      onClose();
    });
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Tɔ nneɛma" : "Buy stock"}
      footer={
        <MainButton isBn={isBn} onClick={save} need={buying.length === 0 && { say: isBn ? "Paw adeɛ" : "Choose an item" }}>
          {isBn ? `Tɔ nneɛma ${tNum(buying.length)}` : `Buy ${tNum(buying.length)} ${buying.length === 1 ? "item" : "items"}`} · {formatTaka(total)}
        </MainButton>
      }
      list={
        picking
          ? {
              title: isBn ? "Tua fi" : "From",
              value: accountId,
              items: accounts.map(a => ({ id: a.id, label: a.name, value: formatTaka(a.balance) })),
              onPick: id => {
                setAccountId(id);
                setPicking(false);
              },
            }
          : null
      }
      onPickClose={() => setPicking(false)}
    >
      {lines.map(l => (
        <div key={l.id} className="flex items-center gap-3.5 min-h-[60px] border-b border-nv-100 text-base sm:text-[15px] text-ink">
          <button type="button" aria-pressed={l.on} aria-label={cleanProductName(l.name)} onClick={() => change(l.id, { on: !l.on })} className="self-stretch flex items-center cursor-pointer">
            <TickBox on={l.on} />
          </button>
          <span className="flex-1 min-w-0">
            <span onClick={() => change(l.id, { on: !l.on })} className="block truncate leading-5 cursor-pointer">
              {cleanProductName(l.name)}
            </span>
            <span className="num mt-0.5 flex items-baseline gap-1 text-[13px] leading-5 text-ink/55 whitespace-nowrap">
              <label className="border-b border-nv-300 focus-within:border-em-700 cursor-text">
                <AmountInput value={l.qty} onChange={qty => change(l.id, { qty, on: true })} unit="" decimals={3} name={`${cleanProductName(l.name)}: ${isBn ? "dodoɔ" : "how many"}`} />
              </label>
              × {formatTaka(l.cost)}
              {l.out ? ` · ${isBn ? "asa" : "out"}` : l.daysLeft === null ? "" : ` · ${isBn ? `nna ${tNum(l.daysLeft)}` : `${tNum(l.daysLeft)} ${l.daysLeft === 1 ? "day" : "days"} left`}`}
            </span>
          </span>
          <span className={`num flex-shrink-0 ${l.on ? "" : "text-ink/55"}`}>{formatTaka(Math.round((Number(l.qty) || 0) * l.cost * 100) / 100)}</span>
        </div>
      ))}
      <Row label={isBn ? "Ne nyinaa" : "Total"} sum>
        {formatTaka(total)}
      </Row>
      <Row label={isBn ? "Tua fi" : "From"} onClick={() => setPicking(true)} end>
        {account ? `${account.name} · ${formatTaka(account.balance)}` : ""}
      </Row>
    </PlainSheet>
  );
}
