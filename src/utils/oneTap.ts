/** A second tap this near (px) still belongs to the first… */
const NEAR = 48;
/** …for this long (ms) once its popup has closed, */
const CLOSED = 600;
/** or this long when the popup only turned to another page, or another popup came over it: "Next, Next" is meant. */
const TURNED = 300;

const POPUP = '[role="dialog"], [role="alertdialog"], [role="menu"], .fixed.inset-0, .toast';

/**
 * A quick second tap on a popup's button lands on whatever is there once the popup
 * has closed or turned: the bottom bar, a row, the next popup's button. That tap is
 * dropped; every other tap works as always.
 */
export function dropSecondTaps() {
  let last: { popup: HTMLElement; page?: string; x: number; y: number; at: number } | null = null;
  let drop = false;

  const isSecond = (e: MouseEvent) => {
    if (!last || Math.hypot(e.clientX - last.x, e.clientY - last.y) > NEAR) return false;
    const since = e.timeStamp - last.at;
    if (last.popup.isConnected) {
      const now = (e.target as Element).closest(POPUP);
      return (last.popup.dataset.page !== last.page || (!!now && now !== last.popup)) && since < TURNED;
    }
    if (since >= CLOSED) return false;
    // A third quick tap is no better
    last.at = e.timeStamp;
    return true;
  };

  const onTap = (e: MouseEvent) => {
    // A key or a script presses without a place on the screen
    if (e.detail === 0) return;
    // Settled as it goes down: the press alone would already move the focus
    if (e.type === "mousedown") drop = isSecond(e);
    if (drop) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === "click") drop = false;
    } else if (e.type === "click") {
      const popup = (e.target as Element).closest<HTMLElement>(POPUP);
      last = popup && { popup, page: popup.dataset.page, x: e.clientX, y: e.clientY, at: e.timeStamp };
    }
  };

  // Ahead of React, which listens further in
  window.addEventListener("mousedown", onTap, true);
  window.addEventListener("click", onTap, true);
}
