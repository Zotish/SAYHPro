/**
 * Takes one action back out of a record. `before` and `after` are the record as it
 * was just before and just after that action, `now` is the record today. Only what
 * the action did is taken back: whatever has happened since stays.
 */

/** One record: a customer, an account, or a map keyed by id. */
export function undoFields<T extends object>(now: T, before: T, after: T): T {
  if (now === after) return before;
  const was = before as Record<string, unknown>;
  const became = after as Record<string, unknown>;
  const out = { ...now } as Record<string, unknown>;
  for (const key of new Set([...Object.keys(was), ...Object.keys(became)])) {
    const a = was[key];
    const b = became[key];
    const n = out[key];
    if (a === b) continue;
    if (n === b) {
      if (key in was) out[key] = a;
      else delete out[key];
    } else if (typeof a === "number" && typeof b === "number" && typeof n === "number") {
      // It moved again since (a sale put more money in the account): only the action's own part comes off
      out[key] = Math.round((n + a - b) * 1e6) / 1e6;
    }
  }
  return out as T;
}

/** A list of records. */
export function undoRows<T extends { id: string | number }>(now: T[], before: T[], after: T[]): T[] {
  if (before === after) return now;
  if (now === after) return before;
  const was = new Map(before.map(r => [r.id, r]));
  const became = new Map(after.map(r => [r.id, r]));
  const rows = now
    .filter(r => was.has(r.id) || !became.has(r.id))
    .map(r => {
      const a = was.get(r.id);
      const b = became.get(r.id);
      return a && b && a !== b ? undoFields(r, a, b) : r;
    });
  // What the action removed goes back to its place: after the record it used to follow, or
  // at the top of the old ones, under any that are new since
  before.forEach((r, i) => {
    if (became.has(r.id)) return;
    const top = rows.findIndex(x => was.has(x.id));
    rows.splice(i > 0 ? rows.findIndex(x => x.id === before[i - 1].id) + 1 : top < 0 ? rows.length : top, 0, r);
  });
  return rows;
}
