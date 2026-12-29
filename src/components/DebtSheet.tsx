import { useState, type ReactNode } from "react";
import type { Customer, Supplier } from "../context/AppContext";
import { useWhen } from "../context/useWhen";
import { isPhoneNumber } from "../utils/auth";
import { shortName } from "../utils/avatar";
import ContactRow from "./ContactRow";
import PlainSheet, { Field, Hero, MainButton, Part, Row, greenLink, rawAmount } from "./SheetKit";
import useAccountPick from "./useAccountPick";

interface DebtSheetProps {
  isBn: boolean;
  title: string;
  due: number;
  /** Over the amount: who owes, and since or until when. */
  label: string;
  right?: ReactNode;
  /** Before the amount to pay. */
  children?: ReactNode;
  part: string;
  account: string;
  verb: string;
  /** What is left after a payment of less. */
  rest: string;
  onPay: (amount: number, accountId: string) => void;
  onClose: () => void;
  formatTaka: (n: number) => string;
}

/** Some of a debt is paid, or all of it: how much, and which account. */
export default function DebtSheet({ isBn, title, due, label, right, children, part, account, verb, rest, onPay, onClose, formatTaka }: DebtSheetProps) {
  const [amount, setAmount] = useState(rawAmount(due));
  const pick = useAccountPick(account);
  const pay = Math.min(due, Number(amount) || 0);

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={title}
      footer={
        <MainButton isBn={isBn} onClick={() => onPay(pay, pick.accountId)} need={pay <= 0 && (isBn ? "Sika dodoɔ" : "Amount")}>
          {verb} · {formatTaka(pay)}
        </MainButton>
      }
      list={pick.list}
      onPickClose={pick.close}
    >
      <Hero end label={label} right={right ? <span className="num">{right}</span> : null}>
        {formatTaka(due)}
      </Hero>

      {children}

      <div className="flex items-end justify-between">
        <Part>{part}</Part>
        <span className="flex">
          <button type="button" onClick={() => setAmount(rawAmount(Math.round(due / 2)))} className={`${greenLink} px-3 pt-3 pb-1`}>
            {isBn ? "Fa" : "Half"}
          </button>
          <button type="button" onClick={() => setAmount(rawAmount(due))} className={`${greenLink} pl-3 pt-3 pb-1`}>
            {isBn ? "Nyinaa" : "Full"}
          </button>
        </span>
      </div>
      <Field label={isBn ? "Sika dodoɔ" : "Amount"} money value={amount} onChange={setAmount} />
      {pick.accountLine(pay === 0 || pay >= due)}
      {pay > 0 && pay < due ? (
        <Row label={rest} end>
          {formatTaka(due - pay)}
        </Row>
      ) : null}
    </PlainSheet>
  );
}

interface DueSheetProps {
  customer: Customer;
  /** A reminder written for them already, to send from here. */
  message?: string;
  isBn: boolean;
  onClose: () => void;
  onCollect: (amount: number, accountId: string) => void;
  formatTaka: (n: number) => string;
}

/** One customer's due: remind them, or collect a payment. */
export function DueSheet({ customer, message, isBn, onClose, onCollect, formatTaka }: DueSheetProps) {
  const lastPayment = useWhen(isBn).lastPayment(customer);
  return (
    <DebtSheet
      isBn={isBn}
      title={isBn ? customer.nameBn : customer.name}
      due={customer.due}
      label={isBn ? "Ɔde wo ka" : "Owes you"}
      right={[
        customer.dueSince ? `${isBn ? "Efi" : "Since"} ${customer.dueSince}` : "",
        lastPayment ? `${isBn ? "Tuaa a etwa to" : "last paid"} ${lastPayment}` : "",
      ]
        .filter(Boolean)
        .join(" · ")}
      part={isBn ? "Gye sika" : "Collect payment"}
      account={isBn ? "Kɔ" : "Into"}
      verb={isBn ? "Gye" : "Collect"}
      rest={isBn ? "Ɛbɛka" : "Will still owe"}
      onPay={onCollect}
      onClose={onClose}
      formatTaka={formatTaka}
    >
      {message && isPhoneNumber(customer.phone) ? (
        <>
          <Part>{isBn ? "Kae no" : "Send a reminder"}</Part>
          <ContactRow isBn={isBn} phone={customer.phone} message={message} ways={["whatsapp", "sms", "call"]} />
          <p className="num pt-3 text-[13px] leading-5 text-ink/55">{message}</p>
        </>
      ) : null}
    </DebtSheet>
  );
}

interface PaySheetProps {
  supplier: Supplier;
  isBn: boolean;
  onClose: () => void;
  onPay: (amount: number, accountId: string) => void;
  formatTaka: (n: number) => string;
}

/** Pays a supplier what is owed, or a part of it. */
export function PaySheet({ supplier, isBn, onClose, onPay, formatTaka }: PaySheetProps) {
  const payBy = supplier.nextPayment && supplier.nextPayment !== "—" ? supplier.nextPayment : "";
  return (
    <DebtSheet
      isBn={isBn}
      title={shortName(isBn ? supplier.nameBn : supplier.name)}
      due={supplier.due}
      label={isBn ? "Ka a wode wɔn" : "You owe"}
      right={payBy && `${isBn ? "Tua ansa" : "Pay by"} ${payBy}`}
      part={isBn ? "Tua ka no" : "Make a payment"}
      account={isBn ? "Tua fi" : "From"}
      verb={isBn ? "Tua" : "Pay"}
      rest={isBn ? "Ɛbɛka" : "Will still owe"}
      onPay={onPay}
      onClose={onClose}
      formatTaka={formatTaka}
    />
  );
}
