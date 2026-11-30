import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSessionStore } from "../auth/sessionStore.js";
import { apiRequest } from "./client.js";
import { paymentKeys } from "./payments.js";

export const subscriptionKeys = {
  all: ["subscriptions"],
  list: (filters = {}) => ["subscriptions", "list", filters],
  detail: (id) => ["subscriptions", "detail", String(id)],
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
 * Fetch subscriptions from `GET /api/v1/subscriptions`.
 */
export function fetchSubscriptionsApi(
  { member = "", service = "", gym = "", state = "" } = {},
  token,
  { signal, onUnauthorized } = {}
) {
  const query = buildQuery({ member, service, gym, state });
  return apiRequest(`/subscriptions${query}`, { token, signal, onUnauthorized });
}

/**
 * Sell a new subscription via `POST /api/v1/subscriptions`.
 * Amount is always computed on the server from the chosen plan.
 */
export function sellSubscriptionApi(
  { member, plan, method },
  token,
  { onUnauthorized } = {}
) {
  return apiRequest("/subscriptions", {
    method: "POST",
    body: { member, plan, method },
    token,
    onUnauthorized,
  });
}

/**
 * Renew an existing subscription via `POST /api/v1/subscriptions/<id>/renew`.
 */
export function renewSubscriptionApi(
  id,
  { plan, method },
  token,
  { onUnauthorized } = {}
) {
  const body = { method };
  if (plan !== undefined && plan !== null && plan !== "") {
    body.plan = plan;
  }

  return apiRequest(`/subscriptions/${id}/renew`, {
    method: "POST",
    body,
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

export function useSubscriptions(filters = {}, { enabled = true } = {}) {
  const token = useSessionStore((state) => state.token);
  const onUnauthorized = useHandleUnauthorized();

  return useQuery({
    queryKey: subscriptionKeys.list(filters),
    queryFn: ({ signal }) =>
      fetchSubscriptionsApi(filters, token, { signal, onUnauthorized }),
    enabled: Boolean(token && enabled),
  });
}

export function useSellSubscription() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: (payload) =>
      sellSubscriptionApi(payload, token, { onUnauthorized }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: subscriptionKeys.all });
      queryClient.invalidateQueries({ queryKey: paymentKeys.all });
    },
  });
}

export function useRenewSubscription() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: ({ id, payload }) =>
      renewSubscriptionApi(id, payload, token, { onUnauthorized }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: subscriptionKeys.all });
      queryClient.invalidateQueries({ queryKey: paymentKeys.all });
    },
  });
}
