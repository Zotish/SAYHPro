/** Extras a customer can choose with an item: more meat, a gift box, another sauce. */

export interface AddOn {
  id: string;
  name: string;
  /** Added to the price of the item. 0 for a choice that costs nothing. */
  price: number;
}

/** Add-ons that belong together. A set can be put on many items. */
export interface AddOnSet {
  id: string;
  name: string;
  options: AddOn[];
}

/** The sets of one item, without those that were deleted since. */
export const setsOf = (item: { addOns?: string[] } | undefined, sets: AddOnSet[]): AddOnSet[] =>
  (item?.addOns || []).flatMap(id => sets.find(s => s.id === id && s.options.length > 0) || []);

export const addOnsPrice = (chosen: Array<Pick<AddOn, "price">> | undefined): number =>
  Math.round((chosen || []).reduce((sum, a) => sum + (a.price || 0), 0) * 100) / 100;

/** "Extra meat, Pepper": what stands under the item in the cart and on the receipt. */
export const addOnsText = (chosen: Array<Pick<AddOn, "name">> | undefined): string => (chosen || []).map(a => a.name).join(", ");

/** The same item with other add-ons is another line. Without any, the line is the item itself. */
export const addOnsKey = (id: number, chosen: Array<Pick<AddOn, "id">> | undefined): string =>
  chosen?.length ? `${id}:${chosen.map(a => a.id).sort().join("+")}` : String(id);
