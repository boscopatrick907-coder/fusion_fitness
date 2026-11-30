import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Holds the active staff token, expiry timestamp, and user object.
 * Never store PINs in Zustand, localStorage, or logs.
 */
export const useSessionStore = create(
  persist(
    (set) => ({
      token: null,
      expiresAt: null,
      user: null,
      setSession: (token, user, expiresAt = null) =>
        set({ token, user, expiresAt }),
      setUser: (user) => set({ user }),
      clearSession: () =>
        set({ token: null, expiresAt: null, user: null }),
    }),
    {
      name: "fusion_fitness_session",
      partialize: (state) => ({
        token: state.token,
        expiresAt: state.expiresAt,
        user: state.user,
      }),
    }
  )
);
