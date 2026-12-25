/**
 * Tests for the cart that stays when Sell is left or the app is closed (src/utils/cart.ts).
 * It is opened again on a stock list and a customer list that may have changed since.
 */

import { cartNow, linesNow, WALK_IN, type OpenCart } from "../src/utils/cart.ts";
import type { CartItem, Customer, Product } from "../src/context/AppContext.tsx";

let passed = 0;
let failed = 0;
function assert(condition: boolean, testName: string, details?: unknown) {
  if (condition) {
    passed++;
    console.log(`  ✓ PASS: ${testName}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${testName}`, details ?? "");
  }
}

const product = (id: number, sellPrice: number, stock: number, more: Partial<Product> = {}) =>
  ({ id, name: `Item ${id}`, nameBn: "", sellPrice, buyPrice: sellPrice / 2, stock, min: 5, type: "goods", ...more }) as Product;
const line = (id: number, qty: number, price: number, listPrice = price, more: Partial<CartItem> = {}) =>
  ({ id, name: `Item ${id}`, nameBn: "", qty, price, originalPrice: listPrice, buyPrice: listPrice / 2, discount: (listPrice - price) * qty, freeQty: 0, ...more }) as CartItem;
const customer = (name: string, phone: string) => ({ id: phone.length, name, phone }) as Customer;
const cart = (lines: CartItem[], more: Partial<OpenCart> = {}): OpenCart => ({ lines, customer: WALK_IN, customerPhone: "", discount: 0, paymentMethod: "cash", cashGiven: "", ...more });

console.log("\n1. The lines");
{
  const goods = [product(1, 100, 10), product(2, 40, 3), product(4, 25, 0, { type: "service" })];
  const same = linesNow([line(1, 2, 100)], goods);
  assert(same.length === 1 && same[0].qty === 2 && same[0].price === 100, "Nothing changed: the line is what it was", same);
  assert(linesNow([line(9, 1, 5)], goods).length === 0, "An item that is gone from the list goes from the cart");
  assert(linesNow([line(2, 5, 40)], goods)[0].qty === 3, "No more than there is in stock");
  assert(linesNow([line(3, 1, 10)], [product(3, 10, 0)]).length === 0, "Sold out since: it goes");
  assert(linesNow([line(4, 6, 25)], goods)[0].qty === 6, "A service has no stock to run out of");
  assert(linesNow([line(1, 1, 90)], goods)[0].price === 100, "The list price went up: today's price");
  const agreed = linesNow([line(1, 2, 85, 90)], goods)[0];
  assert(agreed.price === 85 && agreed.originalPrice === 100 && agreed.discount === 30, "A price agreed with the customer stays, the discount is counted from today's price", agreed);
  const free = linesNow([line(2, 2, 40, 40, { freeQty: 2 })], goods)[0];
  assert(free.qty === 2 && free.freeQty === 1, "Free ones only as far as the stock goes", free);
}

console.log("\n2. The cart");
{
  const goods = [product(1, 100, 10)];
  const people = [customer("Ama Serwaa", "0244123456"), customer("Kojo", "0551")];
  assert(cartNow(cart([]), goods, people) === null, "An empty cart is no cart");
  assert(cartNow(cart([line(7, 1, 5)]), goods, people) === null, "…nor is one with nothing left in it");
  const ama = cartNow(cart([line(1, 1, 100)], { customer: "Ama Serwaa", customerPhone: "0244123456", paymentMethod: "momo" as never, cashGiven: "50" }), goods, people)!;
  assert(ama.customer === "Ama Serwaa" && ama.paymentMethod === ("momo" as never) && ama.cashGiven === "50", "Customer, payment and cash given are kept", ama);
  const renamed = cartNow(cart([line(1, 1, 100)], { customer: "Ama Serwa", customerPhone: "0244123456" }), goods, people)!;
  assert(renamed.customer === "Ama Serwaa", "A customer whose name was put right since is found by number", renamed);
  const gone = cartNow(cart([line(1, 1, 100)], { customer: "Yaw", customerPhone: "0200" }), goods, people)!;
  assert(gone.customer === WALK_IN && gone.customerPhone === "", "One who is not on the list any more: a walk-in again, never somebody else", gone);
  assert(cartNow(cart([line(1, 1, 100)], { discount: 250 }), goods, people)!.discount === 100, "Never more discount than the goods cost");
}

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
