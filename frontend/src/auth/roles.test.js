import { describe, expect, it } from "vitest";

import { mockUsers } from "../mocks/handlers.js";
import {
  ROLES,
  canAccessSubscriptionOps,
  getDefaultRouteForUser,
  getMoreItemsForUser,
  getNavItemsForUser,
  getSafeRedirectTarget,
  isDailySalesOnlyManager,
  isStaffUser,
} from "./roles.js";

const step1ServiceManagerUndefined = {
  id: 9,
  name: "Step One Manager",
  role: ROLES.SERVICE_MANAGER,
};

const step1ServiceManagerEmpty = {
  id: 10,
  name: "Step One Empty Services",
  role: ROLES.SERVICE_MANAGER,
  services: [],
};

const memberUser = {
  id: 5,
  name: "Member User",
  role: ROLES.MEMBER,
};

describe("roles helpers", () => {
  it("identifies daily-sales-only service managers accurately", () => {
    expect(isDailySalesOnlyManager(mockUsers.sales_manager)).toBe(true);
    expect(isDailySalesOnlyManager(mockUsers.service_manager)).toBe(false);
    expect(isDailySalesOnlyManager(mockUsers.owner)).toBe(false);
    expect(isDailySalesOnlyManager(mockUsers.main_manager)).toBe(false);
    expect(isDailySalesOnlyManager(memberUser)).toBe(false);
    expect(isDailySalesOnlyManager(null)).toBe(false);

    // Step 1 service_manager whose services property is undefined or [] is NOT daily-sales-only
    expect(isDailySalesOnlyManager(step1ServiceManagerUndefined)).toBe(false);
    expect(isDailySalesOnlyManager(step1ServiceManagerEmpty)).toBe(false);

    // Mixed subscription + daily_sales manager can still access subscription ops
    expect(
      isDailySalesOnlyManager({
        id: 11,
        role: ROLES.SERVICE_MANAGER,
        services: [
          { id: 1, name: "Weight Room", type: "subscription" },
          { id: 2, name: "Cafeteria", type: "daily_sales" },
        ],
      })
    ).toBe(false);
  });

  it("computes canAccessSubscriptionOps by role and services", () => {
    expect(canAccessSubscriptionOps(mockUsers.owner)).toBe(true);
    expect(canAccessSubscriptionOps(mockUsers.main_manager)).toBe(true);
    expect(canAccessSubscriptionOps(mockUsers.service_manager)).toBe(true);
    expect(canAccessSubscriptionOps(step1ServiceManagerUndefined)).toBe(true);
    expect(canAccessSubscriptionOps(step1ServiceManagerEmpty)).toBe(true);
    expect(canAccessSubscriptionOps(mockUsers.sales_manager)).toBe(false);
    expect(canAccessSubscriptionOps(memberUser)).toBe(false);
    expect(canAccessSubscriptionOps(null)).toBe(false);
  });

  it("resolves default route per role", () => {
    expect(getDefaultRouteForUser(mockUsers.owner)).toBe("/dashboard");
    expect(getDefaultRouteForUser(mockUsers.main_manager)).toBe("/dashboard");
    expect(getDefaultRouteForUser(mockUsers.service_manager)).toBe("/checkin");
    expect(getDefaultRouteForUser(step1ServiceManagerUndefined)).toBe("/checkin");
    expect(getDefaultRouteForUser(step1ServiceManagerEmpty)).toBe("/checkin");
    expect(getDefaultRouteForUser(mockUsers.sales_manager)).toBe("/sales");
    expect(getDefaultRouteForUser(memberUser)).toBe("/login");
    expect(getDefaultRouteForUser(null)).toBe("/login");
  });

  it("builds max-5 bottom navigation items per role", () => {
    const ownerNav = getNavItemsForUser(mockUsers.owner);
    expect(ownerNav.length).toBeLessThanOrEqual(5);
    expect(ownerNav.map((item) => item.to)).toEqual([
      "/dashboard",
      "/members",
      "/payments",
      "/more",
    ]);

    const mainManagerNav = getNavItemsForUser(mockUsers.main_manager);
    expect(mainManagerNav.length).toBeLessThanOrEqual(5);
    // The door first: most of the day happens at Accueil.
    expect(mainManagerNav.map((item) => item.to)).toEqual([
      "/checkin",
      "/members",
      "/payments",
      "/dashboard",
      "/more",
    ]);
    // Nothing the main manager manages is unreachable: the rest is under "More".
    expect(getMoreItemsForUser(mockUsers.main_manager).map((item) => item.to)).toEqual([
      "/relances",
      "/sales",
      "/services",
      "/staff",
    ]);
    expect(getMoreItemsForUser(mockUsers.owner).map((item) => item.to)).toEqual(["/relances", "/sales", "/services", "/staff"]);

    // A coach has the door and their members, never a money screen.
    const coachNav = getNavItemsForUser({ id: 9, role: "coach", services: [{ id: 3, type: "subscription" }] });
    expect(coachNav.map((item) => item.to)).toEqual(["/checkin", "/members"]);

    const serviceManagerNav = getNavItemsForUser(mockUsers.service_manager);
    expect(serviceManagerNav.length).toBeLessThanOrEqual(5);
    expect(serviceManagerNav.map((item) => item.to)).toEqual([
      "/checkin",
      "/members",
      "/payments",
    ]);

    expect(
      getNavItemsForUser(step1ServiceManagerUndefined).map((item) => item.to)
    ).toEqual(["/checkin", "/members", "/payments"]);
    expect(
      getNavItemsForUser(step1ServiceManagerEmpty).map((item) => item.to)
    ).toEqual(["/checkin", "/members", "/payments"]);

    const salesManagerNav = getNavItemsForUser(mockUsers.sales_manager);
    expect(salesManagerNav.length).toBeLessThanOrEqual(5);
    expect(salesManagerNav.map((item) => item.to)).toEqual(["/sales"]);

    expect(getNavItemsForUser(memberUser)).toEqual([]);
    expect(getNavItemsForUser(null)).toEqual([]);
  });

  it("resolves safe post-login redirect targets and ignores unsafe or root/login origins", () => {
    expect(
      getSafeRedirectTarget({ state: { from: { pathname: "/members" } } }, mockUsers.owner)
    ).toBe("/members");
    expect(
      getSafeRedirectTarget(
        { state: { from: { pathname: "/payments" } } },
        mockUsers.service_manager
      )
    ).toBe("/payments");

    // Ignores "/" and "/login" and falls back to role home
    expect(
      getSafeRedirectTarget({ state: { from: { pathname: "/" } } }, mockUsers.owner)
    ).toBe("/dashboard");
    expect(
      getSafeRedirectTarget(
        { state: { from: { pathname: "/login" } } },
        mockUsers.service_manager
      )
    ).toBe("/checkin");
    expect(
      getSafeRedirectTarget(undefined, mockUsers.sales_manager)
    ).toBe("/sales");

    // Ignores open-redirect / protocol-relative / non-string paths
    expect(
      getSafeRedirectTarget(
        { state: { from: { pathname: "//evil.example" } } },
        mockUsers.owner
      )
    ).toBe("/dashboard");
    expect(
      getSafeRedirectTarget(
        { state: { from: { pathname: "/\\evil.example" } } },
        mockUsers.owner
      )
    ).toBe("/dashboard");
    expect(
      getSafeRedirectTarget(
        { state: { from: { pathname: "/login/callback" } } },
        mockUsers.owner
      )
    ).toBe("/dashboard");
    expect(isStaffUser(mockUsers.owner)).toBe(true);
    expect(isStaffUser(memberUser)).toBe(false);
    expect(isStaffUser(null)).toBe(false);
    expect(
      getSafeRedirectTarget(
        { state: { from: { pathname: "https://evil.example/members" } } },
        mockUsers.main_manager
      )
    ).toBe("/dashboard");
    expect(
      getSafeRedirectTarget({ state: { from: { pathname: 123 } } }, memberUser)
    ).toBe("/login");
    expect(
      getSafeRedirectTarget({ state: { from: { pathname: "/members" } } }, null)
    ).toBe("/members");
    expect(getSafeRedirectTarget(null, null)).toBe("/login");
  });
});
