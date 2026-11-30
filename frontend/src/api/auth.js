import { apiRequest } from "./client.js";

/**
 * Authenticate a staff member using phone number and 4-6 digit PIN.
 * Do not pass onUnauthorized: a 401 here means invalid credentials, not an expired session.
 */
export function loginApi({ phone, pin, organization }) {
  const body = {
    phone: typeof phone === "string" ? phone.trim() : "",
    pin,
  };

  if (organization !== undefined && organization !== null) {
    const trimmedOrg = String(organization).trim();
    if (/^\d+$/.test(trimmedOrg)) {
      body.organization = Number(trimmedOrg);
    }
  }

  return apiRequest("/auth/login", {
    method: "POST",
    body,
  });
}

/**
 * Fetch the currently authenticated user profile and assigned gyms/services.
 */
export function fetchMeApi(token, { onUnauthorized, signal } = {}) {
  return apiRequest("/auth/me", {
    method: "GET",
    token,
    onUnauthorized,
    signal,
  });
}

/**
 * End the active token session on the backend.
 */
export function logoutApi(token) {
  return apiRequest("/auth/logout", {
    method: "POST",
    token,
  });
}
