import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSessionStore } from "../auth/sessionStore.js";
import { refreshActiveMembers } from "../offline/syncEngine.js";
import { apiRequest } from "./client.js";
import { memberKeys } from "./members.js";
import { reportKeys } from "./reports.js";

export const PAYMENT_METHODS = ["cash", "mtn_momo", "orange_money"];
export const MAX_RENTAL_AMOUNT = 10_000_000;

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
 * Record a one-off rental payment via `POST /api/v1/payments`.
 */
export function recordRentalPaymentApi(
  {
    service,
    amount,
    method,
    customer_name,
    customer_phone = "",
    event_date = "",
    note = "",
  },
  token,
  { onUnauthorized } = {}
) {
  const trimmedDate = typeof event_date === "string" ? event_date.trim() : "";
  return apiRequest("/payments", {
    method: "POST",
    body: {
      service: Number(service),
      amount: Number(amount),
      method,
      customer_name: customer_name.trim(),
      customer_phone: typeof customer_phone === "string" ? customer_phone.trim() : "",
      event_date: trimmedDate || null,
      note: typeof note === "string" ? note.trim() : "",
    },
    token,
    onUnauthorized,
  });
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

export function useRecordRentalPayment() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: (payload) =>
      recordRentalPaymentApi(payload, token, { onUnauthorized }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: paymentKeys.all });
      queryClient.invalidateQueries({ queryKey: reportKeys.all });
    },
  });
}

export function useCancelPayment() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: ({ id, reason }) =>
      cancelPaymentApi(id, reason, token, { onUnauthorized }),
    onSuccess: (cancelledPayment) => {
      queryClient.invalidateQueries({ queryKey: paymentKeys.all });
      queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
      queryClient.invalidateQueries({ queryKey: memberKeys.all });
      queryClient.invalidateQueries({ queryKey: reportKeys.all });

      if (
        cancelledPayment?.subscription &&
        cancelledPayment?.service &&
        token &&
        (typeof navigator === "undefined" || navigator.onLine)
      ) {
        refreshActiveMembers(cancelledPayment.service, token).catch(() => {});
      }
    },
  });
}
