/**
 * The records of a shop as one open page of the app has them. The same shop may be
 * open in a second tab, and both can save before either has heard of the other:
 * then both changes stay.
 */

import { saveChange, type Kept } from "./engine.ts";
import { mergeOne } from "./merge.ts";
import type { Records } from "./ops.ts";
import { keyOf, RECORD_NAMES, type RecordName } from "./records.ts";

/** A part to draw anew: the screen was made from `was`, and what is saved now is `is`. */
export interface News {
  name: RecordName;
  was: unknown;
  is: unknown;
}

const parse = (text: string | null): unknown => {
  try {
    return text === null ? undefined : (JSON.parse(text) ?? undefined);
  } catch {
    return undefined;
  }
};

export function savedRecords(store: Kept) {
  /** Each part as it is saved on the phone, and the text it is saved as. */
  const saved: Records = {};
  const texts: Partial<Record<RecordName, string | null>> = {};
  /** What the screen was last made from. It is behind where this is not what is saved. */
  const drawn: Records = {};

  /** Another tab may have saved this part. */
  const look = (name: RecordName) => {
    const text = store.getItem(keyOf(name));
    if (text === texts[name]) return;
    const value = parse(text);
    if (value === undefined) return;
    saved[name] = value;
    texts[name] = text;
  };

  /** This tab has just saved these. */
  const took = (records: Records) => {
    for (const name of Object.keys(records) as RecordName[]) {
      saved[name] = records[name];
      texts[name] = store.getItem(keyOf(name));
    }
  };

  return {
    look,
    took,

    /** One part as it was saved, to start from. Undefined when there is none. */
    open(name: RecordName): unknown {
      look(name);
      return (drawn[name] = saved[name]);
    },

    /** Saves what changed on the screen since the last time. False when nothing did. */
    save(now: Records): boolean {
      const before: Records = {};
      const after: Records = {};
      for (const name of RECORD_NAMES) {
        if (now[name] === drawn[name]) continue;
        look(name);
        before[name] = saved[name];
        after[name] = saved[name] === drawn[name] ? now[name] : mergeOne(name, drawn[name], now[name], saved[name]);
        drawn[name] = now[name];
      }
      if (!Object.keys(after).length) return false;
      saveChange(store, before, after);
      took(after);
      return true;
    },

    /** The parts where the screen is behind. They have to be drawn right away: from here on it counts as up to date. */
    news(): News[] {
      return RECORD_NAMES.filter(name => saved[name] !== drawn[name]).map(name => {
        const was = drawn[name];
        drawn[name] = saved[name];
        return { name, was, is: saved[name] };
      });
    },
  };
}
