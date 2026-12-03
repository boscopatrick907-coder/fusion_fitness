import { create } from "zustand";

/**
 * Tracks slow API responses (> 8s) caused by cold-starting the backend server.
 */
export const useServerStatusStore = create((set) => ({
  slowRequestCount: 0,
  isWaking: false,

  markRequestWaking: () =>
    set((state) => {
      const nextCount = state.slowRequestCount + 1;
      return {
        slowRequestCount: nextCount,
        isWaking: nextCount > 0,
      };
    }),

  unmarkRequestWaking: () =>
    set((state) => {
      const nextCount = Math.max(0, state.slowRequestCount - 1);
      return {
        slowRequestCount: nextCount,
        isWaking: nextCount > 0,
      };
    }),

  resetServerStatus: () =>
    set({
      slowRequestCount: 0,
      isWaking: false,
    }),
}));
