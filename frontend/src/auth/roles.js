import {
  CreditCard,
  Dumbbell,
  LayoutDashboard,
  MoreHorizontal,
  QrCode,
  ShoppingBag,
  UserCog,
  Users,
} from "lucide-react";
import { createElement } from "react";

import { t } from "../i18n/index.js";

export const ROLES = {
  OWNER: "owner",
  MAIN_MANAGER: "main_manager",
  SERVICE_MANAGER: "service_manager",
  MEMBER: "member",
};

export const STAFF_ROLES = [
  ROLES.OWNER,
  ROLES.MAIN_MANAGER,
  ROLES.SERVICE_MANAGER,
];

/**
 * True for staff accounts allowed in the staff/owner management app (not phase 2 members).
 */
export function isStaffUser(user) {
  return Boolean(user && STAFF_ROLES.includes(user.role));
}

function createNavIcon(IconComponent) {
  return createElement(IconComponent, {
    size: 20,
    strokeWidth: 2.2,
    "aria-hidden": "true",
  });
}

/**
 * True only when a service_manager is exclusively assigned to daily-sales services
 * (e.g. cafeteria or laundry) and has at least one assigned service.
 */
export function isDailySalesOnlyManager(user) {
  return (
    user?.role === ROLES.SERVICE_MANAGER &&
    Array.isArray(user.services) &&
    user.services.length > 0 &&
    user.services.every((service) => service?.type === "daily_sales")
  );
}

/**
 * True for roles that can access member/subscription/payment operations.
 */
export function canAccessSubscriptionOps(user) {
  if (!user) return false;
  if (user.role === ROLES.OWNER || user.role === ROLES.MAIN_MANAGER) {
    return true;
  }
  if (user.role === ROLES.SERVICE_MANAGER) {
    return !isDailySalesOnlyManager(user);
  }
  return false;
}

/**
 * True for staff roles allowed to create, edit, or regenerate QR passes for members.
 * Owners have read-only access to members; daily-sales-only service managers have no access.
 */
export function canWriteMembers(user) {
  if (!user) return false;
  if (user.role === ROLES.MAIN_MANAGER) {
    return true;
  }
  if (user.role === ROLES.SERVICE_MANAGER) {
    return !isDailySalesOnlyManager(user);
  }
  return false;
}

/**
 * True when the user can create, edit, or deactivate services and full plan details.
 */
export function canManageCatalog(user) {
  return Boolean(user && user.role === ROLES.MAIN_MANAGER);
}

/**
 * True when the user may update only the price field of existing plans.
 */
export function canEditPlanPriceOnly(user) {
  return Boolean(user && user.role === ROLES.OWNER);
}

/**
 * Return the staff role this user may create (`main_manager` for owner, `service_manager` for main_manager).
 */
export function getCreatableStaffRole(user) {
  if (!user) return null;
  if (user.role === ROLES.OWNER) return ROLES.MAIN_MANAGER;
  if (user.role === ROLES.MAIN_MANAGER) return ROLES.SERVICE_MANAGER;
  return null;
}

/**
 * True when `actor` has permission to edit, reset PIN, unlock, or deactivate `target`.
 */
export function canManageStaffMember(actor, target) {
  if (!actor || !target) return false;
  return (
    (actor.role === ROLES.OWNER && target.role === ROLES.MAIN_MANAGER) ||
    (actor.role === ROLES.MAIN_MANAGER && target.role === ROLES.SERVICE_MANAGER)
  );
}

/**
 * True when the user can sell or renew subscriptions (`main_manager` or subscription `service_manager`).
 */
export function canWriteSubscriptions(user) {
  return canWriteMembers(user);
}

/**
 * True when the user may cancel recorded payments (`main_manager` only).
 */
export function canCancelPayments(user) {
  return Boolean(user && user.role === ROLES.MAIN_MANAGER);
}

/**
 * True when the user may record one-off hall rental payments (`main_manager`
 * or `service_manager` assigned to at least one `rental` service).
 */
export function canRecordRentals(user) {
  if (!user) return false;
  if (user.role === ROLES.MAIN_MANAGER) return true;
  if (user.role === ROLES.SERVICE_MANAGER) {
    return (
      Array.isArray(user.services) &&
      user.services.some((service) => service?.type === "rental")
    );
  }
  return false;
}

/**
 * True when the user may enter or close daily sales (`main_manager` or `service_manager` with daily-sales services).
 */
