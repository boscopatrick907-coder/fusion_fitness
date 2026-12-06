import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Compass, ShieldAlert, WifiOff } from "lucide-react";
import { useEffect } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";

import { fetchMeApi } from "../api/auth.js";
import { ApiError } from "../api/client.js";
import { Button, Card, EmptyState } from "../components/index.js";
import { t, translateErrorCode } from "../i18n/index.js";
import styles from "./RouteGuards.module.css";
import {
  getDefaultRouteForUser,
  getSafeRedirectTarget,
  isDailySalesOnlyManager,
  isStaffUser,
} from "./roles.js";
import { useSessionStore } from "./sessionStore.js";

function SessionLoading() {
  return (
    <div className={styles.loadingViewport}>
      <Card
        className={styles.loadingCard}
        padding="lg"
        role="status"
        aria-live="polite"
      >
        <div className={styles.spinner} aria-hidden="true" />
        <p className={styles.loadingText}>{t("auth.verifyingSession")}</p>
      </Card>
    </div>
  );
}

/**
 * Protects private routes. Verifies/refreshes the session via GET /api/v1/auth/me,
 * supports offline fallback when a cached user exists, and auto-logs out on 401.
 */
export function RequireAuth({ children }) {
  const token = useSessionStore((state) => state.token);
  const user = useSessionStore((state) => state.user);
  const setUser = useSessionStore((state) => state.setUser);
  const clearSession = useSessionStore((state) => state.clearSession);

  const location = useLocation();
  const queryClient = useQueryClient();

  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ["auth", "me", token],
    queryFn: async ({ signal }) => {
      const me = await fetchMeApi(token, {
        signal,
        onUnauthorized: () => {
          clearSession();
          queryClient.clear();
        },
      });
      // Ignore stale responses if the user signed out while /auth/me was in flight.
      if (useSessionStore.getState().token === token) {
        setUser(me);
      }
      return me;
    },
    enabled: Boolean(token),
    retry: false,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (data && useSessionStore.getState().token === token) {
      setUser(data);
    }
  }, [data, token, setUser]);

  if (!token) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Offline-first: if a cached user exists, render immediately while verifying in background
  // and keep rendering if a network error occurs.
  if (user) {
    if (!isStaffUser(user)) {
      return (
        <div className={styles.loadingViewport}>
          <EmptyState
            icon={<ShieldAlert size={28} aria-hidden="true" />}
            title={t("auth.accessDeniedTitle")}
            description={translateErrorCode("forbidden_role")}
            action={
              <Button
                variant="primary"
                fullWidth
                onClick={() => {
                  clearSession();
                  queryClient.clear();
                }}
              >
                {t("auth.signOut")}
              </Button>
            }
          />
        </div>
      );
    }
    return children || <Outlet />;
  }

  if (isPending || data) {
    return <SessionLoading />;
  }

  if (isError) {
    const isNetworkError = !(error instanceof ApiError) || (typeof navigator !== "undefined" && !navigator.onLine);
    if (!isNetworkError && error?.status === 401) {
      return <Navigate to="/login" state={{ from: location }} replace />;
    }

    const title = isNetworkError ? t("common.offline") : t("common.appName");
    const description = isNetworkError
      ? t("errors.request_failed")
      : translateErrorCode(error?.code, error?.message);

    return (
      <div className={styles.loadingViewport}>
        <EmptyState
          icon={isNetworkError ? <WifiOff size={24} aria-hidden="true" /> : <ShieldAlert size={24} aria-hidden="true" />}
          title={title}
          description={description}
          action={
            <div className={styles.errorActions}>
              <Button variant="primary" fullWidth onClick={() => refetch()}>
                {t("common.retry")}
              </Button>
              <Button
                variant="ghost"
                fullWidth
                onClick={() => {
                  clearSession();
                  queryClient.clear();
                }}
              >
                {t("auth.signOut")}
              </Button>
            </div>
          }
        />
      </div>
    );
  }

  return <SessionLoading />;
}

/**
 * Restricts a route to specific roles (and optionally blocks daily-sales-only managers).
 */
export function RequireRole({ allowedRoles, allowSalesOnly = true, children }) {
  const user = useSessionStore((state) => state.user);
  const navigate = useNavigate();

  const isAllowed =
    Boolean(user) &&
    allowedRoles.includes(user.role) &&
    (allowSalesOnly || !isDailySalesOnlyManager(user));

  if (!isAllowed) {
    const fallbackRoute = isStaffUser(user) ? getDefaultRouteForUser(user) : "/login";
    // Polite, role-aware wording: these screens belong to someone else's job,
    // not a refusal. The owner is pointed back to his own view of everything.
    const isOwner = user?.role === "owner";
    return (
      <div className={styles.deniedWrap}>
        <EmptyState
          icon={<Compass size={28} aria-hidden="true" />}
          title={t(isOwner ? "auth.teamAreaTitleOwner" : "auth.teamAreaTitle")}
          description={t(isOwner ? "auth.teamAreaDescriptionOwner" : "auth.teamAreaDescription")}
          action={
            <Button variant="ink" onClick={() => navigate(fallbackRoute, { replace: true })}>
              {t(isOwner ? "auth.teamAreaActionOwner" : "auth.teamAreaAction")}
            </Button>
          }
        />
      </div>
    );
  }

  return children || <Outlet />;
}

/**
 * Redirects already-authenticated staff users away from public auth screens like /login.
 */
export function PublicOnlyRoute({ children }) {
  const token = useSessionStore((state) => state.token);
  const user = useSessionStore((state) => state.user);
  const location = useLocation();

  if (token && user && isStaffUser(user)) {
    return <Navigate to={getSafeRedirectTarget(location, user)} replace />;
  }

  return children || <Outlet />;
}
