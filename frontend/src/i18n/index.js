import en from "./en.js";
import fr from "./fr.js";

const dictionaries = { fr, en };
export const LOCALES = ["fr", "en"];
const STORAGE_KEY = "ff.locale";

// French by default (the gym's language); English on request. The choice is
// remembered on this phone. Tests run in English (VITE_DEFAULT_LOCALE=en).
const DEFAULT_LOCALE = LOCALES.includes(import.meta.env.VITE_DEFAULT_LOCALE)
  ? import.meta.env.VITE_DEFAULT_LOCALE
  : "fr";

function readStoredLocale() {
  try {
    const stored = globalThis.localStorage?.getItem(STORAGE_KEY);
    return LOCALES.includes(stored) ? stored : null;
  } catch {
    return null; // private mode or storage blocked: use the default
  }
}

let activeLocale = readStoredLocale() || DEFAULT_LOCALE;
if (typeof document !== "undefined") document.documentElement.lang = activeLocale;

export function getLocale() {
  return activeLocale;
}

/** The Intl locale for dates and numbers: "fr-FR" or "en-GB". */
export function getIntlLocale() {
  return activeLocale === "fr" ? "fr-FR" : "en-GB";
}

/**
 * Switch language. Saved on this phone, then the screen reloads so every
 * label (including ones computed once, like the menu) is redrawn. Offline
 * this still works: the app is cached by the service worker.
 */
export function setLocale(locale, { reload = true } = {}) {
  if (!LOCALES.includes(locale)) return;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, locale);
  } catch {
    // storage blocked: the switch lasts until the page is closed
  }
  activeLocale = locale;
  if (typeof document !== "undefined") document.documentElement.lang = locale;
  if (reload && typeof window !== "undefined") window.location.reload();
}

/**
 * Look up a translation key using either an exact key or dot-separated path
 * (e.g. "status.active" -> dict.status.active).
 */
function resolveKey(dict, key) {
  if (!dict || typeof key !== "string") return undefined;
  if (Object.prototype.hasOwnProperty.call(dict, key)) {
    return dict[key];
  }

  return key.split(".").reduce((acc, part) => {
    if (acc && typeof acc === "object" && Object.prototype.hasOwnProperty.call(acc, part)) {
      return acc[part];
    }
    return undefined;
  }, dict);
}

/**
 * Translate a UI string key with optional `{{var}}` interpolation.
 * Falls back safely to the key itself if missing so the UI never crashes.
 */
export function t(key, vars = {}) {
  const dict = dictionaries[activeLocale] || en;
  const raw = resolveKey(dict, key);

  if (typeof raw !== "string") {
    return key;
  }

  return raw.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name) => {
    if (Object.prototype.hasOwnProperty.call(vars, name) && vars[name] !== undefined && vars[name] !== null) {
      return String(vars[name]);
    }
    return match;
  });
}

/**
 * Map a backend `{ code, message }` error to a user-friendly localized message.
 * Falls back to `fallbackMessage` or a generic request error if `code` is unknown.
 */
export function translateErrorCode(code, fallbackMessage, vars = {}) {
  if (typeof code === "string" && code.length > 0) {
    const errorKey = `errors.${code}`;
    const dict = dictionaries[activeLocale] || en;
    if (typeof resolveKey(dict, errorKey) === "string") {
      return t(errorKey, vars);
    }
  }

  if (typeof fallbackMessage === "string" && fallbackMessage.trim().length > 0) {
    return fallbackMessage;
  }

  return t("errors.request_failed");
}

/** t() with a singular form: key "One" variant when count is 1 (e.g. "1 jour" / "3 jours"). */
export function tc(key, count, vars = {}) {
  return count === 1 ? t(`${key}One`, { count, ...vars }) : t(key, { count, ...vars });
}
