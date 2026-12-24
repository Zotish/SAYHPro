import { createContext, useContext, useEffect, useLayoutEffect, useState, type Dispatch, type SetStateAction } from "react";

type Kept = Record<string, unknown>;

/** One page the owner opened, remembered as they left it. */
interface Stop<S extends string> {
  id: number;
  screen: S;
  /** One customer or supplier the page opens straight away. */
  focus?: number;
  /** The More menu is open over the page. */
  moreOpen: boolean;
  /** How far down the page was. */
  scroll: number;
  /** What the page itself asked to keep, by name (see useKept). */
  kept: Kept;
}

let lastId = 0;
const newStop = <S extends string>(screen: S, focus?: number, kept: Kept = {}): Stop<S> => ({
  id: ++lastId,
  screen,
  focus,
  moreOpen: false,
  scroll: 0,
  kept,
});

/** What scrolls on every page: the phone Home and the shared frame both draw it as <main>. */
const scrollArea = () => document.querySelector("main");

/**
 * The way the owner came. Every page opened is a stop, and "back" returns to
 * the stop before it as it was left: the More menu open again when the page
 * came from there, the same tab, the same popup, the same place on the page.
 */
export function useTrail<S extends string>(first: () => S, home: S) {
  const [stops, setStops] = useState<Stop<S>[]>(() => [newStop(first())]);
  const here = stops[stops.length - 1];

  // A new page starts at its top, one returned to where it was left
  useLayoutEffect(() => {
    const area = scrollArea();
    if (area) area.scrollTop = here.scroll;
  }, [here.id]);

  const leaveFor = (next: Stop<S>) => {
    const scroll = scrollArea()?.scrollTop ?? 0;
    setStops(s => [...s.slice(0, -1), { ...s[s.length - 1], scroll }, next]);
  };

  return {
    here,
    canGoBack: stops.length > 1,
    openPage: (screen: S, focus?: number) => {
      if (screen !== here.screen) leaveFor(newStop(screen, focus));
    },
    /** Another view of the same page, one that "back" leaves again. */
    openView: (change: Kept) => leaveFor(newStop(here.screen, undefined, { ...here.kept, ...change })),
    goBack: () => {
      const start = newStop(home);
      setStops(s => (s.length > 1 ? s.slice(0, -1) : [start]));
    },
    /** Opens or closes More over the page now showing, not over the ones before it. */
    setMoreOpen: (moreOpen: boolean) =>
      setStops(s => (s[s.length - 1].moreOpen === moreOpen ? s : [...s.slice(0, -1), { ...s[s.length - 1], moreOpen }])),
  };
}

const StopContext = createContext<{ kept: Kept; openView: (change: Kept) => void }>({ kept: {}, openView: () => {} });
export const StopProvider = StopContext.Provider;
export const useStop = () => useContext(StopContext);

/** Like useState, for what a page should still show when "back" returns to it: its tab, its filter, its open popup. */
export function useKept<T>(name: string, first: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const { kept } = useStop();
  const [value, setValue] = useState<T>(() =>
    name in kept ? (kept[name] as T) : typeof first === "function" ? (first as () => T)() : first
  );
  useEffect(() => {
    kept[name] = value;
  }, [kept, name, value]);
  return [value, setValue];
}
