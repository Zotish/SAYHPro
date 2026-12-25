/**
 * Ids for new records. Two phones may add to the same shop at the same moment, and
 * one tap may add several records, so the clock alone is not enough.
 */

let last = 0;

/** A number no other record has, on this phone or another. Later ones are larger. */
export function newId(): number {
  const now = Date.now() * 1000 + Math.floor(Math.random() * 1000);
  last = now > last ? now : last + 1;
  return last;
}

/** When an id was made (ms). Older ids were the plain time. */
export function idTime(id: string | number): number {
  const n = Number(String(id).match(/\d{10,}/)?.[0]);
  return n > 1e14 ? Math.floor(n / 1000) : n;
}
