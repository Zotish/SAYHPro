import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, Banknote, Barcode, ChevronRight, CreditCard, Pause, Plus, Printer, Receipt, Search, Smartphone, Tag, Wallet, X,
} from "lucide-react";
import { useApp, type AddOn, type AddOnSet, type CartItem, type HeldCart, type Product, type Sale, cleanProductName, cleanProductNameBn } from "../context/AppContext";
import { clearToast, toast } from "../components/Toast";
import { AddOnTaps } from "../components/AddOns";
import BarcodeScanner from "../components/BarcodeScanner";
import HeldCarts from "../components/HeldCarts";
import ItemSheet from "../components/ItemSheet";
import { ListRow, Thumb, plain } from "../components/PlainPage";
import PlainSheet, {
  AmountInput, Field, Hero, Icons, Line, NumberLine, Part, Row, Stepper, Tap, canType, greenLink, mainButton, rawAmount, withCommas,
} from "../components/SheetKit";
import { addOnsPrice, addOnsText, setsOf } from "../utils/addOns";
import { inUnit, isMeasured, readScaleCode, scaleNumber } from "../utils/barcodes";
import { WALK_IN, cartNow, inCart, keepCart, lineKey, readCart } from "../utils/cart";
import { showCustomer } from "../utils/customerDisplay";
import { priceCuts } from "../utils/erpCalculations";
import { phoneFits } from "../utils/phoneCheck";
import { customerByCard, pointsToUse } from "../utils/points";
import { matchBarcode } from "../utils/productRecognition";
import { itemsToSell } from "../utils/resell";
import { leftToSell, r3 } from "../utils/stock";

interface POSProps {
  lang: "en" | "bn";
  setScreen?: (s: string) => void;
  onBack?: () => void;
}

const paymentMethods = [
  { id: "cash" as const, label: "Cash", labelBn: "Sika Pɔtee", icon: Banknote },
  { id: "bkash" as const, label: "MTN MoMo", labelBn: "MTN MoMo", icon: Smartphone },
  { id: "nagad" as const, label: "Telecel Cash", labelBn: "Telecel Cash", icon: Smartphone },
  { id: "card" as const, label: "Card / GhQR", labelBn: "Card / GhQR", icon: CreditCard },
  { id: "due" as const, label: "Credit / Due", labelBn: "Aka (Credit)", icon: Receipt },
];

const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

interface TillItemProps {
  item: Product;
  /** Its line in the cart, if it is there already. */
  line?: CartItem;
  /** How many of it other lines have: the same item with other add-ons. */
  others: number;
  /** The extras that can go with it. */
  sets: AddOnSet[];
  isBn: boolean;
  /** Back to the cart it was opened from. */
  onBack?: () => void;
  onClose: () => void;
  onSave: (line: CartItem) => void;
  onRemove: () => void;
}

