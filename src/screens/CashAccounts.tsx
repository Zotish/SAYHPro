import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowRightLeft, Calculator, Plus } from "lucide-react";
import { useApp, isReturn, paymentLabel, type Sale } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { useBooks } from "../context/useBooks";
import { usePaidNow } from "../context/usePaidNow";
import { useWhen } from "../context/useWhen";
import DrawerCounts from "../components/DrawerCounts";
import DrawerSheet from "../components/DrawerSheet";
import PlainPage, { BarRow, Legend, ListRow, Split, UTabs, plain } from "../components/PlainPage";
import RingList, { MONEY_PLACES, RingTotal } from "../components/RingList";
import PlainSheet, { Bars, Field, Hero, HeroField, MainButton, Part, Row, Words, greenLink, mainButton, rawAmount } from "../components/SheetKit";
import TapBars from "../components/TapBars";
import TitleBar, { BarAdd } from "../components/TitleBar";
import { shortName } from "../utils/avatar";
import { monthRange, priceCuts, recordTime, startOfDay } from "../utils/erpCalculations";
import { buildCashFlow, moneyInAndOut } from "../utils/financialStatements";
import { returnMarks, returnWord } from "../utils/returns";

interface CashAccountsProps {
  lang: "en" | "bn";
  onBack?: () => void;
  setScreen?: (screen: string) => void;
}

const incomeCategories = [
  { id: "Sales", label: "Sale", labelBn: "Nnoɔma Tɔn" },
  { id: "Service", label: "Service fee", labelBn: "Adwuma ka" },
  { id: "Commission", label: "Commission", labelBn: "Kɔmihyɛn" },
  { id: "Delivery", label: "Delivery", labelBn: "Delivery" },
  { id: "Scrap", label: "Scrap sale", labelBn: "Nnoɔma dedaw" },
  { id: "Other", label: "Other", labelBn: "Foforɔ" },
];

/** Lines of a list before the rest fold behind "See all". */
const FIRST_LINES = 30;

