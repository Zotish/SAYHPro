import { useApp } from "../context/AppContext";
import PlainSheet, { Row, mainButton } from "./SheetKit";

/**
 * Asked before a payment that is more than its account holds. The rest is the
 * owner's own money, or they go back and pay from another account.
 */
export default function ShortMoneySheet() {
  const { shortPay, closeShortPay, user, lang, formatTaka } = useApp();
  if (!shortPay) return null;

  const isBn = lang === "bn";
  const { account, amount, pay } = shortPay;
  const name = isBn ? account.nameBn : account.name;
  const own = Math.round((amount - Math.max(0, account.balance)) * 100) / 100;
  const isOwner = user?.id === "owner";

  return (
    <PlainSheet
      isBn={isBn}
      onClose={closeShortPay}
      title={isBn ? `Sika nnɔɔso wɔ ${name}` : `Not enough in ${name}`}
      footer={
        <button
          type="button"
          onClick={() => {
            closeShortPay();
            pay();
          }}
          className={mainButton}
        >
          {isBn ? "Fa wura sika tua" : isOwner ? "Pay with my own" : "Pay with owner's"} {formatTaka(own)}
        </button>
      }
    >
      <Row label={isBn ? "Tua" : "To pay"}>{formatTaka(amount)}</Row>
      <Row label={name}>{formatTaka(account.balance)}</Row>
      <Row label={isBn ? "Wura sika" : isOwner ? "Your own money" : "Owner's money"} end>
        {formatTaka(own)}
      </Row>
    </PlainSheet>
  );
}
