import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSessionStore } from "../auth/sessionStore.js";
import { apiRequest } from "./client.js";

export const staffKeys = {
  all: ["staff"],
  list: (filters = {}) => ["staff", "list", filters],
  detail: (id) => ["staff", "detail", String(id)],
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
 * Fetch staff accounts from `GET /api/v1/staff`.
 */
export function fetchStaffApi(
  { role = "", gym = "", is_active } = {},
  token,
  { signal, onUnauthorized } = {}
) {
  const query = buildQuery({ role, gym, is_active });
  return apiRequest(`/staff${query}`, { token, signal, onUnauthorized });
}

/**
 * Create a staff account via `POST /api/v1/staff`.
 */
export function createStaffApi(payload, token, { onUnauthorized } = {}) {
  return apiRequest("/staff", {
    method: "POST",
    body: payload,
    token,
    onUnauthorized,
  });
}

/**
 * Update a staff account via `PATCH /api/v1/staff/<id>`.
 */
export function updateStaffApi(id, payload, token, { onUnauthorized } = {}) {
  return apiRequest(`/staff/${id}`, {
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

export function useStaff(filters = {}) {
  const token = useSessionStore((state) => state.token);
  const onUnauthorized = useHandleUnauthorized();

  return useQuery({
    queryKey: staffKeys.list(filters),
    queryFn: ({ signal }) =>
      fetchStaffApi(filters, token, { signal, onUnauthorized }),
    enabled: Boolean(token),
  });
}

export function useCreateStaff() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: (payload) => createStaffApi(payload, token, { onUnauthorized }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: staffKeys.all });
    },
  });
}

export function useUpdateStaff() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: ({ id, payload }) =>
      updateStaffApi(id, payload, token, { onUnauthorized }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: staffKeys.all });
    },
  });
}