export default function CashAccounts({ lang, setScreen }: CashAccountsProps) {
  const { accounts, transactions, sales, setCurrentInvoice, addCashDeposit, transferCash, can, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [sheet, setSheet] = useState<"income" | "add" | "transfer" | "count" | null>(null);
  const [saleId, setSaleId] = useKept<string | null>("money.sale", null);
  const paidNow = usePaidNow();
  const chosen = sales.find(s => s.id === saleId);
  const selectedSale = chosen ? paidNow(chosen) : null;
  const marks = useMemo(() => returnMarks(sales), [sales]);
  const [activeTab, setActiveTab] = useKept<"income" | "all" | "drawer">("money.tab", "income");
  const [showAll, setShowAll] = useKept("money.all", false);

  // Shared form state (each sheet resets what it uses when it opens)
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [accountId, setAccountId] = useState(accounts[0]?.id || "cash");
  // Add money: the owner's own money, or a loan (the two are booked differently)
  const [depositSource, setDepositSource] = useState<"capital" | "loan">("capital");
  const [fromId, setFromId] = useState(accounts[0]?.id || "cash");
  const [toId, setToId] = useState(accounts[1]?.id || "bank");

  const amountNum = Math.max(0, Number(amount) || 0);
  const nameOf = (a: { name: string; nameBn: string }) => (isBn ? shortName(a.nameBn) : a.name);
  const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);
  /** Lines of older versions name an account by its id, or by half its name. */
  const accountText = (kept: string) =>
    kept
      .split(" → ")
      .map(word => {
        const w = word.trim().toLowerCase();
        const acc = accounts.find(a => a.id.toLowerCase() === w || a.name.toLowerCase() === w);
        return acc ? nameOf(acc) : word;
      })
      .join(" → ");
  const when = useWhen(isBn);

  // Money that came in and went out, counted as in the cash flow statement: moving it between accounts is neither
  const books = useBooks();
  const month = useMemo(() => moneyInAndOut(buildCashFlow(books, monthRange())), [books]);
  const monthName = new Date().toLocaleDateString("en-US", { month: "short" });
  const flowData = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 7 }, (_, i) => {
      const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i);
      const start = day.getTime();
      const moved = moneyInAndOut(buildCashFlow(books, { start, end: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 5 + i).getTime() }));
      return {
        start,
        day: i === 6 ? (isBn ? "Ɛnnɛ" : "Today") : day.toLocaleDateString("en-US", { weekday: "short" }),
        in: Math.round(moved.in),
        out: Math.round(moved.out),
      };
    });
  }, [books, isBn]);
  const weekIn = flowData.reduce((s, d) => s + d.in, 0);
  const weekOut = flowData.reduce((s, d) => s + d.out, 0);
  const net = weekIn - weekOut;
  const words = { in: isBn ? "Aba" : "In", out: isBn ? "Afiri" : "Out" };

  const openSheet = (kind: "income" | "add" | "transfer", preset?: { accountId?: string }) => {
    setAmount("");
    setNote("");
    setDepositSource("capital");
    setAccountId(preset?.accountId || accounts[0]?.id || "cash");
    if (kind === "transfer") {
      const from = preset?.accountId || accounts[0]?.id || "cash";
      setFromId(from);
      setToId(accounts.find(a => a.id !== from)?.id || from);
    }
    setSheet(kind);
  };

  const saveDeposit = () => {
    if (amountNum <= 0) return;
    addCashDeposit(accountId, amountNum, note.trim(), depositSource);
    setSheet(null);
  };
  const fromAcc = accounts.find(a => a.id === fromId);
  const transferError =
    fromId === toId
      ? isBn ? "Paw akawnt foforɔ" : "Pick two different accounts"
      : fromAcc && amountNum > fromAcc.balance
      ? `${isBn ? "Sika a ɛwɔ" : "Only"} ${formatTaka(fromAcc.balance)} ${isBn ? "wɔ" : "in"} ${fromAcc.name}`
      : null;
  const saveTransfer = () => {
    if (amountNum <= 0 || transferError) return;
    transferCash(fromId, toId, amountNum, note);
    setSheet(null);
  };

  /** The accounts to choose from: what each holds, and what this would put in it. */
  const accountBars = (value: string, onPick: (id: string) => void, coming = 0, exclude?: string) => (
    <Bars
      format={formatTaka}
      onPick={onPick}
      rows={accounts.filter(a => a.id !== exclude).map(a => ({ id: a.id, label: nameOf(a), value: Math.max(0, a.balance), added: a.id === value ? coming : 0, on: a.id === value }))}
    />
  );
  const save = (text: string, onSave: () => void, wrong?: string | null) => (
    <MainButton isBn={isBn} onClick={onSave} need={amountNum <= 0 ? (isBn ? "Sika dodoɔ" : "Amount") : !!wrong && { say: wrong, at: isBn ? "Sika dodoɔ" : "Amount" }}>
      {text}
      {amountNum > 0 ? ` · ${formatTaka(amountNum)}` : ""}
    </MainButton>
  );

  /** What a sale brought in, and under it what became of the rest. */
  const received = (sale: Sale) => {
    if (isReturn(sale) || marks.has(sale.id)) return { value: isReturn(sale) ? formatTaka(sale.paid) : `+${formatTaka(sale.paid)}`, under: returnWord(marks.get(sale.id), isBn) };
    if (sale.due > 0 && sale.paid <= 0) return { value: formatTaka(sale.grandTotal), under: isBn ? "Bosea" : "On credit" };
    return { value: `+${formatTaka(sale.paid ?? sale.grandTotal)}`, under: sale.due > 0 ? `${isBn ? "Aka" : "Due"} ${formatTaka(sale.due)}` : "" };
  };
  const midnight = startOfDay(new Date()).getTime();
  const lines =
    activeTab === "drawer"
      ? []
      : activeTab === "income"
      ? sales.map(sale => {
          const { value, under } = received(paidNow(sale));
          return (
            <ListRow
              key={sale.id}
              name={sale.customer}
              sub={[recordTime(sale) >= midnight ? "" : sale.date, sale.time, paymentLabel(sale.paymentMethod)].filter(Boolean).join(" · ")}
              value={value}
              valueSub={under}
              onClick={() => setSaleId(sale.id)}
            />
          );
        })
      : transactions.map(tx => (
          <ListRow
            key={tx.id}
            name={isBn ? tx.descBn || tx.desc : tx.desc}
            sub={[accountText(tx.account), when.row(tx), tx.by].filter(Boolean).join(" · ")}
            value={`${tx.type === "in" ? "+" : tx.type === "out" ? "−" : ""}${formatTaka(tx.amount)}`}
          />
        ));

  // Each account in its own place, so that it has the same colour here as on Business Analytics
  const ringOrder = [
    ...MONEY_PLACES.map(id => accounts.find(a => a.id === id)),
    ...accounts.filter(a => !MONEY_PLACES.includes(a.id)),
  ].map(a => (a ? nameOf(a) : ""));

  return (
    <PlainPage
      bar={
        <>
          {can("drawer") && (
            <button onClick={() => setSheet("count")} className={plain.headSide}>
              {isBn ? "Kan sika adaka" : "Count drawer"}
            </button>
          )}
          <button onClick={() => openSheet("add")} className={plain.headSide}>
            {isBn ? "Hyɛ mu" : "Deposit"}
          </button>
          <button onClick={() => openSheet("transfer")} className={plain.headSide}>
            {isBn ? "Mane" : "Transfer"}
          </button>
          <button onClick={() => openSheet("income")} className={plain.headMain}>
            {isBn ? "Sika aba" : "Income"}
          </button>
        </>
      }
    >
      <TitleBar>
        <BarAdd
          items={[
            { icon: ArrowDownLeft, label: isBn ? "Sika aba" : "Income", onClick: () => openSheet("income") },
            { icon: ArrowRightLeft, label: isBn ? "Mane" : "Transfer", onClick: () => openSheet("transfer") },
            { icon: Plus, label: isBn ? "Hyɛ mu" : "Deposit", onClick: () => openSheet("add") },
            ...(can("drawer") ? [{ icon: Calculator, label: isBn ? "Kan sika adaka" : "Count drawer", onClick: () => setSheet("count") }] : []),
          ]}
        />
      </TitleBar>

      <Split
        side={
          <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:gap-x-7 lg:items-start xl:flex xl:items-stretch">
            {/* Where the money sits. Tap an account to put money in it */}
            <div className="min-w-0 flex flex-col gap-5">
              <RingList
                size={124}
                items={accounts.map(a => ({ name: nameOf(a), value: a.balance }))}
                order={ringOrder}
                format={formatTaka}
                otherLabel={isBn ? "Afoforɔ" : "Other"}
                showZero
                onSelect={name => {
                  const acc = accounts.find(a => nameOf(a) === name);
                  if (acc) openSheet("add", { accountId: acc.id });
                }}
              >
                <RingTotal label={isBn ? "Sika nyinaa" : "Balance"}>{formatTaka(totalBalance)}</RingTotal>
              </RingList>
              <div className="flex flex-col gap-3">
                <BarRow label={`${isBn ? "Aba mu" : "Money in"} · ${monthName}`} value={formatTaka(month.in)} share={(month.in / Math.max(1, month.in, month.out)) * 100} />
                <BarRow label={`${isBn ? "Afiri mu" : "Money out"} · ${monthName}`} value={formatTaka(month.out)} share={(month.out / Math.max(1, month.in, month.out)) * 100} light />
              </div>
            </div>

            {/* The last 7 days, real figures */}
            <div className="min-w-0 flex flex-col gap-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className={`num ${plain.label}`}>{isBn ? "Nna 7 sika akɔneaba" : "Cash flow · 7 days"}</h2>
                <span className={`num text-[15px] font-medium ${net >= 0 ? "text-em-700" : "text-ink"}`}>
                  {net > 0 ? "+" : net < 0 ? "−" : ""}
                  {formatTaka(Math.abs(net))}
                </span>
              </div>
              <TapBars
                height={104}
                tones={["bg-em-700", "bg-em-300"]}
                bars={flowData.map((d, i) => ({
                  key: d.start,
                  tick: d.day,
                  name: d.day,
                  amount: `${words.in} ${formatTaka(d.in)} · ${words.out} ${formatTaka(d.out)}`,
                  values: [d.in, d.out],
                  now: i === flowData.length - 1,
                }))}
              />
              <Legend
                items={[
                  { label: words.in, tone: "bg-em-700", value: formatTaka(weekIn) },
                  { label: words.out, tone: "bg-em-300", value: formatTaka(weekOut) },
                ]}
              />
            </div>
          </div>
        }
      >
        <div>
          <UTabs
            fit
            items={[
              { id: "income", label: isBn ? "Sika aba" : "Income" },
              { id: "all", label: isBn ? "Nhoma" : "Ledger" },
              { id: "drawer", label: isBn ? "Sika adaka" : "Drawer" },
            ]}
            value={activeTab}
            onChange={setActiveTab}
          />
          {activeTab === "drawer" ? (
            <DrawerCounts isBn={isBn} onCount={() => setSheet("count")} />
          ) : lines.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink/55">
              {activeTab === "income" ? (isBn ? "Sika kyerɛw biara nni hɔ" : "No income yet") : isBn ? "Biribiara nni hɔ" : "No entries yet"}
            </p>
          ) : (
            <>
              {showAll ? lines : lines.slice(0, FIRST_LINES)}
              {!showAll && lines.length > FIRST_LINES && (
                <button onClick={() => setShowAll(true)} className={`${plain.link} block py-3`}>
                  {isBn ? "Hwɛ nyinaa" : "See all"} <span className="num">{tNum(lines.length)}</span>
                </button>
              )}
            </>
          )}
        </div>
      </Split>

      {sheet === "income" && <MoneyInSheet isBn={isBn} onClose={() => setSheet(null)} />}
      {sheet === "count" && <DrawerSheet isBn={isBn} onClose={() => setSheet(null)} />}

      {/* The owner's own money is capital; a loan must be paid back */}
      <PlainSheet
        isBn={isBn}
        open={sheet === "add"}
        onClose={() => setSheet(null)}
        title={isBn ? "Hyɛ sika mu" : "Add money"}
        footer={save(isBn ? "Fa" : "Add", saveDeposit)}
      >
        <Words
          items={[
            { id: "capital", label: isBn ? "Me ara me sika" : "My own money" },
            { id: "loan", label: isBn ? "Bosea" : "Loan" },
          ]}
          value={depositSource}
          onChange={setDepositSource}
        />
        <Part>{isBn ? "Akawnt" : "Account"}</Part>
        {accountBars(accountId, setAccountId, amountNum)}
        <div className="h-2" />
        <HeroField label={isBn ? "Sika dodoɔ" : "Amount"} value={amount} onChange={setAmount} className="" />
        <Field
          label={depositSource === "loan" ? (isBn ? "Deɛ ɔbɔɔ wo bosea" : "Lender") : isBn ? "Ɛfiri he" : "From"}
          value={note}
          onChange={setNote}
          placeholder={depositSource === "loan" ? "Ecobank" : isBn ? "Fa ka ho" : "Add"}
          end
        />
      </PlainSheet>

      <PlainSheet
        isBn={isBn}
        open={sheet === "transfer"}
        onClose={() => setSheet(null)}
        title={isBn ? "Mane sika" : "Move money"}
        footer={save(isBn ? "Mane" : "Move", saveTransfer, transferError)}
      >
        <Part>{isBn ? "Firi" : "From"}</Part>
        {accountBars(fromId, id => {
          setFromId(id);
          if (id === toId) setToId(accounts.find(a => a.id !== id)?.id || id);
        })}
        <Part>{isBn ? "Kɔ" : "To"}</Part>
        {accountBars(toId, setToId, transferError ? 0 : amountNum, fromId)}
        <div className="h-2" />
        <HeroField
          label={isBn ? "Sika dodoɔ" : "Amount"}
          value={amount}
          onChange={setAmount}
          className=""
          right={
            fromAcc && fromAcc.balance > 0 ? (
              <button type="button" onClick={() => setAmount(rawAmount(fromAcc.balance))} className={`${greenLink} num`}>
                {isBn ? "Ne nyinaa" : "All"} {formatTaka(fromAcc.balance)}
              </button>
            ) : null
          }
        />
        {amountNum > 0 && transferError ? <p className="pt-2 text-[13px] text-ink">{transferError}</p> : null}
      </PlainSheet>

      {selectedSale && (
        <SaleSheet
          sale={selectedSale}
          isBn={isBn}
          onClose={() => setSaleId(null)}
          onReceipt={
            setScreen
              ? () => {
                  setCurrentInvoice(selectedSale);
                  setScreen("invoice");
                }
              : undefined
          }
        />
      )}
    </PlainPage>
  );
}

