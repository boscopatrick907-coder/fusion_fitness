import { useQueryClient } from "@tanstack/react-query";
import { useLiveQuery } from "dexie-react-hooks";
import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { Navigate, Outlet, Route, Routes, useNavigate } from "react-router-dom";

import { logoutApi } from "./api/auth.js";
import {
  PublicOnlyRoute,
  RequireAuth,
  RequireRole,
} from "./auth/RouteGuards.jsx";
import {
  ROLES,
  getDefaultRouteForUser,
  getNavItemsForUser,
} from "./auth/roles.js";
import { useSessionStore } from "./auth/sessionStore.js";
import AccountMenu from "./components/AccountMenu.jsx";
import BrandedLoader from "./components/BrandedLoader.jsx";
import InstallPrompt from "./components/InstallPrompt.jsx";
import { AppShell, useToastStore } from "./components/index.js";
import { t } from "./i18n/index.js";
import { db } from "./offline/db.js";
import { flushCheckinQueue } from "./offline/syncEngine.js";
// Login and the door load with the app: they must work at once, even on a
// weak connection. Other pages load when first opened (smaller first visit on
// mobile data); the service worker still keeps them all for offline use.
import CheckInPage from "./pages/CheckInPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";

const DailySalesPage = lazy(() => import("./pages/DailySalesPage.jsx"));
const DashboardPage = lazy(() => import("./pages/DashboardPage.jsx"));
const FollowUpsPage = lazy(() => import("./pages/FollowUpsPage.jsx"));
const DesignSystemPage = lazy(() => import("./pages/DesignSystemPage.jsx"));
const MemberProfilePage = lazy(() => import("./pages/MemberProfilePage.jsx"));
const MembersPage = lazy(() => import("./pages/MembersPage.jsx"));
const MorePage = lazy(() => import("./pages/MorePage.jsx"));
const PaymentsPage = lazy(() => import("./pages/PaymentsPage.jsx"));
const QuickSubscribePage = lazy(() => import("./pages/QuickSubscribePage.jsx"));
const ServicesPage = lazy(() => import("./pages/ServicesPage.jsx"));
const StaffPage = lazy(() => import("./pages/StaffPage.jsx"));

function RouteFallback() {
  return <BrandedLoader />;
}

function RoleHomeRedirect() {
  const user = useSessionStore((state) => state.user);
  return <Navigate to={getDefaultRouteForUser(user)} replace />;
}

function ProtectedLayout() {
  const token = useSessionStore((state) => state.token);
  const user = useSessionStore((state) => state.user);
  const clearSession = useSessionStore((state) => state.clearSession);

  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const addToast = useToastStore((state) => state.addToast);

  const pendingCount = useLiveQuery(
    () => db.checkinQueue.where("status").equals("pending").count(),
    [],
    0
  );

  const handleGlobalSync = useCallback(async () => {
    if (!token || isSyncingQueue) return;
    setIsSyncingQueue(true);
    try {
      await flushCheckinQueue(token);
    } catch {
      // Pending check-ins stay queued in Dexie until connectivity recovers.
    } finally {
      setIsSyncingQueue(false);
    }
  }, [token, isSyncingQueue]);

  useEffect(() => {
    function handleReconnectOrFocus() {
      if (
        token &&
        pendingCount > 0 &&
        (typeof navigator === "undefined" || navigator.onLine)
      ) {
        handleGlobalSync();
      }
    }

    window.addEventListener("online", handleReconnectOrFocus);
    window.addEventListener("focus", handleReconnectOrFocus);
    return () => {
      window.removeEventListener("online", handleReconnectOrFocus);
      window.removeEventListener("focus", handleReconnectOrFocus);
    };
  }, [token, pendingCount, handleGlobalSync]);

  const navItems = getNavItemsForUser(user).map((item) =>
    item.to === "/checkin" ? { ...item, badge: pendingCount } : item
  );

  async function handleSignOut() {
    if (isSigningOut) return;
    setIsSigningOut(true);

    try {
      if (token) {
        await logoutApi(token);
      }
    } catch {
      // Clear local session even if the backend call fails or device is offline.
    } finally {
      clearSession();
      queryClient.clear();
      addToast({
        title: t("auth.signedOut"),
        variant: "info",
      });
      setIsSigningOut(false);
      navigate("/login", { replace: true });
    }
  }

  return (
    <AppShell
      title={t("common.appName")}
      subtitle={
        user?.gyms?.[0]?.name ||
        user?.organization?.name ||
        t("common.subtitle")
      }
      navItems={navItems}
      offlineBannerProps={{
        pendingCount,
        isSyncing: isSyncingQueue,
        onSyncNow: handleGlobalSync,
      }}
      headerAction={
        <AccountMenu user={user} onSignOut={handleSignOut} isSigningOut={isSigningOut} />
      }
    >
      <Suspense fallback={<RouteFallback />}>
        <Outlet />
      </Suspense>
    </AppShell>
  );
}

