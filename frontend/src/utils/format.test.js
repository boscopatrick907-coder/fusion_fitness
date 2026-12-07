import { describe, expect, it } from "vitest";

import {
  daysRemaining,
  formatDateDouala,
  formatDateTimeDouala,
  formatFCFA,
} from "./format.js";

describe("formatFCFA", () => {
  it("formats whole integers with regular ASCII spaces", () => {
    expect(formatFCFA(500)).toBe("500 FCFA");
    expect(formatFCFA(1500)).toBe("1 500 FCFA");
    expect(formatFCFA(15000)).toBe("15 000 FCFA");
    expect(formatFCFA(12500000)).toBe("12 500 000 FCFA");
    expect(formatFCFA(1250000000)).toBe("1 250 000 000 FCFA");
    expect(formatFCFA(0)).toBe("0 FCFA");
    expect(formatFCFA(-0)).toBe("0 FCFA");
    expect(formatFCFA(-500)).toBe("-500 FCFA");
    expect(formatFCFA(-15000)).toBe("-15 000 FCFA");
    expect(formatFCFA(-12500000)).toBe("-12 500 000 FCFA");

    // Verify regular ASCII space rather than NBSP (\u00a0 or \u202f)
    expect(formatFCFA(12500000)).not.toMatch(/[\u00a0\u202f]/);
  });

  it("rounds fractional numbers and parses numeric strings", () => {
    expect(formatFCFA(15000.6)).toBe("15 001 FCFA");
    expect(formatFCFA(-0.2)).toBe("0 FCFA");
    expect(formatFCFA("25000")).toBe("25 000 FCFA");
  });

  it("handles null, undefined, empty string, non-numeric, and non-finite inputs safely", () => {
    expect(formatFCFA(null)).toBe("0 FCFA");
    expect(formatFCFA(undefined)).toBe("0 FCFA");
    expect(formatFCFA("")).toBe("0 FCFA");
    expect(formatFCFA(Number.NaN)).toBe("0 FCFA");
    expect(formatFCFA(Number.POSITIVE_INFINITY)).toBe("0 FCFA");
    expect(formatFCFA(Number.NEGATIVE_INFINITY)).toBe("0 FCFA");
    expect(formatFCFA("not-a-number")).toBe("0 FCFA");
  });
});

describe("Africa/Douala date formatters", () => {
  it("formats ISO timestamps in Africa/Douala (UTC+1)", () => {
    // 23:30Z on Nov 30 is 00:30 on Dec 01 in Africa/Douala (+01:00).
    expect(formatDateDouala("2026-11-30T23:30:00Z")).toBe("01 Dec 2026");
    expect(formatDateTimeDouala("2026-11-30T23:30:00Z")).toBe("01 Dec 2026, 00:30");
    expect(formatDateTimeDouala("2026-11-30T14:30:00Z")).toBe("30 Nov 2026, 15:30");
  });

  it("formats YYYY-MM-DD dates and Date instances without timezone day shift", () => {
    expect(formatDateDouala("2026-11-30")).toBe("30 Nov 2026");
    expect(formatDateTimeDouala("2026-11-30")).toBe("30 Nov 2026, 00:00");
    expect(formatDateDouala(new Date("2026-11-30T12:00:00Z"))).toBe("30 Nov 2026");
  });

  it("returns em dash for invalid, non-string, or empty dates", () => {
    expect(formatDateDouala("")).toBe("—");
    expect(formatDateDouala("   ")).toBe("—");
    expect(formatDateDouala(null)).toBe("—");
    expect(formatDateDouala(undefined)).toBe("—");
    expect(formatDateDouala(12345)).toBe("—");
    expect(formatDateDouala(new Date("invalid"))).toBe("—");
    expect(formatDateTimeDouala("not-a-date")).toBe("—");
  });
});

describe("daysRemaining", () => {
  it("computes expired, expiring today, expiring soon, and active days in Africa/Douala", () => {
    // 2026-11-29T23:30:00Z is already 2026-11-30 in Africa/Douala (UTC+1).
    const refDoualaNov30 = new Date("2026-11-29T23:30:00Z");

    expect(daysRemaining("2026-11-30", refDoualaNov30)).toBe(0); // expiring today
    expect(daysRemaining("2026-12-03", refDoualaNov30)).toBe(3); // expiring soon
    expect(daysRemaining("2026-12-07", refDoualaNov30)).toBe(7); // expiring soon boundary
    expect(daysRemaining("2026-12-30", refDoualaNov30)).toBe(30); // active
    expect(daysRemaining("2026-11-29", refDoualaNov30)).toBe(-1); // expired yesterday
    expect(daysRemaining("2026-11-28", refDoualaNov30)).toBe(-2); // expired

    // ISO end date crossing UTC midnight into 2026-12-01 in Africa/Douala
    expect(daysRemaining("2026-11-30T23:30:00Z", refDoualaNov30)).toBe(1);
  });

  it("returns null for invalid endDateStr or invalid referenceDate", () => {
    expect(daysRemaining("")).toBeNull();
    expect(daysRemaining(null)).toBeNull();
    expect(daysRemaining("invalid", new Date())).toBeNull();
    expect(daysRemaining("2026-11-30", new Date("invalid"))).toBeNull();
    expect(daysRemaining("2026-11-30", "2026-11-30")).toBeNull();
  });
});

describe("payments grouped by day (Yaoundé time)", () => {
  it("groups newest-first payments by day and totals only valid ones", async () => {
    const { groupByDoualaDay } = await import("./format.js");
    const groups = groupByDoualaDay([
      { created_at: "2026-12-07T09:00:00Z", amount: 15000, status: "valid" },
      { created_at: "2026-12-07T07:30:00Z", amount: 2000, status: "cancelled" },
      // 23:30 UTC on the 5th is already the 6th in Yaoundé (UTC+1).
      { created_at: "2026-12-05T23:30:00Z", amount: 2500, status: "valid" },
    ]);
    expect(groups.map((g) => [g.day, g.items.length, g.total])).toEqual([
      ["2026-12-07", 2, 15000],
      ["2026-12-06", 1, 2500],
    ]);
  });

  it("names today and yesterday, then the weekday and date", async () => {
    const { dayHeading } = await import("./format.js");
    const now = new Date("2026-12-07T12:00:00Z");
    const labels = { today: "Today", yesterday: "Yesterday" };
    expect(dayHeading("2026-12-07", now, labels)).toBe("Today");
    expect(dayHeading("2026-12-06", now, labels)).toBe("Yesterday");
    expect(dayHeading("2026-12-05", now, labels)).toMatch(/^Saturday 5 Dec/);
  });
});
