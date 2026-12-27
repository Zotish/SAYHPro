import { useMemo, useState } from "react";
import { useApp, type Product } from "../context/AppContext";
import { WALK_IN } from "../utils/cart";
import { itemHistory, type HistoryLine } from "../utils/itemHistory";
import { dayText } from "../utils/when";
import { ListRow, plain } from "./PlainPage";
import PlainSheet from "./SheetKit";

const WORDS: Record<HistoryLine["kind"], [en: string, tw: string]> = {
  sale: ["Sold", "Wɔatɔn"],
  return: ["Returned", "Asan aba"],
  purchase: ["Bought", "Wɔatɔ"],
  adjust: ["Adjusted", "Wɔasiesie"],
  count: ["Stock count", "Akorae kan"],
  typed: ["Changed", "Wɔasesa"],
  new: ["First stock", "Akorae a edi kan"],
  made: ["Made", "Wɔayɛ"],
  used: ["Used for", "Wɔde ayɛ"],
  sent: ["Sent to", "Wɔamane"],
  came: ["Came from", "Ɛfiri"],
};

/** This many lines at a time. */
const STEP = 30;

/** Everything that moved the stock of one item, the newest first, with what was left after it. */
export default function ItemHistory({ item, isBn, depth, onBack, onClose }: { item: Product; isBn: boolean; depth: number; onBack: () => void; onClose: () => void }) {
  const { sales, purchases, stockMoves, menuItems, tNum } = useApp();
  const lines = useMemo(() => itemHistory(item, { sales, purchases, moves: stockMoves, menuItems }), [item, sales, purchases, stockMoves, menuItems]);
  const [shown, setShown] = useState(STEP);

  const nameOf = (l: HistoryLine) => {
    const word = WORDS[l.kind][isBn ? 1 : 0];
    const text = l.text === WALK_IN ? "" : l.text;
    // A reason says it all; "used for", "sent to" go on into the name after them
    if (l.kind === "adjust") return text || word;
    if (["used", "sent", "came"].includes(l.kind)) return `${word} ${text}`;
    return text ? `${word} · ${text}` : word;
  };
  const timeOf = (at: number) => {
    if (!(at > 0)) return "";
    // The first minute of a day means that only the day is known
    const time = at === new Date(at).setHours(0, 0, 0, 0) ? "" : ` ${new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
    return dayText(at, isBn) + time;
  };

  return (
    <PlainSheet isBn={isBn} page="history" onClose={onClose} onBack={onBack} depth={depth} title={isBn ? "Abakɔsɛm" : "History"}>
      {lines.slice(0, shown).map(l => (
        <ListRow
          key={l.key}
          tight
          name={nameOf(l)}
          sub={`${timeOf(l.at)}${l.by ? ` · ${l.by}` : ""}`}
          value={`${l.qty > 0 ? "+" : "−"}${tNum(Math.abs(l.qty))}`}
          valueSub={l.after === undefined ? undefined : `${tNum(l.after)} ${isBn ? "aka" : "left"}`}
        />
      ))}
      {lines.length > shown ? (
        <button type="button" onClick={() => setShown(shown + STEP)} className={`${plain.link} h-11`}>
          {isBn ? "Hwɛ pii" : "See more"}
        </button>
      ) : null}
      {lines.length ? null : <p className="py-10 text-center text-sm text-ink/55">{isBn ? "Biribiara nni hɔ" : "Nothing yet"}</p>}
    </PlainSheet>
  );
}
