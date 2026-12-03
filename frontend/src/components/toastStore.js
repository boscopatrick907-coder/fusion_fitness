import { create } from "zustand";

const MAX_TOASTS = 3;
const DEFAULT_DURATION_MS = 2500;
const timers = new Map();

function createToastId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function clearToastTimer(id) {
  const timerId = timers.get(id);
  if (timerId !== undefined) {
    clearTimeout(timerId);
    timers.delete(id);
  }
}

/**
 * Zustand store managing up to 3 stacked toast notifications.
 */
export const useToastStore = create((set, get) => ({
  toasts: [],

  addToast: ({
    id,
    title = "",
    message = "",
    variant = "info",
    duration = DEFAULT_DURATION_MS,
  }) => {
    const toastId = id || createToastId();
    clearToastTimer(toastId);

    const nextToast = { id: toastId, title, message, variant, duration };

    set((state) => {
      const filtered = state.toasts.filter((item) => item.id !== toastId);
      const next = [...filtered, nextToast];
      if (next.length > MAX_TOASTS) {
        const evicted = next.slice(0, next.length - MAX_TOASTS);
        evicted.forEach((item) => clearToastTimer(item.id));
      }
      return { toasts: next.slice(-MAX_TOASTS) };
    });

    if (typeof duration === "number" && duration > 0) {
      const timerId = setTimeout(() => {
        get().removeToast(toastId);
      }, duration);
      timers.set(toastId, timerId);
    }

    return toastId;
  },

  removeToast: (id) => {
    clearToastTimer(id);
    set((state) => ({
      toasts: state.toasts.filter((item) => item.id !== id),
    }));
  },

  clearToasts: () => {
    timers.forEach((timerId) => clearTimeout(timerId));
    timers.clear();
    set({ toasts: [] });
  },
}));
