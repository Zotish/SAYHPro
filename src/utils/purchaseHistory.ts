import { cleanProductName, type Purchase } from "../context/AppContext";

type Order = Pick<Purchase, "supplier" | "items">;

/** How an item is recognised on an old order: its short name, in lower case. */
export const itemKey = (name: string) => cleanProductName(name).toLowerCase();

/**
 * Who each item is mostly bought from, by quantity (the latest supplier when it
 * is even). Look an item up with `itemKey`.
 */
export function usualSuppliers(purchases: Order[]): Map<string, string> {
  const bought = new Map<string, Map<string, number>>();
  // Newest first, so on a tie the latest supplier is the one already there
  for (const p of purchases) {
    for (const i of p.items) {
      const from = bought.get(itemKey(i.product)) || new Map<string, number>();
      from.set(p.supplier, (from.get(p.supplier) || 0) + i.qty);
      bought.set(itemKey(i.product), from);
    }
  }
  return new Map([...bought].map(([item, from]) => [item, [...from].reduce((best, x) => (x[1] > best[1] ? x : best))[0]]));
}

/** What a supplier usually brings: the items on their orders (as `itemKey`s), the latest order first. */
export function usualItems(purchases: Order[], supplier: string, limit = 5): string[] {
  const items = new Set<string>();
  for (const p of purchases) {
    if (p.supplier.toLowerCase() !== supplier.toLowerCase()) continue;
    for (const i of p.items) if (items.size < limit) items.add(itemKey(i.product));
  }
  return [...items];
}
