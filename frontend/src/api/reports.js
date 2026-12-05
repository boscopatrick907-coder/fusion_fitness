import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useSessionStore } from "../auth/sessionStore.js";
import { apiRequest } from "./client.js";

export const reportKeys = {
  all: ["reports"],
  dashboard: ({ gym = "", date = "" } = {}) => [
    "reports",
    "dashboard",
    { gym, date },
  ],
};

/**
 * Fetch the owner/manager dashboard report from `GET /api/v1/reports/dashboard`.
 */
export function fetchDashboardApi(
  { gym = "", date = "" } = {},
  token,
  { signal, onUnauthorized } = {}
) {
  const params = new URLSearchParams();
  if (gym !== undefined && gym !== null && String(gym).trim() !== "") {
    params.set("gym", String(gym).trim());
  }
  if (date && date.trim()) {
    params.set("date", date.trim());
  }
  const qs = params.toString();
  return apiRequest(`/reports/dashboard${qs ? `?${qs}` : ""}`, {
    token,
    signal,
    onUnauthorized,
  });
}

export function useDashboard(filters = {}, { enabled = true } = {}) {
  const token = useSessionStore((state) => state.token);
  const clearSession = useSessionStore((state) => state.clearSession);
  const queryClient = useQueryClient();

  const onUnauthorized = () => {
    clearSession();
    queryClient.clear();
  };

  return useQuery({
    queryKey: reportKeys.dashboard(filters),
    queryFn: ({ signal }) =>
      fetchDashboardApi(filters, token, { signal, onUnauthorized }),
    enabled: Boolean(token && enabled),
  });
}

/**
 * Money and activity for any period, from `GET /api/v1/reports/revenue`
 * (both days included, Yaoundé time). Owner and main manager.
 */
export function fetchRevenueApi({ from, to, gym = "" }, token, { signal, onUnauthorized } = {}) {
  const params = new URLSearchParams({ from, to });
  if (gym !== undefined && gym !== null && String(gym).trim() !== "") {
    params.set("gym", String(gym).trim());
  }
  return apiRequest(`/reports/revenue?${params.toString()}`, { token, signal, onUnauthorized });
}

export function useRevenue({ from, to, gym = "" }, { enabled = true } = {}) {
  const token = useSessionStore((state) => state.token);
  const clearSession = useSessionStore((state) => state.clearSession);
  const queryClient = useQueryClient();

  const onUnauthorized = () => {
    clearSession();
    queryClient.clear();
  };

  return useQuery({
    queryKey: ["reports", "revenue", { from, to, gym }],
    queryFn: ({ signal }) => fetchRevenueApi({ from, to, gym }, token, { signal, onUnauthorized }),
    enabled: Boolean(token && enabled && from && to && from <= to),
    // Keep the previous period on screen while the next one loads: no flash.
    placeholderData: (previous) => previous,
  });
}
