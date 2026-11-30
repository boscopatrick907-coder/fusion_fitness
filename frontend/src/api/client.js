import { t, translateErrorCode } from "../i18n/index.js";

const API_BASE = (import.meta.env.VITE_API_URL || "/api/v1").replace(/\/+$/, "");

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
 * Handles JSON parsing, 204 responses, 401 session expiration, and ApiError throwing.
 */
export async function apiRequestWithStatus(
  path,
  { method = "GET", body, token, headers = {}, signal, onUnauthorized } = {}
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

  const response = await fetch(url, {
    method,
    headers: requestHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal,
  });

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
