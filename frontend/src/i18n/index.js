import en from "./en.js";

const dictionaries = { en };
const activeLocale = "en";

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
