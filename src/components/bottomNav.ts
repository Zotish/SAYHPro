import { Boxes, CreditCard, Home, ShoppingCart } from "lucide-react";

/** The phone's bottom menu: the same words on Home as on every other page. */
export const BOTTOM_NAV = [
  { id: "dashboard", icon: Home, label: "Home", labelBn: "Fie (Home)" },
  { id: "pos", icon: ShoppingCart, label: "Sell", labelBn: "Tɔn Nnoɔma" },
  { id: "inventory", icon: Boxes, label: "Stock", labelBn: "Akorae" },
  { id: "dues", icon: CreditCard, label: "Dues", labelBn: "Aka / Bosea" },
];
export const MORE = { label: "More", labelBn: "Pii (More)" };
/** One word of it. The longest, in Twi, still stands on one line of a narrow phone. */
export const navWord = "text-xs max-[374px]:text-[11px] leading-[15px] text-center whitespace-nowrap";
