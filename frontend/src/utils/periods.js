/**
 * Periods for the owner's dashboard menu. All dates are ISO "YYYY-MM-DD" days
 * in Yaoundé time; both ends are included, exactly as the server counts them.
 */
import { shiftIsoDate } from "../components/DayStepper.jsx";

export const PERIOD_PRESETS = [
  "today",
  "yesterday",
  "last7",
  "this_month",
  "last_month",
  "last3m",
  "last6m",
  "this_year",
  "last12m",
  "custom",
];

function parts(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
}

function iso(y, m, d) {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function lastDayOfMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** The same day `months` months earlier, clamped (31 May minus 3 months -> 28/29 Feb). */
export function shiftMonths(isoDate, months) {
  const { y, m, d } = parts(isoDate);
  const total = y * 12 + (m - 1) - months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return iso(ny, nm, Math.min(d, lastDayOfMonth(ny, nm)));
}

/**
 * { from, to } for a preset, relative to `today` (ISO). "Last 3 months" ends
 * today and starts the day after the same date 3 months ago, so it is exactly
 * three calendar months long (6 Sep .. 5 Dec).
 */
export function presetRange(preset, today) {
  const { y, m } = parts(today);
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const day = shiftIsoDate(today, -1);
      return { from: day, to: day };
    }
    case "last7":
      return { from: shiftIsoDate(today, -6), to: today };
    case "this_month":
      return { from: iso(y, m, 1), to: today };
    case "last_month": {
      const py = m === 1 ? y - 1 : y;
      const pm = m === 1 ? 12 : m - 1;
      return { from: iso(py, pm, 1), to: iso(py, pm, lastDayOfMonth(py, pm)) };
    }
    case "last3m":
      return { from: shiftIsoDate(shiftMonths(today, 3), 1), to: today };
    case "last6m":
      return { from: shiftIsoDate(shiftMonths(today, 6), 1), to: today };
    case "this_year":
      return { from: iso(y, 1, 1), to: today };
    case "last12m":
      return { from: shiftIsoDate(shiftMonths(today, 12), 1), to: today };
    default:
      return null; // custom: chosen by hand
  }
}

/** Number of days in an inclusive range. */
export function daysInRange(from, to) {
  const a = parts(from);
  const b = parts(to);
  const ms = Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d);
  return Math.round(ms / 86400000) + 1;
}