/** Money that came in: how much, and the account it went to, picked from the bars. */
function MoneyInSheet({ isBn, onClose }: { isBn: boolean; onClose: () => void }) {
  const { accounts, addCashDeposit, formatTaka, lastSaleIncome } = useApp();
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState(accounts[0]?.id || "cash");
  const [categoryId, setCategoryId] = useState(incomeCategories[0].id);
  const [from, setFrom] = useState("");
  const [note, setNote] = useState("");
  const [picking, setPicking] = useState(false);

  const received = Number(amount) || 0;
  const category = incomeCategories.find(c => c.id === categoryId) || incomeCategories[0];

  const save = () => {
    if (received <= 0) return;
    const payer = from.trim() || (isBn ? "Otɔfoɔ" : "Walk-in customer");
    addCashDeposit(accountId, received, `${category.label} - ${payer}${note.trim() ? ` (${note.trim()})` : ""}`, "income");
    onClose();
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Sika a aba" : "Money in"}
      footer={
        <MainButton isBn={isBn} onClick={save} need={received <= 0 && (isBn ? "Sika dodoɔ" : "Amount")}>
          {isBn ? "Kora" : "Save"}
          {received > 0 ? ` · ${formatTaka(received)}` : ""}
        </MainButton>
      }
      list={
        picking
          ? {
              title: isBn ? "Ɛfiri he" : "Type",
              value: category.id,
              items: incomeCategories.map(c => ({ id: c.id, label: isBn ? c.labelBn : c.label })),
              onPick: id => {
                setCategoryId(id);
                setPicking(false);
              },
            }
          : null
      }
      onPickClose={() => setPicking(false)}
    >
      <HeroField
        label={isBn ? "Sika dodoɔ" : "Amount"}
        value={amount}
        onChange={setAmount}
        autoFocus
        right={
          lastSaleIncome ? (
            <button
              type="button"
              onClick={() => {
                setAmount(rawAmount(lastSaleIncome));
                if (!from) setFrom(isBn ? "POS tɔn" : "POS sale");
              }}
              className={`${greenLink} num`}
            >
              {isBn ? "Fa tɔn a etwa to" : "Last sale"} {formatTaka(lastSaleIncome)}
            </button>
          ) : null
        }
      />
      <Bars
        format={formatTaka}
        onPick={setAccountId}
        rows={[...accounts]
          .sort((x, y) => y.balance - x.balance)
          .map(a => ({ id: a.id, label: isBn ? a.nameBn : a.name, value: a.balance, added: a.id === accountId ? received : 0, on: a.id === accountId }))}
      />
      <div className="h-2" />
      <Row label={isBn ? "Ɛfiri he" : "Type"} onClick={() => setPicking(true)}>
        {isBn ? category.labelBn : category.label}
      </Row>
      <Field label={isBn ? "Ɛfiri hwan hɔ" : "From"} value={from} onChange={setFrom} placeholder="Kwame Mensah" />
      <Field label={isBn ? "Nkyerɛkyerɛmu" : "Note"} value={note} onChange={setNote} placeholder={isBn ? "Fa ka ho" : "Add"} end />
    </PlainSheet>
  );
}

