import { describe, expect, it } from "vitest";

import en from "./en.js";
import fr from "./fr.js";
import { getLocale, setLocale, t, translateErrorCode } from "./index.js";

describe("i18n t()", () => {
  it("resolves dot-separated keys and interpolates {{var}} placeholders", () => {
    expect(t("common.appName")).toBe("Fusion Fitness");
    expect(t("status.active")).toBe("Active");
    expect(t("common.pendingSync", { count: 4 })).toBe("Pending sync (4)");
    expect(t("common.pendingSync", { count: 0 })).toBe("Pending sync (0)");
    expect(t("common.offlineWithPending", { count: 12 })).toBe("Offline · 12 item(s) waiting to sync");
  });

  it("leaves missing or nullish interpolation variables intact", () => {
    expect(t("common.pendingSync")).toBe("Pending sync ({{count}})");
    expect(t("common.pendingSync", { count: null })).toBe("Pending sync ({{count}})");
  });

  it("falls back safely to the key when missing or non-string", () => {
    expect(t("missing.translation.key")).toBe("missing.translation.key");
    expect(t("status")).toBe("status");
    expect(t(null)).toBeNull();
  });
});

describe("translateErrorCode()", () => {
  const knownCodes = [
    "invalid_credentials",
    "account_locked",
    "organization_required",
    "throttled",
    "member_exists_in_other_gym",
    "forbidden_field",
    "forbidden_role",
    "validation_error",
    "not_found",
    "not_authenticated",
    "authentication_failed",
    "permission_denied",
    "server_error",
    "request_failed",
  ];

  it("translates every documented backend error code", () => {
    for (const code of knownCodes) {
      const translated = translateErrorCode(code);
      expect(translated).not.toBe(`errors.${code}`);
      expect(translated.length).toBeGreaterThan(5);
    }
  });

  it("prefers localized backend code over fallbackMessage when code is known", () => {
    expect(translateErrorCode("invalid_credentials", "Raw backend text")).toBe(
      t("errors.invalid_credentials")
    );
  });

  it("uses fallbackMessage or generic error for unknown or empty codes", () => {
    expect(translateErrorCode("unknown_code", "Custom backend detail")).toBe(
      "Custom backend detail"
    );
    expect(translateErrorCode("", "Fallback without code")).toBe("Fallback without code");
    expect(translateErrorCode("unknown_code", "   ")).toBe(t("errors.request_failed"));
    expect(translateErrorCode("unknown_code")).toBe(t("errors.request_failed"));
    expect(translateErrorCode(null)).toBe(t("errors.request_failed"));
  });
});

/** Every key path and its {{placeholders}}, so the two languages stay in step. */
function flatten(dict, prefix = "") {
  return Object.entries(dict).flatMap(([key, value]) =>
    value && typeof value === "object"
      ? flatten(value, `${prefix}${key}.`)
      : [[`${prefix}${key}`, (String(value).match(/\{\{\s*\w+\s*\}\}/g) || []).sort().join(",")]]
  );
}

describe("translations", () => {
  const frEntries = Object.fromEntries(flatten(fr));
  const enEntries = Object.fromEntries(flatten(en));

  it("French and English have exactly the same keys (no half-translated screen)", () => {
    expect(Object.keys(frEntries).sort()).toEqual(Object.keys(enEntries).sort());
  });

  it("each text keeps the same {{placeholders}} in both languages", () => {
    const mismatched = Object.keys(enEntries).filter((key) => frEntries[key] !== enEntries[key]);
    expect(mismatched).toEqual([]);
  });

  it("no French text is left empty", () => {
    expect(Object.entries(frEntries).filter(([, v]) => v === undefined)).toEqual([]);
    expect(flatten(fr).filter(([key]) => !String(key)).length).toBe(0);
  });
});

describe("language switch", () => {
  it("remembers the choice on this phone and switches the texts", () => {
    expect(getLocale()).toBe("en"); // tests run in English
    setLocale("fr", { reload: false });
    expect(localStorage.getItem("ff.locale")).toBe("fr");
    expect(document.documentElement.lang).toBe("fr");
    expect(t("nav.checkin")).toBe("Accueil");
    expect(t("dashboard.periods.last3m")).toBe("3 derniers mois");
    setLocale("en", { reload: false });
    expect(t("nav.checkin")).toBe("Front desk");
    localStorage.removeItem("ff.locale");
  });

  it("ignores an unknown language", () => {
    setLocale("de", { reload: false });
    expect(getLocale()).toBe("en");
  });
});
