import { t, translateErrorCode } from "../i18n/index.js";
import { useServerStatusStore } from "./serverStatusStore.js";

const API_BASE = (import.meta.env.VITE_API_URL || "/api/v1").replace(/\/+$/, "");

export const SLOW_REQUEST_THRESHOLD_MS = 8000;
export const REQUEST_TIMEOUT_MS = 90000;

/**
 * Structured error matching the Django backend's { code, message, details } envelope.
 */
export class ApiError extends Error {
  constructor(status, code, message, details = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * Execute an API request and return `{ status, data }`.
 * Handles JSON parsing, 204 responses, 401 session expiration, slow cold-start notice,
 * 90s timeout, and ApiError throwing.
 */
export async function apiRequestWithStatus(
  path,
  {
    method = "GET",
    body,
    token,
    headers = {},
    signal,
    onUnauthorized,
    trackWakeUp = true,
    slowThresholdMs = SLOW_REQUEST_THRESHOLD_MS,
    timeoutMs = REQUEST_TIMEOUT_MS,
  } = {}
) {
  const url = `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
  const requestHeaders = {
    Accept: "application/json",
    ...headers,
  };

  if (body !== undefined) {
    requestHeaders["Content-Type"] = "application/json";
  }
  if (token) {
    requestHeaders.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  let didTimeout = false;
  let didTriggerSlow = false;
  let slowTimerId;
  let timeoutTimerId;

  const handleCallerAbort = () => {
    controller.abort(signal?.reason);
  };

  if (signal) {
    if (signal.aborted) {
      controller.abort(signal.reason);
    } else {
      signal.addEventListener("abort", handleCallerAbort, { once: true });
    }
  }

  if (trackWakeUp && typeof slowThresholdMs === "number" && slowThresholdMs > 0) {
    slowTimerId = setTimeout(() => {
      didTriggerSlow = true;
      useServerStatusStore.getState().markRequestWaking();
    }, slowThresholdMs);
  }

  if (typeof timeoutMs === "number" && timeoutMs > 0) {
    timeoutTimerId = setTimeout(() => {
      didTimeout = true;
      controller.abort();
    }, timeoutMs);
  }

  let response;
  try {
    response = await fetch(url, {
      method,
      headers: requestHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (didTimeout) {
      throw new ApiError(0, "server_unreachable", t("errors.server_unreachable"));
    }
    throw err;
  } finally {
    clearTimeout(slowTimerId);
    clearTimeout(timeoutTimerId);
    if (signal) {
      signal.removeEventListener("abort", handleCallerAbort);
    }
    if (didTriggerSlow) {
      useServerStatusStore.getState().unmarkRequestWaking();
    }
  }

  if (response.status === 204) {
    return { status: 204, data: null };
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    if (response.status === 401 && typeof onUnauthorized === "function") {
      onUnauthorized();
    }
    throw new ApiError(
      response.status,
      data?.code || "request_failed",
      data?.message || t("errors.request_failed"),
      data?.details || {}
    );
  }

  return { status: response.status, data };
}

export async function apiRequest(path, options = {}) {
  const result = await apiRequestWithStatus(path, options);
  return result.data;
}

/**
 * Extract localized field-level and banner-level form errors from an ApiError.
 */
export function resolveApiFormError(err, fieldNames = []) {
  if (!(err instanceof ApiError)) {
    return { fieldErrors: {}, bannerError: t("errors.request_failed") };
  }

  if (err.code === "validation_error") {
    const details =
      err.details && typeof err.details === "object" ? err.details : {};
    const fieldErrors = {};

    for (const field of fieldNames) {
      const value = details[field];
      const msg = Array.isArray(value)
        ? value[0]
        : typeof value === "string"
        ? value
        : "";
      if (msg) {
        fieldErrors[field] = msg;
      }
    }

    const nonField = Array.isArray(details.non_field_errors)
      ? details.non_field_errors[0]
      : typeof details.non_field_errors === "string"
      ? details.non_field_errors
      : "";

    if (Object.keys(fieldErrors).length > 0) {
      return { fieldErrors, bannerError: nonField };
    }
    return {
      fieldErrors: {},
      bannerError: nonField || translateErrorCode(err.code, err.message),
    };
  }

  return {
    fieldErrors: {},
    bannerError: translateErrorCode(err.code, err.message),
  };
}
