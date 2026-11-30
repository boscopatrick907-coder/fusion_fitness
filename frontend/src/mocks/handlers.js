import { http, HttpResponse } from "msw";

export const mockUsers = {
  owner: {
    id: 1,
    name: "Chantal Mbarga",
    phone: "+237690000001",
    role: "owner",
    organization: { id: 1, name: "Fusion Fitness" },
    gyms: [{ id: 1, name: "Douala Akwa Flagship", city: "Douala" }],
  },
  main_manager: {
    id: 2,
    name: "Patrick Nkodo",
    phone: "+237690000002",
    role: "main_manager",
    organization: { id: 1, name: "Fusion Fitness" },
    gyms: [{ id: 1, name: "Douala Akwa Flagship", city: "Douala" }],
  },
  service_manager: {
    id: 3,
    name: "Nadine Fotso",
    phone: "+237690000003",
    role: "service_manager",
    organization: { id: 1, name: "Fusion Fitness" },
    gyms: [{ id: 1, name: "Douala Akwa Flagship", city: "Douala" }],
    services: [{ id: 1, name: "Weight Room", type: "subscription" }],
  },
  sales_manager: {
    id: 4,
    name: "Samuel Tchoupo",
    phone: "+237690000004",
    role: "service_manager",
    organization: { id: 1, name: "Fusion Fitness" },
    gyms: [{ id: 1, name: "Douala Akwa Flagship", city: "Douala" }],
    services: [{ id: 2, name: "Cafeteria", type: "daily_sales" }],
  },
  member: {
    id: 5,
    name: "Alain Eto'o",
    phone: "+237690000088",
    role: "member",
    organization: { id: 1, name: "Fusion Fitness" },
    gyms: [],
    services: [],
  },
};

const TOKEN_TO_USER = {
  "mock-token-owner": mockUsers.owner,
  "mock-token-main_manager": mockUsers.main_manager,
  "mock-token-service_manager": mockUsers.service_manager,
  "mock-token-sales_manager": mockUsers.sales_manager,
};

const PHONE_TO_ACCOUNT = {
  "690000001": { token: "mock-token-owner", user: mockUsers.owner },
  "690000002": { token: "mock-token-main_manager", user: mockUsers.main_manager },
  "690000003": { token: "mock-token-service_manager", user: mockUsers.service_manager },
  "690000004": { token: "mock-token-sales_manager", user: mockUsers.sales_manager },
  "690000088": { token: "mock-token-member", user: mockUsers.member },
};

function normalizeLocalPhone(phone) {
  const cleaned = String(phone || "").replace(/[\s()-]/g, "");
  if (cleaned.startsWith("+237")) {
    return cleaned.slice(4);
  }
  if (cleaned.startsWith("237") && cleaned.length === 12) {
    return cleaned.slice(3);
  }
  return cleaned;
}

export const handlers = [
  http.post("/api/v1/auth/login", async ({ request }) => {
    const body = await request.json().catch(() => ({}));
    const localPhone = normalizeLocalPhone(body?.phone);
    const pin = String(body?.pin ?? "");
    const organization = body?.organization;

    if (localPhone === "690000099") {
      return HttpResponse.json(
        {
          code: "account_locked",
          message: "Account temporarily locked after failed attempts.",
          details: { locked_until: "2026-11-30T15:30:00Z" },
        },
        { status: 403 }
      );
    }

    if (localPhone === "690000042") {
      return HttpResponse.json(
        {
          code: "throttled",
          message: "Too many requests. Please wait a moment.",
          details: {},
        },
        { status: 429 }
      );
    }

    if (localPhone === "690000020") {
      if (organization === undefined || organization === null || organization === "") {
        return HttpResponse.json(
          {
            code: "organization_required",
            message: "Please select your gym organization to sign in.",
            details: {},
          },
          { status: 400 }
        );
      }

      if (pin !== "1234") {
        return HttpResponse.json(
          {
            code: "invalid_credentials",
            message: "Incorrect phone number or PIN.",
            details: {},
          },
          { status: 401 }
        );
      }

      return HttpResponse.json(
        {
          token: "mock-token-main_manager",
          expires_at: "2026-12-07T10:00:00Z",
          user: {
            ...mockUsers.main_manager,
            organization: {
              id: Number(organization),
              name: `Fusion Fitness #${organization}`,
            },
          },
        },
        { status: 200 }
      );
    }

    const account = PHONE_TO_ACCOUNT[localPhone];
    if (!account || pin !== "1234") {
      return HttpResponse.json(
        {
          code: "invalid_credentials",
          message: "Incorrect phone number or PIN.",
          details: {},
        },
        { status: 401 }
      );
    }

    return HttpResponse.json(
      {
        token: account.token,
        expires_at: "2026-12-07T10:00:00Z",
        user: account.user,
      },
      { status: 200 }
    );
  }),

  http.get("/api/v1/auth/me", ({ request }) => {
    const authHeader = request.headers.get("Authorization") || "";
    const match = authHeader.match(/^Bearer\s+(.+)$/);
    const token = match ? match[1].trim() : "";
    const user = TOKEN_TO_USER[token];

    if (!user) {
      return HttpResponse.json(
        {
          code: "authentication_failed",
          message: "Invalid or expired token.",
          details: {},
        },
        { status: 401 }
      );
    }

    return HttpResponse.json(user, { status: 200 });
  }),

  http.post("/api/v1/auth/logout", ({ request }) => {
    const authHeader = request.headers.get("Authorization") || "";
    const match = authHeader.match(/^Bearer\s+(.+)$/);
    if (!match || !match[1].trim()) {
      return HttpResponse.json(
        {
          code: "not_authenticated",
          message: "Authentication credentials were not provided.",
          details: {},
        },
        { status: 401 }
      );
    }

    return new HttpResponse(null, { status: 204 });
  }),
];
