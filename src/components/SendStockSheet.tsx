import { useState } from "react";
import { useApp } from "../context/AppContext";
import PlainSheet, { MainButton, Row, Stepper, Tap, TitleChoice } from "./SheetKit";

interface SendStockSheetProps {
  isBn: boolean;
  /** Where it can go. */
  shops: Array<{ id: string; name: string }>;
  onClose: () => void;
}

/** Goods from the shop now open to another one of the owner. */
export default function SendStockSheet({ isBn, shops, onClose }: SendStockSheetProps) {
  const { products, sendStock, tNum, formatTaka } = useApp();
  const [to, setTo] = useState(shops[0]);
  const [lines, setLines] = useState<Array<{ id: number; qty: string }>>([]);
  const [picking, setPicking] = useState<"shop" | "item" | null>(lines.length ? null : "item");

  const goods = products.filter(p => p.type !== "service" && p.stock > 0);
  const left = goods.filter(p => !lines.some(l => l.id === p.id));
  const rows = lines.flatMap(l => {
    const item = goods.find(p => p.id === l.id);
    return item ? [{ item, qty: l.qty, n: Math.min(Number(l.qty) || 0, item.stock) }] : [];
  });
  const ready = rows.filter(r => r.n > 0);
  const setQty = (id: number, qty: string) => setLines(prev => prev.map(l => (l.id === id ? { ...l, qty } : l)));

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={shops.length > 1 ? <TitleChoice onClick={() => setPicking("shop")}>{isBn ? `Kɔ ${to.name}` : `To ${to.name}`}</TitleChoice> : isBn ? `Kɔ ${to.name}` : `To ${to.name}`}
      footer={
        <MainButton
          isBn={isBn}
          need={!ready.length && { say: isBn ? "Fa adeɛ ka ho" : "Add an item" }}
          onClick={() => {
            sendStock(to, ready.map(r => ({ id: r.item.id, qty: r.n })));
            onClose();
          }}
        >
          {isBn ? "Fa kɔ" : "Send"}
          {ready.length ? ` · ${tNum(ready.length)} ${isBn ? "nneɛma" : ready.length === 1 ? "item" : "items"}` : ""}
        </MainButton>
      }
      list={
        picking === "shop"
          ? {
              title: isBn ? "Dukan" : "Shop",
              value: to.id,
              items: shops.map(s => ({ id: s.id, label: s.name })),
              onPick: id => {
                setTo(shops.find(s => s.id === id)!);
                setPicking(null);
              },
            }
          : picking === "item"
          ? {
              title: isBn ? "Adeɛ" : "Item",
              items: left.map(p => ({ id: String(p.id), label: p.name, value: tNum(p.stock) })),
              onPick: id => {
                setLines(prev => [...prev, { id: Number(id), qty: "1" }]);
                setPicking(null);
              },
            }
          : null
      }
      onPickClose={() => (picking === "item" && !lines.length ? onClose() : setPicking(null))}
    >
      {rows.map(({ item, qty, n }) => (
        <div key={item.id} className="flex items-center gap-3 min-h-[52px] py-1.5 border-b border-nv-100 text-base sm:text-[15px] text-ink">
          <span className="flex-1 min-w-0 leading-5">
            <span className="line-clamp-2">{item.name}</span>
            <span className="num block text-[13px] text-ink/55">{isBn ? `Aka ${tNum(Math.round((item.stock - n) * 1000) / 1000)}` : `${tNum(Math.round((item.stock - n) * 1000) / 1000)} stay here`}</span>
          </span>
          <Stepper decimals={3} value={Number(qty) > item.stock ? String(item.stock) : qty} onChange={v => setQty(item.id, Number(v) > item.stock ? String(item.stock) : v)} name={item.name} />
        </div>
      ))}
      {left.length ? <Tap label={isBn ? "Adeɛ foforɔ" : "Other item"} go onClick={() => setPicking("item")} /> : null}
      <Row label={isBn ? "Ne boɔ" : "Cost value"} sum end>
        {formatTaka(ready.reduce((sum, r) => sum + r.n * r.item.buyPrice, 0))}
      </Row>
    </PlainSheet>
  );
}
