import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSessionStore } from "../auth/sessionStore.js";
import { apiRequest } from "./client.js";

export const PAYMENT_METHODS = ["cash", "mtn_momo", "orange_money"];

export const paymentKeys = {
  all: ["payments"],
  list: (filters = {}) => ["payments", "list", filters],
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
 * Fetch payments from `GET /api/v1/payments`.
 */
export function fetchPaymentsApi(
  {
    member = "",
    subscription = "",
    service = "",
    gym = "",
    status = "",
    method = "",
  } = {},
  token,
  { signal, onUnauthorized } = {}
) {
  const query = buildQuery({ member, subscription, service, gym, status, method });
  return apiRequest(`/payments${query}`, { token, signal, onUnauthorized });
}

/**
 * Cancel a valid payment with an audit reason via `POST /api/v1/payments/<id>/cancel`.
 */
export function cancelPaymentApi(id, reason, token, { onUnauthorized } = {}) {
  return apiRequest(`/payments/${id}/cancel`, {
    method: "POST",
    body: { reason },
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

export function usePayments(filters = {}, { enabled = true } = {}) {
  const token = useSessionStore((state) => state.token);
  const onUnauthorized = useHandleUnauthorized();

  return useQuery({
    queryKey: paymentKeys.list(filters),
    queryFn: ({ signal }) =>
      fetchPaymentsApi(filters, token, { signal, onUnauthorized }),
    enabled: Boolean(token && enabled),
  });
}

export function useCancelPayment() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: ({ id, reason }) =>
      cancelPaymentApi(id, reason, token, { onUnauthorized }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: paymentKeys.all });
    },
  });
}
