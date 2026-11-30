import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSessionStore } from "../auth/sessionStore.js";
import { apiRequest } from "./client.js";
import { reportKeys } from "./reports.js";

export const salesKeys = {
  all: ["sales"],
  list: (filters = {}) => ["sales", "list", filters],
};

function buildQuery(paramsObj) {
  const params = new URLSearchParams();
  Object.entries(paramsObj).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") {
      return;
    }
    params.set(key, String(value));
  });
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

/**
 * Fetch daily sales entries from `GET /api/v1/daily-sales`.
 */
export function fetchDailySalesApi(
  { service = "", gym = "", date = "", status = "" } = {},
  token,
  { signal, onUnauthorized } = {}
) {
  const query = buildQuery({ service, gym, date, status });
  return apiRequest(`/daily-sales${query}`, { token, signal, onUnauthorized });
}

/**
 * Create an open daily sales entry via `POST /api/v1/daily-sales`.
 */
export function createDailySaleApi(payload, token, { onUnauthorized } = {}) {
  return apiRequest("/daily-sales", {
    method: "POST",
    body: payload,
    token,
    onUnauthorized,
  });
}

/**
 * Update an open entry or (main_manager only with reason) correct a closed entry.
 */
export function updateDailySaleApi(id, payload, token, { onUnauthorized } = {}) {
  return apiRequest(`/daily-sales/${id}`, {
    method: "PATCH",
    body: payload,
    token,
    onUnauthorized,
  });
}

/**
 * Close and lock a daily sale with counted cash via `POST /api/v1/daily-sales/<id>/close`.
 */
export function closeDailySaleApi(
  id,
  countedCash,
  token,
  { onUnauthorized } = {}
) {
  return apiRequest(`/daily-sales/${id}/close`, {
    method: "POST",
    body: { counted_cash: countedCash },
    token,
    onUnauthorized,
  });
}

function useHandleUnauthorized() {
  const clearSession = useSessionStore((state) => state.clearSession);
  const queryClient = useQueryClient();

  return () => {
    clearSession();
    queryClient.clear();
  };
}

export function useDailySales(filters = {}, { enabled = true } = {}) {
  const token = useSessionStore((state) => state.token);
  const onUnauthorized = useHandleUnauthorized();

  return useQuery({
    queryKey: salesKeys.list(filters),
    queryFn: ({ signal }) =>
      fetchDailySalesApi(filters, token, { signal, onUnauthorized }),
    enabled: Boolean(token && enabled),
  });
}

export function useCreateDailySale() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: (payload) =>
      createDailySaleApi(payload, token, { onUnauthorized }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: salesKeys.all });
      queryClient.invalidateQueries({ queryKey: reportKeys.all });
    },
  });
}

export function useUpdateDailySale() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: ({ id, payload }) =>
      updateDailySaleApi(id, payload, token, { onUnauthorized }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: salesKeys.all });
      queryClient.invalidateQueries({ queryKey: reportKeys.all });
    },
  });
}

export function useCloseDailySale() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: ({ id, countedCash }) =>
      closeDailySaleApi(id, countedCash, token, { onUnauthorized }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: salesKeys.all });
      queryClient.invalidateQueries({ queryKey: reportKeys.all });
    },
  });
}
