import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSessionStore } from "../auth/sessionStore.js";
import { apiRequest } from "./client.js";

/**
 * "Relances": members to contact on WhatsApp because their subscription ends
 * soon (ending), ended recently (ended) or long ago (lapsed).
 */
export const followUpKeys = {
  all: ["followUps"],
  list: (group, page) => ["followUps", "list", group, page],
  counts: () => ["followUps", "counts"],
  templates: () => ["followUps", "templates"],
};

function useHandleUnauthorized() {
  const clearSession = useSessionStore((state) => state.clearSession);
  const queryClient = useQueryClient();
  return () => {
    clearSession();
    queryClient.clear();
  };
}

export function useFollowUps(group, page = 1, { enabled = true } = {}) {
  const token = useSessionStore((state) => state.token);
  const onUnauthorized = useHandleUnauthorized();
  return useQuery({
    queryKey: followUpKeys.list(group, page),
    queryFn: ({ signal }) =>
      apiRequest(`/follow-ups?group=${group}&page=${page}`, { token, signal, onUnauthorized }),
    enabled: Boolean(token && enabled),
  });
}

export function useFollowUpCounts({ enabled = true } = {}) {
  const token = useSessionStore((state) => state.token);
  const onUnauthorized = useHandleUnauthorized();
  return useQuery({
    queryKey: followUpKeys.counts(),
    queryFn: ({ signal }) => apiRequest("/follow-ups/counts", { token, signal, onUnauthorized }),
    enabled: Boolean(token && enabled),
  });
}

/** Note that a member was contacted (the server ignores a double tap). */
export function useRecordFollowUp() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();
  return useMutation({
    mutationFn: ({ subscription, channel = "whatsapp" }) =>
      apiRequest("/follow-ups", { method: "POST", body: { subscription, channel }, token, onUnauthorized }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: followUpKeys.all }),
  });
}

export function useFollowUpTemplates({ enabled = true } = {}) {
  const token = useSessionStore((state) => state.token);
  const onUnauthorized = useHandleUnauthorized();
  return useQuery({
    queryKey: followUpKeys.templates(),
    queryFn: ({ signal }) => apiRequest("/follow-ups/templates", { token, signal, onUnauthorized }),
    enabled: Boolean(token && enabled),
    staleTime: 5 * 60 * 1000,
  });
}

export function useUpdateFollowUpTemplates() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();
  return useMutation({
    mutationFn: (body) =>
      apiRequest("/follow-ups/templates", { method: "PATCH", body, token, onUnauthorized }),
    onSuccess: (data) => queryClient.setQueryData(followUpKeys.templates(), data),
  });
}
