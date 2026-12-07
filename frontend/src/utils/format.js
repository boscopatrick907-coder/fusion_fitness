import { getIntlLocale } from "../i18n/index.js";

/**
 * Cameroon-specific display formatters:
 * - Whole-integer FCFA currency with regular ASCII spaces ("15 000 FCFA")
 * - Dates and timestamps fixed to Africa/Douala timezone
 * - Calendar days remaining calculated in Africa/Douala
 */

const DOUALA_TIME_ZONE = "Africa/Douala";
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Format an integer FCFA amount with regular ASCII space thousands separators.
 * Normalizes Intl's non-breaking spaces (\u00a0 / \u202f) so DOM text and tests
 * are 100% deterministic across browsers and Node ICU builds.
 */
/** "172 500": an amount without the currency, for big serif numbers with a small FCFA label. */
export function formatAmount(amount) {
  const whole = Math.round(Number(amount) || 0);
  return new Intl.NumberFormat("fr-FR", { useGrouping: true, maximumFractionDigits: 0 })
    .format(whole)
    .replace(/\u202f|\u00a0/g, " ");
}

export function formatFCFA(amount) {
  if (amount === null || amount === undefined || amount === "") {
    return "0 FCFA";
  }

  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) {
    return "0 FCFA";
  }

  const whole = Math.round(numeric);
  if (whole === 0) {
    return "0 FCFA";
  }

  const sign = whole < 0 ? "-" : "";
  const formattedAbs = new Intl.NumberFormat("fr-FR", {
    useGrouping: true,
    maximumFractionDigits: 0,
  })
    .format(Math.abs(whole))
    .replace(/[\u00a0\u202f]/g, " ");

  return `${sign}${formattedAbs} FCFA`;
}

/**
 * Parse either a Date, an ISO timestamp, or a `YYYY-MM-DD` date string.
 * For `YYYY-MM-DD`, anchor at midnight Africa/Douala (+01:00) so day boundaries
 * never shift across client timezones.
 */
