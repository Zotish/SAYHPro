/** The dark theme, switched on for this phone only. The colours are in index.css. */

const KEY = "haid-theme";
/** The page behind the phone's own status bar. */
const PAGE = { light: "#FFFFFF", dark: "#14171C" };

const wanted = () => {
  try {
    return localStorage.getItem(KEY) === "dark";
  } catch {
    return false;
  }
};

const show = (dark: boolean) => {
  if (dark) document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? PAGE.dark : PAGE.light);
};

export const isDark = () => document.documentElement.dataset.theme === "dark";

/** Greys here are mixed from the text colour. A browser too old for that would show black on black. */
export const canGoDark = () => typeof CSS !== "undefined" && CSS.supports("color", "color-mix(in lab, red, red)");

export function setDark(dark: boolean) {
  try {
    if (dark) localStorage.setItem(KEY, "dark");
    else localStorage.removeItem(KEY);
  } catch {
    /* it lasts until the app is closed */
  }
  show(dark);
}

export function startTheme() {
  show(wanted());
  window.addEventListener("storage", e => {
    if (e.key === KEY) show(wanted());
  });
}
