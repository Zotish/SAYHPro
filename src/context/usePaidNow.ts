import { useMemo } from "react";
import { useApp, type Sale } from "./AppContext";
import { standing } from "../utils/debts";

/** Gives a sale as it stands today: with what its customer has paid for it since. */
export function usePaidNow(): (sale: Sale) => Sale {
  const { customers, sales, ledger } = useApp();
  return useMemo(() => standing(customers, sales, ledger), [customers, sales, ledger]);
}