function parseDateValue(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  if (DATE_ONLY_PATTERN.test(trimmed)) {
    const parsedDateOnly = new Date(`${trimmed}T00:00:00+01:00`);
    return Number.isNaN(parsedDateOnly.getTime()) ? null : parsedDateOnly;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Format a date or ISO timestamp in `Africa/Douala` (e.g. "30 Nov 2026").
 */
export function formatDateDouala(value) {
  const date = parseDateValue(value);
  if (!date) {
    return "—";
  }

  return new Intl.DateTimeFormat(getIntlLocale(), {
    timeZone: DOUALA_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
    .format(date)
    .replace(/[\u00a0\u202f]/g, " ");
}

/**
 * Format an ISO timestamp with 24h time in `Africa/Douala` (e.g. "30 Nov 2026, 14:30").
 */
export function formatDateTimeDouala(value) {
  const date = parseDateValue(value);
  if (!date) {
    return "—";
  }

  return new Intl.DateTimeFormat(getIntlLocale(), {
    timeZone: DOUALA_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(date)
    .replace(/[\u00a0\u202f]/g, " ");
}

/**
 * Extract the calendar { year, month, day } of a Date in Africa/Douala.
 */
function getDoualaCalendarParts(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: DOUALA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(lookup.year),
    month: Number(lookup.month),
    day: Number(lookup.day),
  };
}

/**
 * Compute integer calendar days remaining between `referenceDate`'s Africa/Douala
 * calendar date and `endDateStr` (`YYYY-MM-DD` or ISO string).
 * Returns negative when expired, `0` when expiring today, positive otherwise, or `null` if invalid.
 */
/** "07:37" in Douala time, for "Updated …" notes on screens that show the day elsewhere. */
export function formatTimeDouala(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(getIntlLocale(), {
    timeZone: "Africa/Douala",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function daysRemaining(endDateStr, referenceDate = new Date()) {
  if (!endDateStr || !(referenceDate instanceof Date) || Number.isNaN(referenceDate.getTime())) {
    return null;
  }

  let endParts;
  const trimmed = typeof endDateStr === "string" ? endDateStr.trim() : "";
  const dateOnlyMatch = DATE_ONLY_PATTERN.exec(trimmed);

  if (dateOnlyMatch) {
    endParts = {
      year: Number(dateOnlyMatch[1]),
      month: Number(dateOnlyMatch[2]),
      day: Number(dateOnlyMatch[3]),
    };
  } else {
    const parsedEnd = parseDateValue(endDateStr);
    if (!parsedEnd) {
      return null;
    }
    endParts = getDoualaCalendarParts(parsedEnd);
  }

  const refParts = getDoualaCalendarParts(referenceDate);
  const endUtcMs = Date.UTC(endParts.year, endParts.month - 1, endParts.day);
  const refUtcMs = Date.UTC(refParts.year, refParts.month - 1, refParts.day);

  return Math.round((endUtcMs - refUtcMs) / 86_400_000);
}

/**
 * Derive 1-2 uppercase initials from a member's full name for avatar badges.
 */
export function getInitials(name) {
  const cleaned = String(name || "").trim();
  if (!cleaned) return "?";

  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return `${parts[0][0] || ""}${parts[parts.length - 1][0] || ""}`.toUpperCase();
}

/**
 * Preview a subscription's new YYYY-MM-DD end date using Africa/Douala calendar rules:
 * if still active (`daysRemaining >= 0`), extends from `currentEndDate`; otherwise from today.
 */
export function previewRenewalEndDate(
  currentEndDate,
  durationDays,
  referenceDate = new Date()
) {
  const days = Number(durationDays);
  if (!Number.isFinite(days) || days < 1) {
    return "";
  }

  let baseParts = getDoualaCalendarParts(referenceDate);
  if (currentEndDate) {
    const remaining = daysRemaining(currentEndDate, referenceDate);
    if (remaining !== null && remaining >= 0) {
      const dateOnlyMatch = DATE_ONLY_PATTERN.exec(String(currentEndDate).trim());
      if (dateOnlyMatch) {
        baseParts = {
          year: Number(dateOnlyMatch[1]),
          month: Number(dateOnlyMatch[2]),
          day: Number(dateOnlyMatch[3]),
        };
      } else {
        const parsed = parseDateValue(currentEndDate);
        if (parsed) {
          baseParts = getDoualaCalendarParts(parsed);
        }
      }
    }
  }

  const endUtc = new Date(
    Date.UTC(baseParts.year, baseParts.month - 1, baseParts.day + Math.round(days))
  );
  const yyyy = endUtc.getUTCFullYear();
  const mm = String(endUtc.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(endUtc.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Return today's YYYY-MM-DD date string in Africa/Douala timezone.
 */
export function getTodayIsoDouala(referenceDate = new Date()) {
  const parts = getDoualaCalendarParts(referenceDate);
  const yyyy = parts.year;
  const mm = String(parts.month).padStart(2, "0");
  const dd = String(parts.day).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Group a newest-first list by its day in Yaoundé time: [{ day, items, total }].
 * `total` counts valid payments only (a cancelled one stays visible, not counted).
 */
export function groupByDoualaDay(items, dateKey = "created_at") {
  const groups = [];
  for (const item of items) {
    const day = getTodayIsoDouala(new Date(item[dateKey]));
    let group = groups[groups.length - 1];
    if (!group || group.day !== day) {
      group = { day, items: [], total: 0 };
      groups.push(group);
    }
    group.items.push(item);
    if (item.status !== "cancelled") group.total += Number(item.amount) || 0;
  }
  return groups;
}

/** "Aujourd'hui", "Hier", or "samedi 5 déc." for a YYYY-MM-DD day in Yaoundé. */
export function dayHeading(isoDay, referenceDate = new Date(), labels = {}) {
  const today = getTodayIsoDouala(referenceDate);
  const yesterday = getTodayIsoDouala(new Date(referenceDate.getTime() - 86400000));
  if (isoDay === today) return labels.today || "Today";
  if (isoDay === yesterday) return labels.yesterday || "Yesterday";
  const [y, m, d] = isoDay.split("-").map(Number);
  const text = new Intl.DateTimeFormat(getIntlLocale(), {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "short",
    ...(y !== Number(today.slice(0, 4)) ? { year: "numeric" } : {}),
  }).format(new Date(Date.UTC(y, m - 1, d)));
  return text.charAt(0).toUpperCase() + text.slice(1);
}
