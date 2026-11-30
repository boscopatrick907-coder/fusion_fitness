import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSessionStore } from "../auth/sessionStore.js";
import { apiRequest } from "./client.js";

export const catalogKeys = {
  all: ["catalog"],
  services: (filters = {}) => ["catalog", "services", filters],
  plans: (filters = {}) => ["catalog", "plans", filters],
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
 * Fetch services from `GET /api/v1/services`.
 */
export function fetchServicesApi(
  { gym = "", type = "", active } = {},
  token,
  { signal, onUnauthorized } = {}
) {
  const query = buildQuery({ gym, type, active });
  return apiRequest(`/services${query}`, { token, signal, onUnauthorized });
}

/**
 * Create a service via `POST /api/v1/services`.
 */
export function createServiceApi(payload, token, { onUnauthorized } = {}) {
  return apiRequest("/services", {
    method: "POST",
    body: payload,
    token,
    onUnauthorized,
  });
}

/**
 * Update a service's name or active status via `PATCH /api/v1/services/<id>`.
 * Never sends `type` (server rejects type changes).
 */
export function updateServiceApi(id, payload, token, { onUnauthorized } = {}) {
  const sanitized = {};
  if (payload?.name !== undefined) sanitized.name = payload.name;
  if (payload?.active !== undefined) sanitized.active = payload.active;

  return apiRequest(`/services/${id}`, {
    method: "PATCH",
    body: sanitized,
    token,
    onUnauthorized,
  });
}

/**
 * Fetch plans from `GET /api/v1/plans`.
 */
export function fetchPlansApi(
  { service = "", gym = "", active } = {},
  token,
  { signal, onUnauthorized } = {}
) {
  const query = buildQuery({ service, gym, active });
  return apiRequest(`/plans${query}`, { token, signal, onUnauthorized });
}

/**
 * Create a plan via `POST /api/v1/plans`.
 */
export function createPlanApi(payload, token, { onUnauthorized } = {}) {
  return apiRequest("/plans", {
    method: "POST",
    body: payload,
    token,
    onUnauthorized,
  });
}

/**
 * Update a plan via `PATCH /api/v1/plans/<id>`.
 */
export function updatePlanApi(id, payload, token, { onUnauthorized } = {}) {
  return apiRequest(`/plans/${id}`, {
    method: "PATCH",
    body: payload,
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

export function useServices(filters = {}) {
  const token = useSessionStore((state) => state.token);
  const onUnauthorized = useHandleUnauthorized();

  return useQuery({
    queryKey: catalogKeys.services(filters),
    queryFn: ({ signal }) =>
      fetchServicesApi(filters, token, { signal, onUnauthorized }),
    enabled: Boolean(token),
  });
}

export function useCreateService() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: (payload) =>
      createServiceApi(payload, token, { onUnauthorized }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: catalogKeys.all });
    },
  });
}

export function useUpdateService() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: ({ id, payload }) =>
      updateServiceApi(id, payload, token, { onUnauthorized }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: catalogKeys.all });
    },
  });
}

export function usePlans(filters = {}) {
  const token = useSessionStore((state) => state.token);
  const onUnauthorized = useHandleUnauthorized();

  return useQuery({
    queryKey: catalogKeys.plans(filters),
    queryFn: ({ signal }) =>
      fetchPlansApi(filters, token, { signal, onUnauthorized }),
    enabled: Boolean(token),
  });
}

export function useCreatePlan() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: (payload) => createPlanApi(payload, token, { onUnauthorized }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: catalogKeys.all });
    },
  });
}

export function useUpdatePlan() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: ({ id, payload }) =>
      updatePlanApi(id, payload, token, { onUnauthorized }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: catalogKeys.all });
    },
  });
}