export default function App() {
  return (
    <Suspense fallback={<RouteFallback />}>
    {/* Offered on every screen until the app is installed on this phone. */}
    <InstallPrompt />
    <Routes>
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />

      <Route
        path="/design-system"
        element={
          <AppShell
            title={t("common.appName")}
            subtitle={t("common.subtitle")}
            navItems={[]}
          >
            <Suspense fallback={<RouteFallback />}>
              <DesignSystemPage />
            </Suspense>
          </AppShell>
        }
      />

      <Route
        element={
          <RequireAuth>
            <ProtectedLayout />
          </RequireAuth>
        }
      >
        <Route path="/" element={<RoleHomeRedirect />} />

        <Route
          path="/dashboard"
          element={
            <RequireRole allowedRoles={[ROLES.OWNER, ROLES.MAIN_MANAGER]}>
              <DashboardPage />
            </RequireRole>
          }
        />

        <Route
          path="/checkin"
          element={
            <RequireRole
              allowedRoles={[ROLES.MAIN_MANAGER, ROLES.SERVICE_MANAGER, ROLES.COACH]}
              allowSalesOnly={false}
            >
              <CheckInPage />
            </RequireRole>
          }
        />

        <Route
          path="/members"
          element={
            <RequireRole
              allowedRoles={[
                ROLES.OWNER,
                ROLES.MAIN_MANAGER,
                ROLES.SERVICE_MANAGER,
                ROLES.COACH,
              ]}
              allowSalesOnly={false}
            >
              <MembersPage />
            </RequireRole>
          }
        />

        <Route
          path="/members/:id"
          element={
            <RequireRole
              allowedRoles={[
                ROLES.OWNER,
                ROLES.MAIN_MANAGER,
                ROLES.SERVICE_MANAGER,
                ROLES.COACH,
              ]}
              allowSalesOnly={false}
            >
              <MemberProfilePage />
            </RequireRole>
          }
        />

        <Route
          path="/payments"
          element={
            <RequireRole
              allowedRoles={[
                ROLES.OWNER,
                ROLES.MAIN_MANAGER,
                ROLES.SERVICE_MANAGER,
              ]}
              allowSalesOnly={false}
            >
              <PaymentsPage />
            </RequireRole>
          }
        />

        <Route
          path="/payments/new"
          element={
            <RequireRole
              allowedRoles={[ROLES.MAIN_MANAGER, ROLES.SERVICE_MANAGER]}
              allowSalesOnly={false}
            >
              <QuickSubscribePage />
            </RequireRole>
          }
        />

        <Route
          path="/sales"
          element={
            <RequireRole
              allowedRoles={[
                ROLES.OWNER,
                ROLES.MAIN_MANAGER,
                ROLES.SERVICE_MANAGER,
              ]}
            >
              <DailySalesPage />
            </RequireRole>
          }
        />

        <Route
          path="/services"
          element={
            <RequireRole
              allowedRoles={[
                ROLES.OWNER,
                ROLES.MAIN_MANAGER,
                ROLES.SERVICE_MANAGER,
              ]}
            >
              <ServicesPage />
            </RequireRole>
          }
        />

        <Route
          path="/more"
          element={
            <RequireRole allowedRoles={[ROLES.OWNER, ROLES.MAIN_MANAGER]}>
              <MorePage />
            </RequireRole>
          }
        />

        <Route
          path="/relances"
          element={
            <RequireRole
              allowedRoles={[ROLES.OWNER, ROLES.MAIN_MANAGER, ROLES.SERVICE_MANAGER]}
              allowSalesOnly={false}
            >
              <FollowUpsPage />
            </RequireRole>
          }
        />

        <Route
          path="/staff"
          element={
            <RequireRole allowedRoles={[ROLES.OWNER, ROLES.MAIN_MANAGER]}>
              <StaffPage />
            </RequireRole>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}
