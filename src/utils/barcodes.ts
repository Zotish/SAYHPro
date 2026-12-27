/**
 * The stripes of a barcode, drawn by the app itself: the codes printed on packs
 * (EAN-13, UPC-A, EAN-8) and Code 128 for everything else, such as a shop's own
 * item number. Also reads the codes a scale prints, which have the weight in them.
 */

/** The last digit of a code on a pack, worked out from the digits before it. */
export function checkDigit(digits: string): number {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) sum += Number(digits[digits.length - 1 - i]) * (i % 2 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

const right = (code: string) => checkDigit(code.slice(0, -1)) === Number(code.slice(-1));
export const isEan13 = (code: string) => /^\d{13}$/.test(code) && right(code);
export const isEan8 = (code: string) => /^\d{8}$/.test(code) && right(code);
export const isUpcA = (code: string) => /^\d{12}$/.test(code) && right(code);

const LEFT = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const flip = (s: string) => s.replace(/[01]/g, b => (b === "0" ? "1" : "0"));
const RIGHT = LEFT.map(flip);
const GREEN = RIGHT.map(s => [...s].reverse().join(""));
/** Which of the left digits use the second pattern: that is how the first digit is written. */
const FIRST = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

const ean13 = (code: string) =>
  `101${[...code.slice(1, 7)].map((d, i) => (FIRST[Number(code[0])][i] === "L" ? LEFT : GREEN)[Number(d)]).join("")}01010${[...code.slice(7)].map(d => RIGHT[Number(d)]).join("")}101`;
const ean8 = (code: string) =>
  `101${[...code.slice(0, 4)].map(d => LEFT[Number(d)]).join("")}01010${[...code.slice(4)].map(d => RIGHT[Number(d)]).join("")}101`;

/** How wide each stripe and gap of a Code 128 sign is, by its value. */
const WIDTHS = (
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 " +
  "221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 " +
  "231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 " +
  "314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 " +
  "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 " +
  "114131 311141 411131 211412 211214 211232 2331112"
).split(" ");
const START_B = 104;
const START_C = 105;
const TO_C = 99;
const TO_B = 100;
const STOP = 106;

/** Code 128: letters one by one, and four or more digits in a row as pairs, which takes half the room. */
function code128(text: string): string {
  const values: number[] = [];
  let pairs = false;
  for (let i = 0; i < text.length; ) {
    const digits = /^\d*/.exec(text.slice(i))![0].length;
    const even = digits - (digits % 2);
    if (pairs ? even >= 2 : even >= 4 || (even >= 2 && even === text.length)) {
      if (!pairs) values.push(values.length ? TO_C : START_C);
      pairs = true;
      for (let k = 0; k < even; k += 2) values.push(Number(text.slice(i + k, i + k + 2)));
      i += even;
    } else {
      if (pairs || !values.length) values.push(values.length ? TO_B : START_B);
      pairs = false;
      values.push(text.charCodeAt(i) - 32);
      i++;
    }
  }
  const check = values.reduce((sum, v, i) => sum + v * Math.max(1, i), 0) % 103;
  return [...values, check, STOP].map(v => [...WIDTHS[v]].map((w, i) => (i % 2 ? "0" : "1").repeat(Number(w))).join("")).join("");
}

/** What can be printed as stripes: plain letters, digits and signs. */
export const canBeBarcode = (text: string) => /^[ -~]{1,40}$/.test(text);

/** The stripes of a code: "1" is dark and "0" is light, each as wide as the next. Empty when it cannot be drawn. */
export function barsOf(code: string): string {
  const text = code.trim();
  if (isEan13(text)) return ean13(text);
  if (isUpcA(text)) return ean13(`0${text}`);
  if (isEan8(text)) return ean8(text);
  return canBeBarcode(text) ? code128(text) : "";
}

/** Units a scale measures, and how many grams one of them is. */
const GRAMS: Record<string, number> = { kg: 1000, g: 1 };
const unitName = (unit = "") => unit.split("/")[0].trim().toLowerCase();

/** Goods that are weighed or measured, so half of one can be sold. */
export const isMeasured = (unit?: string) => ["kg", "g", "litre", "liter", "l", "ml", "metre", "meter", "m", "yard"].includes(unitName(unit));
/** Goods whose weight a scale can print in a barcode. */
export const isWeighed = (unit?: string) => unitName(unit) in GRAMS;

/** "42" → "00042", the way a scale prints the number of an item. */
export const scaleNumber = (text: string) => (/^\d{1,5}$/.test(text.trim()) ? text.trim().padStart(5, "0") : "");

/**
 * The code a scale prints: 2, one digit of the shop's own, five digits for the
 * item, five for the grams, and the check digit. Anything else is not one.
 */
export function readScaleCode(code: string): { item: string; grams: number } | null {
  const text = code.trim();
  if (text[0] !== "2" || !isEan13(text)) return null;
  const grams = Number(text.slice(7, 12));
  return grams > 0 ? { item: text.slice(2, 7), grams } : null;
}

/** The same code written out, for a label of a pack that was weighed. */
export const scaleCode = (item: string, grams: number) => {
  const body = `20${scaleNumber(item)}${String(Math.round(grams)).padStart(5, "0")}`;
  return `${body}${checkDigit(body)}`;
};

/** How much of an item so many grams are, in its own unit. */
export const inUnit = (grams: number, unit?: string) => Math.round((grams / (GRAMS[unitName(unit)] || 1000)) * 1000) / 1000;
