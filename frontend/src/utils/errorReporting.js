/**
 * Lightweight client error reporting hook.
 * Reads optional `VITE_SENTRY_DSN` and forwards unexpected exceptions without
 * shipping heavy telemetry SDKs on 2G/3G bundles until needed.
 */
export function reportError(error, context = {}) {
  try {
    if (
      typeof window !== "undefined" &&
      typeof window.__FUSION_ERROR_REPORTER__ === "function"
    ) {
      window.__FUSION_ERROR_REPORTER__(error, context);
      return;
    }

    const dsn = import.meta.env?.VITE_SENTRY_DSN;
    if (dsn) {
      // Production hook ready for external transport / @sentry/browser integration.
      console.warn("[FusionFitness:ErrorReport]", {
        dsnConfigured: true,
        message: error?.message || String(error),
        context,
      });
      return;
    }

    if (import.meta.env?.DEV) {
      console.error("[FusionFitness:Error]", error, context);
    }
  } catch {
    // Error reporting itself must never throw inside React error handlers.
  }
}
