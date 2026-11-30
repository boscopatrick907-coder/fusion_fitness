import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Holds the active staff token and user object returned by POST /api/v1/auth/login.
 */
export const useSessionStore = create(
  persist(
    (set) => ({
      token: null,
      user: null,
      setSession: (token, user) => set({ token, user }),
      clearSession: () => set({ token: null, user: null }),
    }),
    {
      name: "fusion_fitness_session",
    }
  )
);