export function canEnterDailySales(user) {
  if (!user) return false;
  if (user.role === ROLES.MAIN_MANAGER) return true;
  if (user.role === ROLES.SERVICE_MANAGER) {
    return (
      Array.isArray(user.services) &&
      user.services.some((service) => service?.type === "daily_sales")
    );
  }
  return false;
}

/**
 * True when the user may correct a closed daily-sales entry (`main_manager` only).
 */
export function canEditClosedDailySale(user) {
  return Boolean(user && user.role === ROLES.MAIN_MANAGER);
}

/**
 * Resolve the default landing route after authentication based on role and assigned services.
 */
export function getDefaultRouteForUser(user) {
  if (!user) return "/login";

  switch (user.role) {
    case ROLES.OWNER:
    case ROLES.MAIN_MANAGER:
      return "/dashboard";
    case ROLES.SERVICE_MANAGER:
      return isDailySalesOnlyManager(user) ? "/sales" : "/checkin";
    default:
      return "/login";
  }
}

/**
 * Resolve a safe post-login redirect path from router state, ignoring "/" and "/login".
 */
export function getSafeRedirectTarget(location, user) {
  const fromPath = location?.state?.from?.pathname;
  const isSafePath =
    typeof fromPath === "string" &&
    fromPath.startsWith("/") &&
    !/^\/[\\/]/.test(fromPath) &&
    fromPath !== "/" &&
    !fromPath.startsWith("/login");

  return isSafePath ? fromPath : getDefaultRouteForUser(user);
}

/**
 * Build role-aware bottom navigation items (max 5 items for 390px mobile screens).
 */
export function getNavItemsForUser(user) {
  if (!user) return [];

  if (user.role === ROLES.OWNER) {
    return [
      {
        to: "/dashboard",
        label: t("nav.dashboard"),
        icon: createNavIcon(LayoutDashboard),
      },
      {
        to: "/members",
        label: t("nav.members"),
        icon: createNavIcon(Users),
      },
      {
        to: "/payments",
        label: t("nav.payments"),
        icon: createNavIcon(CreditCard),
      },
      {
        to: "/services",
        label: t("nav.services"),
        icon: createNavIcon(Dumbbell),
      },
      {
        to: "/staff",
        label: t("nav.staff"),
        icon: createNavIcon(UserCog),
      },
    ];
  }

  if (user.role === ROLES.MAIN_MANAGER) {
    // Five items fit a 390px phone. The main manager has seven places to go,
    // so the less frequent ones live behind "More" (see getMoreItemsForUser).
    return [
      {
        to: "/dashboard",
        label: t("nav.dashboard"),
        icon: createNavIcon(LayoutDashboard),
      },
      {
        to: "/checkin",
        label: t("nav.checkin"),
        icon: createNavIcon(QrCode),
      },
      {
        to: "/members",
        label: t("nav.members"),
        icon: createNavIcon(Users),
      },
      {
        to: "/payments",
        label: t("nav.payments"),
        icon: createNavIcon(CreditCard),
      },
      {
        to: "/more",
        label: t("nav.more"),
        icon: createNavIcon(MoreHorizontal),
        // Stay highlighted while on one of the pages listed under "More".
        activePaths: ["/more", "/sales", "/services", "/staff"],
      },
    ];
  }

  if (user.role === ROLES.SERVICE_MANAGER) {
    if (isDailySalesOnlyManager(user)) {
      return [
        {
          to: "/sales",
          label: t("nav.sales"),
          icon: createNavIcon(ShoppingBag),
        },
      ];
    }

    return [
      {
        to: "/checkin",
        label: t("nav.checkin"),
        icon: createNavIcon(QrCode),
      },
      {
        to: "/members",
        label: t("nav.members"),
        icon: createNavIcon(Users),
      },
      {
        to: "/payments",
        label: t("nav.payments"),
        icon: createNavIcon(CreditCard),
      },
    ];
  }

  return [];
}

/**
 * Pages reached from the "More" tab (main manager: the ones that do not fit
 * in the five-item bottom bar).
 */
export function getMoreItemsForUser(user) {
  if (!user || user.role !== ROLES.MAIN_MANAGER) return [];
  return [
    {
      to: "/sales",
      label: t("nav.sales"),
      description: t("more.salesHint"),
      icon: createNavIcon(ShoppingBag),
    },
    {
      to: "/services",
      label: t("nav.services"),
      description: t("more.servicesHint"),
      icon: createNavIcon(Dumbbell),
    },
    {
      to: "/staff",
      label: t("nav.staff"),
      description: t("more.staffHint"),
      icon: createNavIcon(UserCog),
    },
  ];
}
