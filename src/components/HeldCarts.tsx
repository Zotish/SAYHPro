import { X } from "lucide-react";
import { useApp, cleanProductName, cleanProductNameBn, type HeldCart } from "../context/AppContext";
import { WALK_IN, cartTotal } from "../utils/cart";
import { whenText } from "../utils/when";
import { ListRow } from "./PlainPage";
import PlainSheet from "./SheetKit";

/** The carts that wait: a tap opens one again. */
export default function HeldCarts({ isBn, onOpen, onClose }: { isBn: boolean; onOpen: (held: HeldCart) => void; onClose: () => void }) {
  const { heldCarts, dropHeldCart, formatTaka, tNum } = useApp();
  return (
    <PlainSheet isBn={isBn} onClose={onClose} title={isBn ? "Kɛntɛn a ɛretwɛn" : "On hold"}>
      {heldCarts.map(h => {
        const time = whenText(Date.parse(h.at), isBn);
        const named = h.cart.customer !== WALK_IN;
        const items = h.cart.lines.map(l => `${isBn ? cleanProductNameBn(l.nameBn) : cleanProductName(l.name)}${l.qty === 1 ? "" : ` × ${tNum(l.qty)}`}`).join(", ");
        return (
          <ListRow
            key={h.id}
            name={named ? h.cart.customer : time}
            sub={named ? `${time} · ${items}` : items}
            value={formatTaka(cartTotal(h.cart))}
            onClick={() => onOpen(h)}
            action={
              <button
                type="button"
                onClick={() => dropHeldCart(h.id)}
                aria-label={`${isBn ? "Pepa" : "Delete"}: ${named ? h.cart.customer : time}`}
                className="w-10 h-10 -mr-3 flex items-center justify-center text-ink/45 hover:text-ink flex-shrink-0 cursor-pointer"
              >
                <X size={18} />
              </button>
            }
          />
        );
      })}
      {heldCarts.length ? null : <p className="py-10 text-center text-sm text-ink/55">{isBn ? "Kɛntɛn biara nni hɔ" : "Nothing on hold"}</p>}
    </PlainSheet>
  );
}