/** One item on its way into the cart, or changed there: the price agreed, how many, and what is given free with it. */
function TillItem({ item, line, others, sets, isBn, onBack, onClose, onSave, onRemove }: TillItemProps) {
  const { can, tNum, formatTaka } = useApp();
  const service = item.type === "service";
  /** Weighed or measured: half of one can be sold. */
  const measured = !service && isMeasured(item.unit);
  const left = r3(leftToSell(item) - others);
  const [chosen, setChosen] = useState<AddOn[]>(line?.addOns || []);
  const list = cents(item.sellPrice + addOnsPrice(chosen));
  const [price, setPrice] = useState(line?.price === 0 ? "0" : rawAmount(line?.price ?? list));
  const [qty, setQty] = useState(String(line?.qty ?? Math.min(1, left)));
  const [free, setFree] = useState(String(line?.freeQty || 0));

  /** What was agreed for the item stays agreed: an add-on only puts its own price on it. */
  const choose = (next: AddOn[]) => {
    if (price !== "") setPrice(rawAmount(cents(Math.max(0, Number(price) + addOnsPrice(next) - addOnsPrice(chosen)))) || "0");
    setChosen(next);
  };

  // Left empty, the list price stands there in grey, and that is what it is sold for
  const agreed = price === "" ? list : Number(price);
  const n = Number(qty) || 0;
  const extra = service ? 0 : Math.max(0, Math.min(Number(free) || 0, r3(left - n)));
  const full = cents(list * n);
  const total = cents(agreed * n);
  const under = priceCuts({ items: [{ name: item.name, qty: n, price: agreed, originalPrice: list, buyPrice: item.buyPrice, freeQty: extra }] }).underCost;
  const blocked = under > 0.004 && !can("prices");

  const save = () =>
    onSave({
      id: item.id,
      name: cleanProductName(item.name),
      nameBn: cleanProductNameBn(item.nameBn),
      originalPrice: list,
      price: agreed,
      buyPrice: item.buyPrice,
      qty: n,
      discount: Math.max(0, cents(full - total)),
      freeQty: extra,
      freeItemValue: list,
      image: item.image,
      ...(chosen.length ? { addOns: chosen } : {}),
    });

  const cell = "min-w-0 pt-1 pb-2.5 border-b border-nv-100";
  return (
    <PlainSheet
      isBn={isBn}
      page={`item-${item.id}`}
      onClose={onClose}
      onBack={onBack}
      title={
        <span className="flex items-center gap-3">
          <Thumb src={item.image} />
          <span className="min-w-0">
            <span className="block truncate text-base leading-5">{isBn ? cleanProductNameBn(item.nameBn) : cleanProductName(item.name)}</span>
            <span className="num block text-[13px] leading-[18px] font-normal text-ink/55">
              {service ? (isBn ? "Adwuma" : "Service") : `${tNum(left)} ${isBn ? "aka" : "left"}`}
            </span>
          </span>
        </span>
      }
      footer={
        <div className="flex gap-2.5">
          {line ? (
            <button type="button" onClick={onRemove} className={plain.side}>
              {isBn ? "Yi fi hɔ" : "Remove"}
            </button>
          ) : null}
          <button type="button" onClick={save} disabled={n <= 0 || blocked} className={`${mainButton} flex-1`}>
            {line ? (isBn ? "Sesa" : "Update") : isBn ? "Fa gu kɛntɛn mu" : "Add to cart"} · {formatTaka(total)}
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-5">
        <div className={cell}>
          <div className="text-[13px] text-ink/55 truncate">{isBn ? "Boɔ Pɔtee" : "Original price"}</div>
          <div className="num mt-1 text-lg leading-6 text-ink truncate">{formatTaka(list)}</div>
        </div>
        <label className={`${cell} block cursor-text focus-within:border-em-700 focus-within:shadow-[0_1px_0_0_var(--color-em-700)]`}>
          <span className="block text-[13px] text-ink/55 truncate">{isBn ? "Nkitahodie Boɔ" : "Bargaining price"}</span>
          <span className="block mt-1 text-lg leading-6 font-medium">
            <AmountInput value={price} onChange={setPrice} name={isBn ? "Nkitahodie Boɔ" : "Bargaining price"} placeholder={rawAmount(list) || "0"} autoFocus={canType()} />
          </span>
        </label>
      </div>
      {under > 0.004 ? (
        <p role="alert" className="num pt-2.5 text-[13px] font-medium text-ink">
          {blocked
            ? isBn ? "Ɛba tɔ boɔ ase. Bisa owura no." : "Below cost. Ask the owner."
            : isBn ? `${formatTaka(under)} wɔ tɔ boɔ ase` : `${formatTaka(under)} below cost`}
        </p>
      ) : null}

      {sets.length ? <AddOnTaps sets={sets} chosen={chosen} onChange={choose} /> : null}
      <Line label={`${isBn ? "Dodow" : "Amount"}${measured ? ` · ${item.unit}` : ""}`}>
        <span className="flex items-center flex-shrink-0">
          <button type="button" onClick={() => setQty(String(Math.min(1, left)))} className={`${greenLink} h-9 px-2`}>
            Min
          </button>
          <Stepper
            value={qty}
            onChange={setQty}
            name={isBn ? "Dodow" : "Amount"}
            {...(measured ? { min: 0, by: 0.5, decimals: 3 } : { min: 1 })}
            max={left}
            autoFocus={false}
          />
          {service ? null : (
            <button type="button" onClick={() => setQty(String(left))} className={`${greenLink} num h-9 pl-4`}>
              Max {tNum(left)}
            </button>
          )}
        </span>
      </Line>
      {service ? null : (
        <Line
          label={
            <>
              {isBn ? "Nnoɔma Kwa" : "Bonus units"}
              {extra > 0 ? <span className="num"> · {formatTaka(cents(extra * list))}</span> : null}
            </>
          }
          end={full === total}
        >
          <Stepper
            value={String(extra)}
            onChange={setFree}
            name={isBn ? "Nnoɔma Kwa" : "Bonus units"}
            {...(measured ? { by: 0.5, decimals: 3 } : {})}
            max={Math.max(0, r3(left - n))}
          />
        </Line>
      )}
      {full === total ? null : (
        <>
          <Row label={isBn ? "Boɔ Pɔtee Nyinaa" : "Original total"}>{formatTaka(full)}</Row>
          <Row label={full > total ? (isBn ? "Wɔate so" : "Haggled off") : isBn ? "Wɔde aka ho" : "Over the price"}>
            {full > total ? "−" : "+"}
            {formatTaka(cents(Math.abs(full - total)))}
          </Row>
          <Row label={isBn ? "Nea Ɛbɛka Nyinaa" : "Final total"} sum end>
            {formatTaka(total)}
          </Row>
        </>
      )}
    </PlainSheet>
  );
}

export default function POS({ lang, setScreen, onBack }: POSProps) {
  const {
    products: shelf, resellProducts, customers, completeSale, setCurrentInvoice, addCustomer, can, settings, addOnSets, heldCarts, holdCart, dropHeldCart, tNum, formatTaka,
  } = useApp();
  const isBn = lang === "bn";
  // The shop's own goods, and the wholesale ones it put in "My store"
  const products = useMemo(() => itemsToSell(shelf, resellProducts), [shelf, resellProducts]);

  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  // A cart that was left open goes on where it was
  const [kept] = useState(() => readCart(products, customers));
  const [cart, setCart] = useState<CartItem[]>(kept?.lines ?? []);
  const [selectedCustomer, setSelectedCustomer] = useState(kept?.customer ?? WALK_IN);
  const [customerPhone, setCustomerPhone] = useState(kept?.customerPhone ?? "");
  const [discount, setDiscount] = useState<number>(kept?.discount ?? 0);
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "bkash" | "nagad" | "rocket" | "card" | "due">(kept?.paymentMethod ?? "cash");
  const [cashGiven, setCashGiven] = useState<string>(kept?.cashGiven ?? "");
  const open = { lines: cart, customer: selectedCustomer, customerPhone, discount, paymentMethod, cashGiven };
  useEffect(() => keepCart(open), [cart, selectedCustomer, customerPhone, discount, paymentMethod, cashGiven]);
  /** The customer pays a part with their points. */
  const [usePoints, setUsePoints] = useState(false);

  // Popups
  const [adding, setAdding] = useState(false);
  const [picking, setPicking] = useState(false);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  /** A scanned code that no item has, while that item is put on the list. */
  const [newCode, setNewCode] = useState<string | null>(null);
  /** The item last put on the list from here. */
  const [justListed, setJustListed] = useState<number | null>(null);
  const [done, setDone] = useState<Sale | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [heldOpen, setHeldOpen] = useState(false);
  /** The item its price and amount are asked of, and which of its lines when it was opened from the cart. */
  const [asked, setAsked] = useState<{ id: number; key?: string } | null>(null);
  const item = products.find(p => p.id === asked?.id);
  const line = asked?.key === undefined ? undefined : cart.find(i => lineKey(i) === asked.key);

  // New customer
  const [newCustName, setNewCustName] = useState("");
  const [newCustPhone, setNewCustPhone] = useState("");

  // An item taken off the list again with Undo leaves the cart as well
  useEffect(() => {
    if (justListed === null || products.some(p => p.id === justListed)) return;
    setCart(prev => prev.filter(i => i.id !== justListed));
    setJustListed(null);
  }, [justListed, products]);

  // Nothing left in it: the cart closes, and does not open by itself with the next item
  useEffect(() => {
    if (!cart.length) setMobileCartOpen(false);
  }, [cart.length]);

  const categories = ["All", ...Array.from(new Set(products.map(p => p.category)))];

  const found = products.filter(p => {
    const cleanName = cleanProductName(p.name).toLowerCase();
    const cleanNameBn = cleanProductNameBn(p.nameBn);
    const searchLower = search.toLowerCase();
    const matchesSearch =
      p.name.toLowerCase().includes(searchLower) ||
      cleanName.includes(searchLower) ||
      p.nameBn.includes(search) ||
      cleanNameBn.includes(search) ||
      p.sku.toLowerCase().includes(searchLower);
    return matchesSearch;
  });
  const filteredProducts = found.filter(p => selectedCategory === "All" || p.category === selectedCategory);

  /** One item by its barcode or SKU, a pack by the code its scale printed, or a customer by their card. */
  const handleScan = (code: string): { ok: boolean; text: string; unknown?: boolean } => {
    const match = matchBarcode(code, products);
    const weighed = match ? null : readScaleCode(code);
    const p = match?.product ?? (weighed ? products.find(x => scaleNumber(x.scaleNo || "") === weighed.item) : undefined);
    if (!p) {
      const who = customerByCard(code, customers);
      if (who) chooseCustomer(who.name, who.phone);
      return who ? { ok: true, text: who.name } : { ok: false, unknown: !weighed, text: `${isBn ? "Yɛanhu" : "Not found"} ${code}` };
    }
    const name = isBn ? cleanProductNameBn(p.nameBn) : cleanProductName(p.name);
    if (leftToSell(p) <= 0) return { ok: false, text: `${isBn ? "Akorae asa" : "Out of stock"}: ${name}` };
    const more = weighed ? inUnit(weighed.grams, p.unit) : 1;
    if (r3(inCart(cart, p.id) + more) > leftToSell(p)) return { ok: false, text: `${isBn ? "Akorae nyinaa" : "Stock limit"}: ${name}` };
    const known = cart.find(i => lineKey(i) === String(p.id));
    addToCart(p, more);
    return { ok: true, text: known || weighed ? `${name} × ${tNum(r3((known?.qty || 0) + more))}` : name };
  };

  // Tapping an item asks its price and amount. One with add-ons may be wanted again with others, so it starts a new line
  const openItem = (product: Product, key?: string) => {
    const plainLine = cart.find(i => i.id === product.id);
    const fresh = !plainLine || setsOf(product, addOnSets).length > 0;
    if (leftToSell(product) <= 0 || (key === undefined && fresh && r3(leftToSell(product) - inCart(cart, product.id)) <= 0)) {
      toast({
        type: "error",
        lead: cleanProductName(product.name),
        title: leftToSell(product) > 0 ? (isBn ? "nyinaa wɔ kɛntɛn no mu" : "is all in the cart") : isBn ? "asa" : "is out of stock",
      });
      return;
    }
    setAsked({ id: product.id, key: key ?? (fresh ? undefined : lineKey(plainLine)) });
  };

  const saveLine = (now: CartItem) => {
    const was = line && lineKey(line);
    const key = lineKey(now);
    // With the same add-ons as another line it is one line with that
    const twin = was === key ? undefined : cart.find(i => lineKey(i) === key);
    const saved = twin
      ? { ...now, qty: r3(twin.qty + now.qty), freeQty: r3((twin.freeQty || 0) + (now.freeQty || 0)), discount: cents(Math.max(0, (now.originalPrice ?? now.price) - now.price) * (twin.qty + now.qty)) }
      : now;
    const place = was ?? (twin ? key : undefined);
    setCart(prev => (place === undefined ? [...prev, saved] : prev.flatMap(i => (lineKey(i) === place ? [saved] : lineKey(i) === key ? [] : [i]))));
    setAsked(null);
    toast({ type: "success", lead: isBn ? now.nameBn : now.name, title: was ? (isBn ? "asesa" : "updated") : isBn ? "wɔ kɛntɛn no mu" : "added" });
  };

  const removeLine = (line: CartItem) => {
    const before = cart;
    setCart(before.filter(i => lineKey(i) !== lineKey(line)));
    setAsked(null);
    toast({
      type: "info",
      lead: isBn ? line.nameBn : line.name,
      title: isBn ? "afi hɔ" : "removed",
      undo: () => setCart(before),
      undone: "Put back",
    });
  };

  /** One more of a scanned item, or so much more of what was weighed. */
  const addToCart = (product: Product, more = 1) =>
    setCart(prev =>
      prev.some(i => lineKey(i) === String(product.id))
        ? prev.map(i =>
            lineKey(i) === String(product.id) ? { ...i, qty: r3(i.qty + more), discount: cents(Math.max(0, (i.originalPrice ?? i.price) - i.price) * (i.qty + more)) } : i
          )
        : [
            ...prev,
            {
              id: product.id,
              name: cleanProductName(product.name),
              nameBn: cleanProductNameBn(product.nameBn),
              originalPrice: product.sellPrice,
              price: product.sellPrice,
              buyPrice: product.buyPrice,
              qty: more,
              discount: 0,
              image: product.image,
            },
          ]
    );

  // Math Flow Calculations:
  // predictedSubtotal = original price * amount/quantity
  // subtotal = total sell in bargain (bargaining price * amount/quantity)
  // bargainSavings = predicted sell total - total sell in bargain
  const predictedSubtotal = cents(cart.reduce((sum, item) => sum + (item.originalPrice ?? item.price) * item.qty, 0));
  const subtotal = cents(cart.reduce((sum, item) => sum + item.price * item.qty, 0));
  const totalNonCashDiscountValue = cart.reduce((sum, item) => sum + (item.freeQty || 0) * (item.freeItemValue || item.originalPrice || item.price), 0);
  const totalFreeUnits = cart.reduce((sum, item) => sum + (item.freeQty || 0), 0);
  const bargainSavings = cents(Math.max(0, predictedSubtotal - subtotal));
  const bargainExtra = cents(Math.max(0, subtotal - predictedSubtotal));
  const buyer = selectedCustomer === WALK_IN ? undefined : customers.find(c => c.name === selectedCustomer);
  const toPay = cents(Math.max(0, subtotal - discount));
  const pointsThere = settings.pointsPct ? pointsToUse(buyer, toPay) : 0;
  const pointsUsed = usePoints ? pointsThere : 0;
  const grandTotal = cents(toPay - pointsUsed);
  // What the goods had cost and this sale does not bring back, on one line or on the bill as a whole
  const under = priceCuts({ items: cart, discount }).underCost;
  const cashNum = Math.max(0, parseFloat(cashGiven) || 0);
  const change = paymentMethod === "cash" && cashNum >= grandTotal ? cents(cashNum - grandTotal) : 0;
  const isDue = paymentMethod === "due";
  // Less cash than the total: the rest is owed
  const isShort = paymentMethod === "cash" && cashGiven !== "" && cashNum < grandTotal;
  const owed = isDue ? grandTotal : isShort ? Math.round((grandTotal - cashNum) * 100) / 100 : 0;

  const chooseCustomer = (name: string, phone = "") => {
    setSelectedCustomer(name);
    setCustomerPhone(phone);
    setUsePoints(false);
  };

  const clearCart = () => {
    setCart([]);
    setDiscount(0);
    setCashGiven("");
    chooseCustomer(WALK_IN);
    setPaymentMethod("cash");
    setMobileCartOpen(false);
  };

  // ---------- Carts put aside ----------
  const hold = () => {
    holdCart(open);
    clearCart();
    toast({ type: "success", title: isBn ? "Kɛntɛn no retwɛn" : "Cart on hold" });
  };
  const openHeld = (held: HeldCart) => {
    const back = cartNow(held.cart, products, customers);
    if (!back) {
      toast({ type: "warning", title: isBn ? "Akorae asa" : "All of it is out of stock" });
      return;
    }
    // The cart that is open waits in its place
    if (cart.length) holdCart(open);
    dropHeldCart(held.id, true);
    setCart(back.lines);
    setDiscount(back.discount);
    setCashGiven(back.cashGiven);
    chooseCustomer(back.customer, back.customerPhone);
    setPaymentMethod(back.paymentMethod);
    setHeldOpen(false);
    setMobileCartOpen(true);
    if (back.lines.length < held.cart.lines.length) toast({ type: "warning", title: isBn ? "Ebi asa" : "Some items are out of stock" });
  };

  const newCustomer = (name = "") => {
    setNewCustName(name);
    setNewCustPhone("");
    setPicking(false);
    setAdding(true);
  };

  const saveCustomer = () => {
    const name = newCustName.trim();
    const phone = newCustPhone.trim();
    if (!name || !phoneFits(phone, isBn, true)) return;
    // Sales find their customer by name, so no two may share one
    if (customers.some(c => c.name.toLowerCase() === name.toLowerCase())) {
      toast({ type: "warning", lead: name, title: isBn ? "wɔ hɔ dada" : "is already listed" });
      return;
    }
    addCustomer({ name, nameBn: name, phone, due: 0, status: "new" });
    chooseCustomer(name, phone);
    setAdding(false);
  };

  const handleCheckout = () => {
    if (cart.length === 0) return;

    // Nobody can be asked for money later without a name
    if (owed > 0 && selectedCustomer === WALK_IN) {
      toast({ type: "warning", title: isBn ? `Paw deɛ ɔde ka ${formatTaka(owed)}` : `Choose who owes ${formatTaka(owed)}` });
      return;
    }
    if (under > 0.004 && !can("prices")) {
      toast({ type: "warning", title: isBn ? "Ɛba tɔ boɔ ase. Bisa owura no" : "Below cost. Ask the owner" });
      return;
    }

    const saleItems = cart.map(item => ({
      productId: item.id,
      name: item.name,
      nameBn: item.nameBn,
      qty: item.qty,
      price: item.price,
      originalPrice: item.originalPrice ?? item.price,
      buyPrice: item.buyPrice,
      // Haggled reduction for this line (list price − agreed price) × qty
      discount: Math.max(0, ((item.originalPrice ?? item.price) - item.price) * item.qty),
      freeQty: item.freeQty || 0,
      freeItemValue: item.freeItemValue || item.originalPrice || item.price,
      ...(item.addOns?.length ? { note: addOnsText(item.addOns) } : {}),
    }));

    const sale = completeSale({
      customer: selectedCustomer,
      customerPhone,
      items: saleItems,
      subtotal,
      // Points are a part of the price the shop lets go
      discount: cents(discount + pointsUsed),
      cashDiscount: cents(discount + pointsUsed),
      pointsUsed: pointsUsed || undefined,
      nonCashDiscount: totalNonCashDiscountValue,
      priceReduction: bargainSavings,
      vat: 0,
      grandTotal,
      paid: Math.round((grandTotal - owed) * 100) / 100,
      due: owed,
      // No cash at all is a sale on credit
      paymentMethod: owed >= grandTotal && owed > 0 ? "due" : paymentMethod,
      cashGiven: paymentMethod === "cash" && cashNum > 0 ? cashNum : grandTotal,
      change,
    }, { quiet: true });

    setDone(sale);
    clearCart();
  };

  // What was weighed counts as one
  const count = cart.reduce((sum, i) => sum + (Number.isInteger(i.qty) ? i.qty : 1), 0);

  // The screen turned to the customer, when the shop has one
  useEffect(() => {
    showCustomer({
      shop: settings.shopName,
      lang,
      lines: cart.map(i => ({ name: `${cleanProductName(i.name)}${i.addOns?.length ? ` · ${addOnsText(i.addOns)}` : ""}`, qty: `${tNum(i.qty)} ×`, amount: formatTaka(cents(i.price * i.qty)) })),
      total: formatTaka(done && !cart.length ? done.grandTotal : grandTotal),
      saved: cents(predictedSubtotal - grandTotal) > 0 ? formatTaka(cents(predictedSubtotal - grandTotal)) : undefined,
      done: done && !cart.length ? { paid: done.paid > 0 ? formatTaka(done.paid) : undefined, change: done.change ? formatTaka(done.change) : undefined } : undefined,
    });
  }, [cart, grandTotal, done, settings.shopName, lang]);

  const clearSearch = search ? (
    <button
      type="button"
      onClick={() => setSearch("")}
      aria-label={isBn ? "Pepa" : "Clear search"}
      className="absolute right-0 inset-y-0 w-10 flex items-center justify-center text-ink/55 cursor-pointer"
    >
      <X size={16} />
    </button>
  ) : null;

  const lines = cart.map(i => (
    <ListRow
      key={lineKey(i)}
      tight
      pic={<Thumb src={i.image} />}
      name={isBn ? cleanProductNameBn(i.nameBn) : cleanProductName(i.name)}
      sub={`${tNum(i.qty)} × ${formatTaka(i.price)}${i.freeQty ? ` · +${tNum(i.freeQty)} ${isBn ? "kwa" : "free"}` : ""}${i.addOns?.length ? ` · ${addOnsText(i.addOns)}` : ""}`}
      value={formatTaka(cents(i.price * i.qty))}
      onClick={() => {
        const p = products.find(x => x.id === i.id);
        if (p) openItem(p, lineKey(i));
      }}
    />
  ));

  const customerLine = (
    <>
      <div className="flex items-center border-b border-nv-100">
        <button type="button" onClick={() => setPicking(true)} className="flex-1 min-w-0 h-[52px] flex items-center justify-between gap-4 text-[15px] text-ink text-left cursor-pointer">
          <span className="text-ink/55 flex-shrink-0">{isBn ? "Otɔfoɔ" : "Customer"}</span>
          <span className="flex items-center gap-1.5 min-w-0">
            <span className="truncate">{selectedCustomer}</span>
            <ChevronRight size={16} strokeWidth={1.8} className="text-ink/35 flex-shrink-0" aria-hidden />
          </span>
        </button>
        <button
          type="button"
          onClick={() => newCustomer()}
          aria-label={isBn ? "Otɔfoɔ foforɔ" : "New customer"}
          className="w-11 h-11 -mr-3 flex items-center justify-center text-em-700 flex-shrink-0 cursor-pointer"
        >
          <Plus size={20} strokeWidth={1.8} />
        </button>
      </div>
      {buyer?.note ? <p className="py-2.5 border-b border-nv-100 text-[13px] leading-[18px] text-ink/55 whitespace-pre-line">{buyer.note}</p> : null}
    </>
  );

  // One line at its own price adds up by itself
  const sums = (
    <>
      {cart.length > 1 || bargainSavings || bargainExtra ? <Row label={isBn ? "Nyinaa Nketewa" : "Subtotal"}>{formatTaka(predictedSubtotal)}</Row> : null}
      {bargainSavings > 0 ? <Row label={isBn ? "Wɔate so" : "Haggled off"}>−{formatTaka(bargainSavings)}</Row> : null}
      {bargainExtra > 0 ? <Row label={isBn ? "Wɔde aka ho" : "Over the price"}>+{formatTaka(bargainExtra)}</Row> : null}
      {totalNonCashDiscountValue > 0 ? (
        <Row label={`${isBn ? "Nneɛma kwa" : "Free extras"} (${tNum(totalFreeUnits)}) · ${isBn ? "ɛnka ka no ho" : "not charged"}`}>{formatTaka(cents(totalNonCashDiscountValue))}</Row>
      ) : null}
      <NumberLine
        label={`${isBn ? "Sika teɛ" : "Cash discount"}${discount > 0 && subtotal > 0 ? ` · ${((discount / subtotal) * 100).toFixed(1)}%` : ""}`}
        money
        value={discount}
        onChange={n => setDiscount(Math.min(subtotal, n))}
      />
      {pointsThere > 0 ? (
        <Tap
          tick
          on={usePoints}
          onClick={() => setUsePoints(!usePoints)}
          label={isBn ? "Fa points tua" : "Use points"}
          note={tNum(buyer!.points!)}
          value={`−${formatTaka(pointsThere)}`}
        />
      ) : null}
      {under > 0.004 && can("prices") ? <Row label={isBn ? "Tɔ boɔ ase" : "Below cost"}>{formatTaka(under)}</Row> : null}
    </>
  );

  const paying = (
    <>
      <Part>{isBn ? "Akatua" : "Payment"}</Part>
      <Icons
        items={paymentMethods.map(m => ({ id: m.id, label: isBn ? m.labelBn : m.label, icon: m.icon }))}
        value={paymentMethod}
        onPick={id => setPaymentMethod(id as typeof paymentMethod)}
      />
      {paymentMethod === "cash" ? (
        <>
          <Field
            label={isBn ? "Sika a wɔagye" : "Cash received"}
            money
            value={cashGiven}
            onChange={setCashGiven}
            placeholder={withCommas(rawAmount(grandTotal)) || "0"}
            end={!change && !isShort}
          />
          {change > 0 || isShort ? (
            <Row label={isShort ? (isBn ? "Aka" : "Left to pay") : isBn ? "Nsesaeɛ" : "Change"} sum end>
              {formatTaka(isShort ? owed : change)}
            </Row>
          ) : null}
        </>
      ) : null}
    </>
  );

  const totalLine = (
    <Row label={isBn ? "Ne Nyinaa" : "Total"} sum end>
      {formatTaka(grandTotal)}
    </Row>
  );
  const finish = (
    <div className="flex gap-2.5">
      <button type="button" onClick={hold} disabled={!cart.length} className={`${plain.side} disabled:opacity-40 disabled:cursor-not-allowed`}>
        {isBn ? "Twɛn" : "Hold"}
      </button>
      <button type="button" onClick={handleCheckout} disabled={!cart.length} className={`${mainButton} flex-1`}>
        {isBn ? "Wie tɔn no" : "Complete sale"}
      </button>
    </div>
  );
  /** Beside the scan button, while carts are waiting. */
  const heldButton = heldCarts.length ? (
    <button
      onClick={() => {
        clearToast();
        setHeldOpen(true);
      }}
      className="flex-shrink-0 h-10 px-3 bg-nv-100 hover:bg-nv-200 text-ink rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-fast cursor-pointer"
      aria-label={`${isBn ? "Kɛntɛn a ɛretwɛn" : "On hold"}: ${heldCarts.length}`}
      title={isBn ? "Kɛntɛn a ɛretwɛn" : "On hold"}
    >
      <Pause size={18} />
      <span className="num">{tNum(heldCarts.length)}</span>
    </button>
  ) : null;

  return (
    <div className="p-2.5 sm:p-6 pb-0 lg:pb-8 flex flex-col lg:flex-row gap-2 sm:gap-5 h-full lg:h-[calc(100vh-4.5rem)] overflow-hidden">
      {/* Mobile Top Header: Back Arrow + Search + Barcode Scanner */}
      <div className="lg:hidden flex items-center gap-2">
        {onBack && (
          <button
            onClick={onBack}
            aria-label={isBn ? "San Kɔ Akyi" : "Go back"}
            className="flex-shrink-0 w-10 h-10 rounded-full bg-nv-100 flex items-center justify-center text-ink active:bg-nv-200 cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
        )}
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={heldCarts.length ? (isBn ? "Hwehwɛ" : "Search") : isBn ? "Hwehwɛ nnoɔma" : "Search products"}
            className="w-full h-10 pl-9 pr-10 text-xs bg-white border border-nv-200 rounded-xl focus:border-em-500 focus:outline-none shadow-2xs transition-fast"
          />
          {clearSearch}
        </div>
        <button
          onClick={() => setShowBarcodeScanner(true)}
          className="flex-shrink-0 h-10 px-3 bg-nv-100 hover:bg-nv-200 text-ink rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-fast cursor-pointer"
          title="Scan Barcode"
        >
          <Barcode size={18} />
          <span className="hidden sm:inline">{isBn ? "Scan" : "Scan"}</span>
        </button>
        {heldButton}
      </div>

      {/* LEFT COLUMN: Catalog & Products Grid */}
      <div className="flex-1 flex flex-col min-w-0 bg-transparent lg:bg-white lg:rounded-3xl shadow-none lg:shadow-sm border-0 lg:border lg:border-nv-200 p-0 lg:p-5 overflow-hidden">
        {/* Search, Scanner & Header (Desktop Only) */}
        <div className="hidden lg:flex items-center gap-2 mb-3">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={isBn ? "Hwehwɛ nnoɔma" : "Search products"}
              className="w-full pl-10 pr-10 py-2 sm:py-2.5 text-xs sm:text-sm bg-nv-50 border border-nv-200 rounded-xl focus:border-em-500 transition-fast"
            />
            {clearSearch}
          </div>
          <button
            onClick={() => setShowBarcodeScanner(true)}
            className="flex items-center gap-1.5 px-3 py-2 sm:py-2.5 bg-nv-100 hover:bg-nv-200 text-ink rounded-xl text-xs sm:text-sm font-semibold transition-fast"
            title="Scan Barcode"
          >
            <Barcode size={18} />
            <span className="hidden sm:inline">{isBn ? "Scan" : "Scan"}</span>
          </button>
          {heldButton}
        </div>

        {/* Category Pills */}
        <div className="flex gap-1.5 overflow-x-auto pb-1 lg:pb-2 mb-2 sm:mb-3 -mx-2.5 px-2.5 lg:mx-0 lg:px-0" style={{ scrollbarWidth: "none" }}>
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`flex-shrink-0 px-3.5 py-2 lg:px-3 lg:py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-fast cursor-pointer
                ${
                  selectedCategory === cat
                    ? "bg-em-700 text-white shadow-2xs"
                    : "bg-white lg:bg-nv-50 hover:bg-nv-100 text-ink border border-nv-200 lg:border-transparent"
                }`}
            >
              {cat === "All" && isBn ? "Nyinaa Nnoɔma" : cat}
            </button>
          ))}
        </div>

        {/* Products Grid */}
        <div className={`flex-1 overflow-y-auto pr-1 ${cart.length > 0 ? "pb-24 lg:pb-2" : "pb-2"}`}>
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3.5">
            {filteredProducts.map(p => {
              const wanted = r3(cart.reduce((sum, c) => sum + (c.id === p.id ? c.qty : 0), 0));
              const isService = p.type === "service";
              const isOutOfStock = leftToSell(p) <= 0;

              return (
                <button
                  key={p.id}
                  onClick={() => openItem(p)}
                  disabled={isOutOfStock}
                  className={`
                    relative p-3 sm:p-3.5 rounded-2xl sm:rounded-3xl border text-left flex flex-col justify-between transition-all group cursor-pointer
                    ${isOutOfStock ? "opacity-50 cursor-not-allowed bg-nv-50 border-nv-200" : "bg-white hover:border-em-500 hover:shadow-md border-nv-200"}
                    ${wanted ? "ring-2 ring-em-500 border-em-500 bg-em-50/15" : ""}
                  `}
                >
                  {wanted > 0 && (
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 bg-em-700 text-white font-bold rounded-full text-xs flex items-center justify-center shadow-xs z-10">
                      {tNum(wanted)}
                    </span>
                  )}

                  <div className="w-full">
                    {/* Image Area - Much bigger photo size + flowchart photoclick visual hint */}
                    <div className="w-full h-36 sm:h-44 flex items-center justify-center mb-2 bg-white rounded-xl overflow-hidden p-1 relative">
                      {p.image?.startsWith("/") || p.image?.startsWith("http") || p.image?.startsWith("data:") ? (
                        <img
                          src={p.image}
                          alt={p.name}
                          className="w-full h-full object-contain max-h-40 group-hover:scale-105 transition-transform"
                          loading="lazy"
                        />
                      ) : (
                        <span className="text-7xl sm:text-8xl select-none leading-none group-hover:scale-110 transition-transform filter drop-shadow-sm">
                          {p.image || "📦"}
                        </span>
                      )}
                      {/* Flowchart photoclick tag */}
                      <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 bg-ink/80 backdrop-blur-xs text-white text-[10px] font-semibold rounded-lg flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none shadow-xs">
                        <Tag size={10} />
                        <span>{isBn ? "Bargain / Tɔn" : "Bargain / Sell"}</span>
                      </span>
                    </div>

                    {/* Product Name - Smaller size as requested */}
                    <h4 className="font-bold text-xs sm:text-[13px] text-ink line-clamp-1 leading-snug">
                      {isBn ? cleanProductNameBn(p.nameBn) : cleanProductName(p.name)}
                    </h4>
                  </div>

                  {/* Price & Stock Section */}
                  <div className="w-full flex items-center justify-between mt-2 pt-2 border-t border-nv-100">
                    <span className="num font-bold text-ink text-xs sm:text-[13px]">
                      {formatTaka(p.sellPrice)}
                    </span>
                    <span className={`text-[11px] sm:text-xs font-semibold ${isOutOfStock ? "text-red-500 font-bold" : !isService && p.stock <= p.min ? "text-amber-600 font-bold" : "text-nv-600"}`}>
                      {isService ? (isBn ? "Adwuma" : "Service") : isOutOfStock ? (isBn ? "Akorae Asa" : "Stock 0") : `${tNum(Math.round(p.stock * 10) / 10)} ${isBn ? "aka" : "left"}`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
          {filteredProducts.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-5 py-16 text-center text-[15px] text-ink/55">
              <p>
                {found.length || !products.length
                  ? isBn ? "Nnoɔma biara nni hɔ" : found.length ? `Nothing in ${selectedCategory}` : "No products yet"
                  : isBn ? `Yɛanhu “${search.trim()}”` : `“${search.trim()}” not found`}
              </p>
              {found.length ? (
                <button type="button" onClick={() => setSelectedCategory("All")} className={`${greenLink} h-9 px-3`}>
                  {isBn ? "Hwɛ nyinaa mu" : "Look in all"}
                </button>
              ) : !products.length && can("stock") ? (
                <button type="button" onClick={() => setScreen?.("addproduct")} className={`${greenLink} h-9 px-3`}>
                  {isBn ? "Fa adeɛ ka ho" : "Add product"}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* RIGHT COLUMN: the cart, on a computer */}
      <div className="hidden lg:flex w-96 flex-col bg-white rounded-3xl shadow-sm border border-nv-200 px-5 pt-2 pb-5 overflow-y-auto max-h-full">
        {customerLine}
        <div className="flex-1 overflow-y-auto min-h-[120px]">
          {cart.length ? lines : <p className="py-14 text-center text-sm text-ink/55">{isBn ? "Nnoɔma biara nni kɛntɛn mu" : "No items in cart"}</p>}
        </div>
        <div className="flex-shrink-0">
          {sums}
          {totalLine}
          {paying}
          <div className="pt-4">{finish}</div>
        </div>
      </div>

      {/* MOBILE FLOATING BOTTOM CART PILL */}
      {cart.length > 0 && !mobileCartOpen && (
        <div className="lg:hidden fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-40 animate-in slide-in-from-bottom">
          <button
            onClick={() => {
              clearToast();
              setMobileCartOpen(true);
            }}
            className="w-full py-3 px-4 bg-em-700 hover:bg-em-800 active:bg-em-900 text-white rounded-2xl font-bold text-sm shadow-xl flex items-center justify-between transition-transform active:scale-[0.99] cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-full bg-white/25 flex items-center justify-center text-xs font-bold">
                {tNum(count)}
              </span>
              <span className="font-bold">{isBn ? "Hwɛ Kɛntɛn No Mu" : "View Cart"}</span>
            </div>
            <div className="num font-extrabold text-base">{formatTaka(grandTotal)}</div>
          </button>
        </div>
      )}

      {/* The cart, on a phone. What is opened from it takes its place, and goes back to it */}
      <PlainSheet
        open={mobileCartOpen && !item && !picking && !adding}
        isBn={isBn}
        page="cart"
        onClose={() => setMobileCartOpen(false)}
        title={
          <>
            {isBn ? "Ntɔdeɛ Kɛntɛn" : "Order cart"}
            <span className="num ml-2 text-[13px] font-normal text-ink/55">
              {tNum(count)} {isBn ? "nnoɔma" : count === 1 ? "item" : "items"}
            </span>
          </>
        }
        footer={
          <div>
            {totalLine}
            <div className="pt-3">{finish}</div>
          </div>
        }
      >
        {lines}
        {customerLine}
        {sums}
        {paying}
      </PlainSheet>

      {item ? (
        <TillItem
          key={`${item.id}-${asked?.key ?? "new"}`}
          item={item}
          line={line}
          others={inCart(cart, item.id, line && lineKey(line))}
          sets={setsOf(item, addOnSets)}
          isBn={isBn}
          onBack={mobileCartOpen ? () => setAsked(null) : undefined}
          onClose={() => {
            setAsked(null);
            setMobileCartOpen(false);
          }}
          onSave={saveLine}
          onRemove={() => line && removeLine(line)}
        />
      ) : null}

      {heldOpen ? <HeldCarts isBn={isBn} onOpen={openHeld} onClose={() => setHeldOpen(false)} /> : null}

      {picking ? (
        <PlainSheet
          isBn={isBn}
          title=""
          depth={mobileCartOpen ? 1 : 0}
          onClose={() => setPicking(false)}
          onPickClose={() => setPicking(false)}
          list={{
            title: isBn ? "Otɔfoɔ" : "Customer",
            // Somebody without a name comes first
            items: [
              { id: "", label: WALK_IN },
              ...customers
                .filter(c => c.name !== WALK_IN)
                .map(c => ({ id: String(c.id), label: isBn ? c.nameBn || c.name : c.name, note: c.due > 0 ? `${isBn ? "Ɔde" : "Owes"} ${formatTaka(c.due)}` : undefined })),
            ],
            value: String(customers.find(c => c.name === selectedCustomer && c.name !== WALK_IN)?.id ?? ""),
            onPick: id => {
              const c = customers.find(x => String(x.id) === id);
              chooseCustomer(c?.name || WALK_IN, c?.phone);
              setPicking(false);
            },
            onNew: newCustomer,
          }}
        />
      ) : null}

      <PlainSheet
        open={adding}
        isBn={isBn}
        title={isBn ? "Otɔfoɔ foforɔ" : "New customer"}
        onBack={mobileCartOpen ? () => setAdding(false) : undefined}
        onClose={() => {
          setAdding(false);
          setMobileCartOpen(false);
        }}
        footer={
          <button type="button" onClick={saveCustomer} disabled={!newCustName.trim()} className={mainButton}>
            {isBn ? "Kora" : "Save customer"}
          </button>
        }
      >
        <Field label={isBn ? "Din" : "Name"} value={newCustName} onChange={setNewCustName} placeholder="Kwame Mensah" autoFocus={!newCustName} />
        <Field label={isBn ? "Fon" : "Phone"} type="tel" value={newCustPhone} onChange={setNewCustPhone} placeholder="024 412 3456" autoFocus={!!newCustName} end />
      </PlainSheet>

      {/* The sale is made */}
      {done ? (
        <PlainSheet
          isBn={isBn}
          title={isBn ? "Tɔn no awie" : "Sale completed"}
          onClose={() => setDone(null)}
          footer={
            <button type="button" onClick={() => setDone(null)} className={mainButton}>
              {isBn ? "Tɔn foforɔ" : "Next sale"}
            </button>
          }
        >
          <Hero label={tNum(done.invoiceNo)}>{formatTaka(done.grandTotal)}</Hero>
          {done.change ? (
            <Row label={isBn ? "Nsesaeɛ" : "Change"} sum>
              {formatTaka(done.change)}
            </Row>
          ) : null}
          {done.pointsEarned ? <Row label="Points">+{tNum(done.pointsEarned)}</Row> : null}
          <Tap
            icon={Printer}
            label={isBn ? "Tintim rasiid" : "Print receipt"}
            go
            end={!can("money")}
            onClick={() => {
              setCurrentInvoice(done);
              setDone(null);
              setScreen?.("invoice");
            }}
          />
          {can("money") ? (
            <Tap
              icon={Wallet}
              label={isBn ? "Bue Sika" : "Open Money"}
              go
              end
              onClick={() => {
                setDone(null);
                setScreen?.("cash");
              }}
            />
          ) : null}
        </PlainSheet>
      ) : null}

      {/* Camera barcode scanner — adds each scanned item to the cart */}
      <BarcodeScanner
        open={showBarcodeScanner}
        lang={lang}
        onClose={() => setShowBarcodeScanner(false)}
        onDetected={handleScan}
        onAdd={
          can("stock")
            ? code => {
                setShowBarcodeScanner(false);
                setNewCode(code);
              }
            : undefined
        }
      />
      {/* The one in hand is there to sell, so there is at least one of it */}
      {newCode === null ? null : (
        <ItemSheet
          isBn={isBn}
          start={{ barcode: newCode, stock: "1" }}
          onAdded={items => {
            if (items.length !== 1 || leftToSell(items[0]) < 1) return;
            addToCart(items[0]);
            setJustListed(items[0].id);
          }}
          onClose={() => {
            setNewCode(null);
            setShowBarcodeScanner(true);
          }}
        />
      )}
    </div>
  );
}
