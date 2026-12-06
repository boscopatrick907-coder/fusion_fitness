/**
 * Light / dark theme.
 *
 * The choice is remembered on this phone (localStorage "ff.theme"). Until the
 * person picks one, the app follows the phone's own setting. The resolved theme
 * is written to <html data-theme="light|dark">; tokens.css does the rest.
 * index.html runs the same logic before the first paint, so there is no flash.
 */
export const THEME_KEY = "ff.theme";
const THEME_COLORS = { light: "#F8F7F5", dark: "#121112" };

function readStored() {
  try {
    const value = window.localStorage.getItem(THEME_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null; // private mode or blocked storage: follow the phone
  }
}

function systemTheme() {
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function getTheme() {
  return readStored() ?? systemTheme();
}

export function applyTheme(theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEME_COLORS[theme]);
}

export function setTheme(theme) {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Not remembered, but still applied for this visit.
  }
  applyTheme(theme);
}

/** Call once at start-up; keeps following the phone until a choice is made. */
export function initTheme() {
  applyTheme(getTheme());
  try {
    window
      .matchMedia("(prefers-color-scheme: dark)")
      .addEventListener("change", () => {
        if (!readStored()) applyTheme(systemTheme());
      });
  } catch {
    // Old browsers: the theme simply stays as it started.
  }
}
