import { useState } from "react";
import { useApp, cleanProductName, type Product } from "../context/AppContext";
import { canMake, partsCost } from "../utils/parts";
import { r3 } from "../utils/stock";
import { ListRow } from "./PlainPage";
import PlainSheet, { Line, MainButton, Row, Stepper, greenLink, mainButton } from "./SheetKit";

/** A part while its number is typed. */
export interface TypedPart {
  productId: number;
  qty: string;
}
export const asTyped = (parts: Product["parts"] = []): TypedPart[] => parts.map(r => ({ productId: r.productId, qty: String(r.qty) }));
export const asParts = (typed: TypedPart[]) => typed.filter(r => Number(r.qty) > 0).map(r => ({ productId: r.productId, qty: Number(r.qty) }));

interface PartsPageProps {
  isBn: boolean;
  depth: number;
  /** The item they are for, once it is on the list. It is no part of itself. */
  itemId?: number;
  value: TypedPart[];
  onChange: (parts: TypedPart[]) => void;
  onBack: () => void;
  onClose: () => void;
}

/** What one of an item is made of. */
export function PartsPage({ isBn, depth, itemId, value, onChange, onBack, onClose }: PartsPageProps) {
  const { products, formatTaka } = useApp();
  const [picking, setPicking] = useState(value.length === 0);
  const leave = () => {
    onChange(value.filter(r => Number(r.qty) > 0));
    onBack();
  };
  return (
    <PlainSheet
      isBn={isBn}
      page="parts"
      onClose={onClose}
      onBack={leave}
      depth={depth}
      title={isBn ? "Deɛ ɛkɔ mu" : "Made of"}
      footer={
        <button type="button" onClick={leave} className={mainButton}>
          {isBn ? "Ɛyɛ" : "Done"}
        </button>
      }
      list={
        picking
          ? {
              title: isBn ? "Adeɛ" : "Item",
              items: products
                .filter(p => p.type !== "service" && p.id !== itemId && !value.some(r => r.productId === p.id))
                .map(p => ({ id: String(p.id), label: cleanProductName(p.name), value: formatTaka(p.buyPrice) })),
              onPick: id => {
                onChange([...value, { productId: Number(id), qty: "1" }]);
                setPicking(false);
              },
            }
          : null
      }
      onPickClose={() => {
        setPicking(false);
        if (!value.length) onBack();
      }}
    >
      {value.map(r => {
        const p = products.find(x => x.id === r.productId);
        const label = p ? cleanProductName(p.name) : "";
        return (
          <div key={r.productId} className="flex items-center gap-3 min-h-[60px] border-b border-nv-100 text-base sm:text-[15px] text-ink">
            <span className="flex-1 min-w-0 leading-5">
              <span className="block truncate">{label}</span>
              <span className="num block mt-0.5 text-[13px] text-ink/55 truncate">
                {formatTaka(Math.round((Number(r.qty) || 0) * (p?.buyPrice || 0) * 100) / 100)}
                {p?.unit ? ` · ${p.unit}` : ""}
              </span>
            </span>
            <Stepper decimals={3} by={Number(r.qty) >= 1 ? 1 : 0.1} value={r.qty} onChange={qty => onChange(value.map(x => (x.productId === r.productId ? { ...x, qty } : x)))} name={label} />
          </div>
        );
      })}
      <button type="button" onClick={() => setPicking(true)} className={`${greenLink} block w-full text-left min-h-[47px] border-b border-nv-100`}>
        + {isBn ? "Fa ka ho" : "Add item"}
      </button>
      <Row label={isBn ? "Baako ka" : "Cost of one"} sum end>
        {formatTaka(partsCost(asParts(value), products))}
      </Row>
    </PlainSheet>
  );
}

/** Makes some of an item: its parts go off the shelf, and it comes on. */
export function MakePage({ item, isBn, depth, onBack, onClose }: { item: Product; isBn: boolean; depth: number; onBack: () => void; onClose: () => void }) {
  const { products, makeItem, formatTaka, tNum } = useApp();
  const parts = item.parts || [];
  const most = canMake(parts, products);
  const [count, setCount] = useState(most ? "1" : "0");
  const n = Math.min(most, Math.floor(Number(count) || 0));
  return (
    <PlainSheet
      isBn={isBn}
      page="make"
      onClose={onClose}
      onBack={onBack}
      depth={depth}
      title={isBn ? "Yɛ" : "Make"}
      footer={
        <MainButton
          isBn={isBn}
          need={n <= 0 && (most ? { say: isBn ? "Kyerɛw dodoɔ" : "Enter how many", at: isBn ? "Dodoɔ" : "How many" } : { say: isBn ? "Deɛ ɛkɔ mu nnɔɔso" : "Not enough parts" })}
          onClick={() => {
            makeItem(item.id, n);
            onBack();
          }}
        >
          {isBn ? "Yɛ" : "Make"} {n > 0 ? tNum(n) : ""}
        </MainButton>
      }
    >
      <Line label={isBn ? "Dodoɔ" : "How many"}>
        <span className="flex items-center flex-shrink-0">
          <Stepper value={count} onChange={setCount} name={isBn ? "Dodoɔ" : "How many"} max={most} />
          <button type="button" onClick={() => setCount(String(most))} disabled={!most} className={`${greenLink} num h-9 pl-4 disabled:text-ink/35`}>
            Max {tNum(most)}
          </button>
        </span>
      </Line>
      {parts.map(r => {
        const p = products.find(x => x.id === r.productId);
        if (!p) return null;
        return (
          <ListRow
            key={r.productId}
            tight
            name={cleanProductName(p.name)}
            sub={`${tNum(p.stock)} ${isBn ? "aka" : "left"}`}
            value={n > 0 ? `−${tNum(r3(r.qty * n))}` : tNum(r.qty)}
          />
        );
      })}
      <Row label={isBn ? "Ne nyinaa ka" : "Cost"} sum end>
        {formatTaka(Math.round(partsCost(parts, products) * Math.max(1, n) * 100) / 100)}
      </Row>
    </PlainSheet>
  );
}
