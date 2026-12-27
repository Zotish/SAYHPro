import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { flushSync } from "react-dom";

// ---------- What is open over a page ----------

/** A popup, a menu, or a page inside a popup. */
interface Open {
  /** How often "back" can be pressed before it is gone: 1 for a popup, 2 on its second page, 0 while closed. */
  steps: () => number;
  /** Does one of them. */
  back: () => void;
}

/** In the order they opened, so the last one is in front. */
const opened: Open[] = [];
const openSteps = () => opened.reduce((n, o) => n + o.steps(), 0);

/** Something opened, closed or turned a page (see usePhoneBack). */
let changed = () => {};
/** The step a move of our own is on its way to. The app may be drawn anew before it gets there. */
let goingTo: number | null = null;

const addOpen = (o: Open) => {
  opened.push(o);
  changed();
  return () => {
    opened.splice(opened.indexOf(o), 1);
    changed();
  };
};

/** The phone's back button does `back` first, `steps` times, and only then leaves the page. */
export function useBack(steps: number, back: () => void) {
  const now = useRef({ steps, back });
  useLayoutEffect(() => {
    now.current = { steps, back };
  });
  const isOpen = steps > 0;
  useLayoutEffect(() => (isOpen ? addOpen({ steps: () => now.current.steps, back: () => now.current.back() }) : undefined), [isOpen]);
  useLayoutEffect(() => changed(), [steps]);
}

// ---------- The pages ----------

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
  /** How many steps back were open over it: its popup, the More menu. */
  open: number;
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
  open: 0,
  kept,
});

/** How often "back" can be pressed before the first page is reached. */
const stepsBefore = <S extends string>(stops: Stop<S>[]) => stops.slice(0, -1).reduce((n, s) => n + 1 + s.open, 0);
/** Browsers remember 50 steps, and what is open now needs some of them. */
const MOST_STEPS = 40;

/** What scrolls on every page: the phone Home and the shared frame both draw it as <main>. */
const scrollArea = () => document.querySelector("main");

/**
 * The way the owner came. Every page opened is a stop, and "back" returns to
 * the stop before it as it was left: the More menu open again when the page
 * came from there, the same tab, the same popup, the same place on the page.
 * With `startsHome` every way starts at Home: opening it forgets the way so far.
 */
export function useTrail<S extends string>(first: () => S, home: S, startsHome: boolean) {
  const [stops, setStops] = useState<Stop<S>[]>(() => [newStop(first())]);
  const here = stops[stops.length - 1];

  // A new page starts at its top, one returned to where it was left
  useLayoutEffect(() => {
    const area = scrollArea();
    if (area) area.scrollTop = here.scroll;
  }, [here.id]);

  const leaveFor = (next: Stop<S>) => {
    const asLeft = { scroll: scrollArea()?.scrollTop ?? 0, open: openSteps() };
    setStops(s => {
      const way = [...s.slice(0, -1), { ...s[s.length - 1], ...asLeft }, next];
      // On a long way the oldest pages are let go, but not the first
      while (stepsBefore(way) > MOST_STEPS) way.splice(1, 1);
      return way;
    });
  };

  return {
    here,
    canGoBack: stops.length > 1,
    steps: stepsBefore(stops),
    openPage: (screen: S, focus?: number) => {
      if (screen === here.screen) return;
      if (screen === home && startsHome) setStops([newStop(home)]);
      else leaveFor(newStop(screen, focus));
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

/**
 * The phone's own back button (or a swipe from the edge, or the browser's arrow).
 * The browser's history holds one step for each thing "back" can still do, so a
 * press takes one away: whatever is in front goes back, else the page. With none
 * left, on Home, it leaves the app as it always did.
 *
 * Steps are only added right after a tap. Browsers skip those that a page adds on
 * its own, so none is put back while the owner presses "back" again and again.
 */
export function usePhoneBack(steps: number, goBack: () => void) {
  const page = useRef({ steps, goBack });
  useLayoutEffect(() => {
    page.current = { steps, goBack };
  });
  useLayoutEffect(() => changed(), [steps]);

  useLayoutEffect(() => {
    const { history } = window;
    const wanted = () => page.current.steps + openSteps();
    const showing = (): number => history.state?.step ?? 0;
    /** The step now showing. A page loaded again may still stand on an old one. */
    let at = goingTo ?? showing();
    /** A move of our own is under way; the time it is given. */
    let moving = 0;
    let soon = 0;
    const arrived = () => {
      window.clearTimeout(moving);
      moving = 0;
      goingTo = null;
      at = showing();
    };
    const move = () => (moving = window.setTimeout(arrived, 1000));

    history.scrollRestoration = "manual";
    if (goingTo === null) history.replaceState({ step: at }, "");
    else move();

    const settle = () => {
      if (moving) return;
      const want = wanted();
      if (want < at) {
        // Closed with a tap: its step goes too
        goingTo = want;
        move();
        history.go(want - at);
      }
      while (at < want) history.pushState({ step: ++at }, "");
    };
    changed = () => {
      window.clearTimeout(soon);
      soon = window.setTimeout(settle);
    };

    const onPop = () => {
      const ours = moving > 0;
      arrived();
      if (!ours) {
        for (let presses = wanted() - at; presses > 0 && wanted() > at; presses--) {
          const inFront = opened.filter(o => o.steps() > 0).pop();
          flushSync(inFront ? inFront.back : page.current.goBack);
        }
      }
      changed();
    };
    window.addEventListener("popstate", onPop);
    changed();
    return () => {
      window.removeEventListener("popstate", onPop);
      window.clearTimeout(soon);
      window.clearTimeout(moving);
      changed = () => {};
    };
  }, []);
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
