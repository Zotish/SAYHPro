/**
 * A number box mostly holds a number already: 1, 10, the whole amount. Whoever taps
 * it wants to write another one, so what is there is selected and the first digit
 * takes its place. A second tap puts the cursor between the digits, as always.
 *
 * Android keeps the cursor in the box when its keyboard is put away, so the next
 * tap there counts as the first one again.
 */
const BOX = 'input[type="number"], input[inputmode="decimal"], input[inputmode="numeric"]';

/** More of the screen than this goes only to a keyboard, not to the browser's own bars. */
export const KEYBOARD = 120;

const boxOf = (e: Event) => (e.target instanceof HTMLInputElement && e.target.matches(BOX) ? e.target : null);

export function typeOverNumbers() {
  /** The box just entered, until it is tapped again or typed in. */
  let entered: HTMLInputElement | null = null;
  /** The box just emptied. */
  let emptied: HTMLInputElement | null = null;

  window.addEventListener("focusin", e => {
    entered = boxOf(e);
    entered?.select();
  });
  // The tap puts its cursor in after the focus came. Heard ahead of React: a popup keeps its taps to itself
  window.addEventListener(
    "click",
    e => {
      if (entered && entered === e.target) entered.select();
      entered = null;
    },
    true
  );

  const view = window.visualViewport;
  let width = 0, height = 0, open = false;
  const measure = () => {
    const w = Math.round(view!.width * view!.scale), h = view!.height * view!.scale;
    height = w === width ? Math.max(height, h) : h;
    width = w;
    const was = open;
    open = h < height - KEYBOARD;
    const box = document.activeElement;
    if (was && !open && box instanceof HTMLInputElement && box.matches(BOX)) entered = box;
  };
  if (view) {
    measure();
    view.addEventListener("resize", measure);
  }

  // Some boxes fill in their least number the moment they are emptied: that one is typed over too
  window.addEventListener(
    "input",
    e => {
      entered = null;
      const box = boxOf(e);
      emptied = box?.value === "" ? box : null;
    },
    true
  );
  window.addEventListener("input", () => {
    if (emptied?.value) emptied.select();
    emptied = null;
  });
}
