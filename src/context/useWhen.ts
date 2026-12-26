import { useMemo } from "react";
import { useApp, type Customer } from "./AppContext";
import { lastPaymentOf, lastSaleTo } from "../utils/debts";
import { BOOKS_BEFORE_DEMO } from "../utils/demoTrading";
import { dayKept, dayText, rowTime, whenText } from "../utils/when";
import { idTime } from "../utils/ids";

/** When things on record happened, in the words of today. */
export function useWhen(isBn: boolean) {
  const { books, sales, ledger } = useApp();
  return useMemo(() => {
    // Noon of the day the demo started on: its first records say "2 min ago"
    const demoStart = Date.parse(books.openedAt) + (BOOKS_BEFORE_DEMO + 0.5) * 86_400_000;
    const kept = (words: string | undefined, c: Customer) => dayKept(words, idTime(c.id), demoStart);
    return {
      /** A day kept in words, like "Today, 11:30 AM", on the record with this id. */
      words: (words: string | undefined, id: string | number) => dayText(dayKept(words, idTime(id), demoStart), isBn) || words || "",
      /** A line of the money list, or a notification. */
      row: (row: Parameters<typeof rowTime>[0]) => whenText(rowTime(row, demoStart), isBn),
      lastVisit: (c: Customer) => dayText(lastSaleTo(c, sales) || kept(c.lastVisit, c), isBn),
      lastPayment: (c: Customer) => dayText(lastPaymentOf(c, ledger) || kept(c.lastPayment, c), isBn),
    };
  }, [books.openedAt, sales, ledger, isBn]);
}
