import { describe, expect, it } from "vitest";

import { pickScannedRow } from "./syncEngine.js";

// 7 Dec 2026, noon in Yaoundé.
const TODAY = new Date("2026-12-07T11:00:00Z");
const row = (service_id, end_date, extra = {}) => ({ service_id, end_date, status: "active", member: 1, ...extra });

describe("pickScannedRow: a scanned pass is recognised at any door this person works", () => {
  it("uses the selected door when the subscription is valid there", () => {
    const rows = [row(1, "2026-12-20"), row(2, "2027-01-30")];
    expect(pickScannedRow(rows, 1, [1, 2], TODAY).service_id).toBe(1);
  });

  it("finds a member of another room instead of saying 'unknown QR code'", () => {
    // Door "Gym / Fitness" (1) is selected; the member trains in "Musculation" (2).
    const rows = [row(2, "2026-12-20")];
    expect(pickScannedRow(rows, 1, [1, 2], TODAY).service_id).toBe(2);
  });

  it("prefers a valid subscription elsewhere over an expired one here", () => {
    const rows = [row(1, "2026-11-01"), row(2, "2026-12-20")];
    expect(pickScannedRow(rows, 1, [1, 2], TODAY).service_id).toBe(2);
  });

  it("returns the expired line so the red screen says 'expired', not 'unknown'", () => {
    const rows = [row(1, "2026-11-01")];
    expect(pickScannedRow(rows, 1, [1, 2], TODAY).end_date).toBe("2026-11-01");
  });

  it("ignores doors this person does not work, and returns null when unknown", () => {
    expect(pickScannedRow([row(9, "2026-12-20")], 1, [1, 2], TODAY)).toBeNull();
    expect(pickScannedRow([], 1, [1, 2], TODAY)).toBeNull();
  });
});
