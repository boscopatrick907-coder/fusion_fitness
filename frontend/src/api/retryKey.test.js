import { describe, expect, it } from "vitest";

import { describeCancelEffect } from "../pages/PaymentsPage.jsx";
import { createRetryKeys, newRetryKey } from "./retryKey.js";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("request ids for payments (client_uuid)", () => {
  it("makes valid version 4 UUIDs, as the server expects", () => {
    expect(newRetryKey()).toMatch(UUID_V4);
  });

  it("reuses the id when the same payment is sent again (a retry)", () => {
    const keys = createRetryKeys();
    const first = keys.keyFor({ member: 3, plan: 1, method: "cash" });
    expect(keys.keyFor({ member: 3, plan: 1, method: "cash" })).toBe(first);
  });

  it("uses a new id when staff change the payment before retrying", () => {
    const keys = createRetryKeys();
    const first = keys.keyFor({ member: 3, plan: 1, method: "cash" });
    expect(keys.keyFor({ member: 3, plan: 2, method: "cash" })).not.toBe(first);
  });

  it("uses a new id for the next payment once one is confirmed", () => {
    const keys = createRetryKeys();
    const payload = { member: 3, plan: 1, method: "cash" };
    const first = keys.keyFor(payload);
    keys.confirmed();
    // Same member, same plan, but a second real sale: must not be swallowed.
    expect(keys.keyFor(payload)).not.toBe(first);
  });
});

describe("cancel warning wording (from the server's cancel_effect)", () => {
  const payment = { member_name: "Awa", service_name: "Judo" };
  const effect = (action, after) => ({
    action,
    subscription: 7,
    end_date_before: "2027-03-03",
    end_date_after: after,
  });

  it("says the subscription is cancelled when this was its only payment", () => {
    expect(describeCancelEffect(payment, effect("cancel_subscription", null))).toBe(
      "This also cancels Awa's Judo subscription."
    );
  });

  it("says the end date goes back for the latest renewal", () => {
    expect(describeCancelEffect(payment, effect("restore_end_date", "2027-02-01"))).toMatch(
      /latest renewal: Awa's Judo end date goes back from 03 Mar 2027 to 01 Feb 2027/
    );
  });

  it("says the days are removed for an older payment", () => {
    expect(describeCancelEffect(payment, effect("remove_days", "2027-02-01"))).toMatch(
      /days this payment paid for: Awa's Judo end date moves from 03 Mar 2027 to 01 Feb 2027/
    );
  });

  it("says nothing for rentals, cancelled payments or no change", () => {
    expect(describeCancelEffect(payment, null)).toBe("");
    expect(describeCancelEffect(payment, effect("none", "2027-03-03"))).toBe("");
  });
});
