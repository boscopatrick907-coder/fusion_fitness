import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSessionStore } from "../auth/sessionStore.js";
import { refreshActiveMembers } from "../offline/syncEngine.js";
import { apiRequest } from "./client.js";
import { memberKeys } from "./members.js";
import { reportKeys } from "./reports.js";
import { useRetryKeys } from "./retryKey.js";

export const PAYMENT_METHODS = ["cash", "mtn_momo", "orange_money"];
export const MAX_RENTAL_AMOUNT = 10_000_000;

export const paymentKeys = {
  all: ["payments"],
  list: (filters = {}) => ["payments", "list", filters],
  detail: (id) => ["payments", "detail", String(id)],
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
 * Fetch one payment from `GET /api/v1/payments/<id>`.
 * Only this detail answer has `cancel_effect`: what cancelling would do to the
 * subscription, computed by the same server code as the real cancel.
 */
export function fetchPaymentApi(id, token, { signal, onUnauthorized } = {}) {
  return apiRequest(`/payments/${id}`, { token, signal, onUnauthorized });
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
    client_uuid,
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
      ...(client_uuid ? { client_uuid } : {}), // see retryKey.js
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

/**
 * One payment with its `cancel_effect`. Always fetched fresh (staleTime 0):
 * a renewal recorded a minute ago changes what a cancel would do.
 */
export function usePayment(id, { enabled = true } = {}) {
  const token = useSessionStore((state) => state.token);
  const onUnauthorized = useHandleUnauthorized();

  return useQuery({
    queryKey: paymentKeys.detail(id),
    queryFn: ({ signal }) => fetchPaymentApi(id, token, { signal, onUnauthorized }),
    enabled: Boolean(token && id && enabled),
    staleTime: 0,
    gcTime: 0,
  });
}

export function useRecordRentalPayment() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();
  const retryKeys = useRetryKeys();

  return useMutation({
    mutationFn: (payload) =>
      recordRentalPaymentApi(
        { ...payload, client_uuid: retryKeys.keyFor(payload) },
        token,
        { onUnauthorized }
      ),
    onSuccess: () => {
      retryKeys.confirmed();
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

/**
 * Sell one visit today (the "séance") via `POST /api/v1/payments/sessions`.
 * The price comes from the plan on the server; the name is optional.
 */
export function sellSessionApi({ plan, method, customer_name = "", member = null, client_uuid }, token, { onUnauthorized } = {}) {
  return apiRequest("/payments/sessions", {
    method: "POST",
    body: {
      plan: Number(plan),
      method,
      customer_name: customer_name.trim(),
      ...(member ? { member: Number(member) } : {}),
      ...(client_uuid ? { client_uuid } : {}), // see retryKey.js
    },
    token,
    onUnauthorized,
  });
}

export function useSellSession() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();
  const retryKeys = useRetryKeys();

  return useMutation({
    mutationFn: (payload) =>
      sellSessionApi({ ...payload, client_uuid: retryKeys.keyFor(payload) }, token, { onUnauthorized }),
    onSuccess: () => {
      retryKeys.confirmed();
      queryClient.invalidateQueries({ queryKey: paymentKeys.all });
      queryClient.invalidateQueries({ queryKey: reportKeys.all });
    },
  });
}