/** One sale: what came in, who made it, and how far it went under the list price. */
function SaleSheet({ sale, isBn, onClose, onReceipt }: { sale: Sale; isBn: boolean; onClose: () => void; onReceipt?: () => void }) {
  const { formatTaka, tNum } = useApp();
  const back = isReturn(sale);
  const { off, underCost } = priceCuts(sale);
  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={sale.customer}
      footer={
        onReceipt ? (
          <button onClick={onReceipt} className={mainButton}>
            {isBn ? "Hwɛ invois no" : "View receipt"}
          </button>
        ) : undefined
      }
    >
      <Hero label={back ? (isBn ? "Sika asan akɔ" : "Given back") : isBn ? "Sika a aba" : "Received"}>{back ? formatTaka(-sale.paid) : `+${formatTaka(sale.paid)}`}</Hero>
      {sale.due > 0 && <Row label={isBn ? "Aka" : "Due"}>{formatTaka(sale.due)}</Row>}
      <Row label={isBn ? "Akatua" : "Payment"}>{paymentLabel(sale.paymentMethod)}</Row>
      {sale.customerPhone ? <Row label={isBn ? "Fon" : "Phone"}>{sale.customerPhone}</Row> : null}
      {sale.by ? <Row label={isBn ? "Deɛ ɔtɔneɛ" : "Sold by"}>{sale.by}</Row> : null}
      {!back && off > 0 && <Row label={isBn ? "Boɔ so teɛ" : "Below price"}>−{formatTaka(off)}</Row>}
      {!back && underCost > 0 && <Row label={isBn ? "Ase sen ka" : "Below cost"}>−{formatTaka(underCost)}</Row>}
      <Part>
        {isBn ? "Nneɛma" : "Items"} <span className="num">{tNum(sale.items.length)}</span>
      </Part>
      {sale.items.map((item, i) => (
        <Row
          key={i}
          item
          label={
            <>
              {isBn ? item.nameBn : item.name}{" "}
              <span className="num text-sm text-ink/55">
                {tNum(Math.abs(item.qty))} × {formatTaka(item.price)}
              </span>
            </>
          }
        >
          {formatTaka(item.price * Math.abs(item.qty))}
        </Row>
      ))}
      <Row label={isBn ? "Nketewa" : "Subtotal"}>{formatTaka(Math.abs(sale.subtotal))}</Row>
      {sale.discount !== 0 && <Row label={isBn ? "Te so" : "Discount"}>−{formatTaka(Math.abs(sale.discount))}</Row>}
      {sale.vat !== 0 && <Row label="VAT">{formatTaka(Math.abs(sale.vat))}</Row>}
      <Row label={isBn ? "Ne nyinaa" : "Total"} sum end>
        {formatTaka(Math.abs(sale.grandTotal))}
      </Row>
    </PlainSheet>
  );
}
