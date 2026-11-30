import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSessionStore } from "../auth/sessionStore.js";
import { apiRequest, apiRequestWithStatus } from "./client.js";

export const memberKeys = {
  all: ["members"],
  list: ({ search = "", gym = "", page = 1 } = {}) => [
    "members",
    "list",
    { search, gym, page },
  ],
  detail: (id) => ["members", "detail", String(id)],
};

/**
 * Fetch paginated members list from `GET /api/v1/members`.
 */
export function fetchMembersApi(
  { search = "", gym = "", page = 1 } = {},
  token,
  { signal, onUnauthorized } = {}
) {
  const params = new URLSearchParams();
  if (search && search.trim()) {
    params.set("search", search.trim());
  }
  if (gym !== undefined && gym !== null && String(gym).trim() !== "") {
    params.set("gym", String(gym).trim());
  }
  if (Number(page) > 1) {
    params.set("page", String(page));
  }

  const query = params.toString();
  const path = query ? `/members?${query}` : "/members";
  return apiRequest(path, { token, signal, onUnauthorized });
}

/**
 * Fetch a single member profile from `GET /api/v1/members/<id>`.
 */
export function fetchMemberApi(id, token, { signal, onUnauthorized } = {}) {
  return apiRequest(`/members/${id}`, { token, signal, onUnauthorized });
}

/**
 * Duplicate-safe member registration via `POST /api/v1/members`.
 * Returns `{ member, created }` where `created` is `true` for 201 and `false` for 200.
 */
export async function registerMemberApi(
  payload,
  token,
  { onUnauthorized } = {}
) {
  const { status, data } = await apiRequestWithStatus("/members", {
    method: "POST",
    body: payload,
    token,
    onUnauthorized,
  });

  return {
    member: data,
    created: status === 201,
  };
}

/**
 * Update member profile fields via `PATCH /api/v1/members/<id>`.
 */
export function updateMemberApi(id, payload, token, { onUnauthorized } = {}) {
  return apiRequest(`/members/${id}`, {
    method: "PATCH",
    body: payload,
    token,
    onUnauthorized,
  });
}

/**
 * Regenerate a member's QR token via `POST /api/v1/members/<id>/regenerate-qr`.
 */
export function regenerateMemberQrApi(id, token, { onUnauthorized } = {}) {
  return apiRequest(`/members/${id}/regenerate-qr`, {
    method: "POST",
    token,
    onUnauthorized,
  });
}

function useHandleUnauthorized() {
  const clearSession = useSessionStore((state) => state.clearSession);
  const queryClient = useQueryClient();

  return () => {
    clearSession();
    queryClient.clear();
  };
}

/**
 * Query hook for the paginated & searchable members directory.
 */
export function useMembers({ search = "", gym = "", page = 1 } = {}) {
  const token = useSessionStore((state) => state.token);
  const onUnauthorized = useHandleUnauthorized();

  return useQuery({
    queryKey: memberKeys.list({ search, gym, page }),
    queryFn: ({ signal }) =>
      fetchMembersApi({ search, gym, page }, token, { signal, onUnauthorized }),
    enabled: Boolean(token),
  });
}

/**
 * Query hook for a single member profile + QR token.
 */
export function useMember(id) {
  const token = useSessionStore((state) => state.token);
  const onUnauthorized = useHandleUnauthorized();

  return useQuery({
    queryKey: memberKeys.detail(id),
    queryFn: ({ signal }) =>
      fetchMemberApi(id, token, { signal, onUnauthorized }),
    enabled: Boolean(token && id),
  });
}

/**
 * Mutation hook for duplicate-safe member registration (`201` or `200`).
 */
export function useRegisterMember() {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: (payload) =>
      registerMemberApi(payload, token, { onUnauthorized }),
    onSuccess: ({ member }) => {
      if (member?.id !== undefined && member?.id !== null) {
        queryClient.setQueryData(memberKeys.detail(member.id), member);
      }
      queryClient.invalidateQueries({ queryKey: memberKeys.all });
    },
  });
}

/**
 * Mutation hook for updating a member's editable details.
 */
export function useUpdateMember(id) {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: (payload) =>
      updateMemberApi(id, payload, token, { onUnauthorized }),
    onSuccess: (updated) => {
      if (updated?.id !== undefined && updated?.id !== null) {
        queryClient.setQueryData(memberKeys.detail(updated.id), updated);
      }
      queryClient.invalidateQueries({ queryKey: memberKeys.all });
    },
  });
}

/**
 * Mutation hook for regenerating a member's QR membership token.
 */
export function useRegenerateMemberQr(id) {
  const token = useSessionStore((state) => state.token);
  const queryClient = useQueryClient();
  const onUnauthorized = useHandleUnauthorized();

  return useMutation({
    mutationFn: () => regenerateMemberQrApi(id, token, { onUnauthorized }),
    onSuccess: (updated) => {
      if (updated?.id !== undefined && updated?.id !== null) {
        queryClient.setQueryData(memberKeys.detail(updated.id), updated);
      }
      queryClient.invalidateQueries({ queryKey: memberKeys.all });
    },
  });
}
