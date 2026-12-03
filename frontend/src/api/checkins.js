import { apiRequest } from "./client.js";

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
 * Download offline-ready active & recently-expired members for a service door.
 */
export function fetchActiveMembersApi(
  serviceId,
  token,
  { signal, onUnauthorized } = {}
) {
  return apiRequest(`/checkins/active-members?service=${serviceId}`, {
    token,
    signal,
    onUnauthorized,
  });
}

/**
 * Upload queued offline check-ins in an idempotent batch (`client_uuid`).
 */
export function syncCheckinsApi(items, token, { signal, onUnauthorized } = {}) {
  return apiRequest("/checkins/sync", {
    method: "POST",
    body: { items },
    token,
    signal,
    onUnauthorized,
    trackWakeUp: false,
  });
}

/**
 * List recorded check-ins from `GET /api/v1/checkins`.
 */
export function fetchCheckinsApi(
  { service = "", member = "", day = "", result = "" } = {},
  token,
  { signal, onUnauthorized } = {}
) {
  const query = buildQuery({ service, member, day, result });
  return apiRequest(`/checkins${query}`, { token, signal, onUnauthorized });
}
