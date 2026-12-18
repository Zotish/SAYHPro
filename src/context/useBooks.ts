import { useMemo } from "react";
import { useApp } from "./AppContext";
import type { BooksData } from "../utils/financialStatements";

/** The app's records in the shape the three financial statements are built from. */
export function useBooks(): BooksData {
  const { sales, expenses, purchases, products, customers, suppliers, accounts, ledger, fixedAssets, books } = useApp();
  return useMemo(
    () => ({
      sales, expenses, purchases, products, customers, suppliers, accounts, ledger, fixedAssets,
      openingCapital: books.openingCapital,
      openedAt: books.openedAt,
    }),
    [sales, expenses, purchases, products, customers, suppliers, accounts, ledger, fixedAssets, books.openingCapital, books.openedAt]
  );
}
