/** Wholesale items in "My store". They can be sold like any other item; their supplier holds the stock and sends them. */

import type { Product, ResellProduct } from "../context/AppContext";

/** Their number on Sell. Below zero, so it is never the number of an item on the shelf. */
export const resellItemId = (r: Pick<ResellProduct, "id">) => -(Number(r.id.replace(/\D/g, "")) || 1);

const asItem = (r: ResellProduct): Product => ({
  id: resellItemId(r),
  name: r.name,
  nameBn: r.nameBn,
  sku: r.id,
  category: r.category,
  buyPrice: r.wholesalePrice,
  sellPrice: r.mySellingPrice ?? r.suggestedRetailPrice,
  stock: r.stock,
  min: 0,
  unit: "pcs",
  status: r.stock > 0 ? "in-stock" : "out-of-stock",
  image: r.image,
});

/** Everything that can be sold: the shop's own items, then the wholesale ones it offers. */
export const itemsToSell = (products: Product[], resell: ResellProduct[]): Product[] => {
  const mine = resell.filter(r => r.isAddedToStore);
  return mine.length ? [...products, ...mine.map(asItem)] : products;
};
