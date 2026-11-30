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

function toE164CameroonPhone(phone) {
  const local = normalizeLocalPhone(phone);
  return local ? `+237${local}` : String(phone || "").trim();
}

const DEFAULT_MEMBERS = [
  {
    id: 1,
    gym: 1,
    name: "Jean-Baptiste Nguepi Tchatchouang",
    phone: "+237690111222",
    photo: "",
    qr_token: "ff-qr-member-1-v1",
    created_by: 2,
    created_at: "2026-10-12T09:15:00Z",
    updated_at: "2026-10-12T09:15:00Z",
  },
  {
    id: 2,
    gym: 1,
    name: "Clarisse Bella",
    phone: "+237677223344",
    photo: "",
    qr_token: "ff-qr-member-2-v1",
    created_by: 2,
    created_at: "2026-11-04T14:20:00Z",
    updated_at: "2026-11-04T14:20:00Z",
  },
  {
    id: 3,
    gym: 1,
    name: "Brice Moukoko",
    phone: "+237655889900",
    photo: "",
    qr_token: "ff-qr-member-3-v1",
    created_by: 3,
    created_at: "2026-11-22T17:45:00Z",
    updated_at: "2026-11-22T17:45:00Z",
  },
];

let mockMembers = DEFAULT_MEMBERS.map((member) => ({ ...member }));
let nextMemberId = 4;
let qrSequence = 2;

export function resetMockMembers() {
  mockMembers = DEFAULT_MEMBERS.map((member) => ({ ...member }));
  nextMemberId = 4;
  qrSequence = 2;
}

function getAuthenticatedUser(request) {
  const authHeader = request.headers.get("Authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/);
  const token = match ? match[1].trim() : "";
  if (!token) {
    return {
      error: HttpResponse.json(
        {
          code: "not_authenticated",
          message: "Authentication credentials were not provided.",
          details: {},
        },
        { status: 401 }
      ),
    };
  }
  const user = TOKEN_TO_USER[token];
  if (!user) {
    return {
      error: HttpResponse.json(
        {
          code: "authentication_failed",
          message: "Invalid or expired token.",
          details: {},
        },
        { status: 401 }
      ),
    };
  }
  return { user };
}

function canReadMembersMock(user) {
  return (
    user.role === "owner" ||
    user.role === "main_manager" ||
    (user.role === "service_manager" &&
      user.services?.some((service) => service.type !== "daily_sales"))
  );
}

function canWriteMembersMock(user) {
  return (
    user.role === "main_manager" ||
    (user.role === "service_manager" &&
      user.services?.some((service) => service.type !== "daily_sales"))
  );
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

  http.get("/api/v1/members", ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (!canReadMembersMock(auth.user)) {
      return HttpResponse.json(
        {
          code: "forbidden_role",
          message: "You do not have permission to view members.",
          details: {},
        },
        { status: 403 }
      );
    }

    const url = new URL(request.url);
    const search = (url.searchParams.get("search") || "").trim().toLowerCase();
    const normalizedQuery = normalizeLocalPhone(search);
    const gymFilter = url.searchParams.get("gym");
    const page = Math.max(1, Number(url.searchParams.get("page") || 1));
    const pageSize = 20;

    let filtered = [...mockMembers];
    if (gymFilter) {
      filtered = filtered.filter((member) => String(member.gym) === String(gymFilter));
    }
    if (search) {
      filtered = filtered.filter((member) => {
        const nameMatch = member.name.toLowerCase().includes(search);
        const memberLocal = normalizeLocalPhone(member.phone);
        const phoneMatch =
          member.phone.toLowerCase().includes(search) ||
          (normalizedQuery.length > 0 && memberLocal.includes(normalizedQuery));
        return nameMatch || phoneMatch;
      });
    }

    const count = filtered.length;
    const start = (page - 1) * pageSize;
    const results = filtered.slice(start, start + pageSize);
    const next = start + pageSize < count ? `/api/v1/members?page=${page + 1}` : null;
    const previous = page > 1 ? `/api/v1/members?page=${page - 1}` : null;

    return HttpResponse.json({ count, next, previous, results }, { status: 200 });
  }),

  http.post("/api/v1/members", async ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (!canWriteMembersMock(auth.user)) {
      return HttpResponse.json(
        {
          code: "forbidden_role",
          message: "You do not have permission to register members.",
          details: {},
        },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const name = String(body?.name ?? "").trim();
    const rawPhone = String(body?.phone ?? "").trim();
    const localPhone = normalizeLocalPhone(rawPhone);

    const details = {};
    if (!name) details.name = ["This field may not be blank."];
    if (!localPhone) details.phone = ["This field may not be blank."];
    if (Object.keys(details).length > 0) {
      return HttpResponse.json(
        {
          code: "validation_error",
          message: "Validation failed.",
          details,
        },
        { status: 400 }
      );
    }

    if (localPhone === "690999999") {
      return HttpResponse.json(
        {
          code: "member_exists_in_other_gym",
          message: "This phone number is already registered at another gym location.",
          details: {},
        },
        { status: 409 }
      );
    }

    const existing = mockMembers.find(
      (member) => normalizeLocalPhone(member.phone) === localPhone
    );
    if (existing) {
      return HttpResponse.json(existing, { status: 200 });
    }

    const now = "2026-11-30T12:00:00Z";
    const createdMember = {
      id: nextMemberId++,
      gym: Number(body?.gym || auth.user.gyms?.[0]?.id || 1),
      name,
      phone: toE164CameroonPhone(rawPhone),
      photo: String(body?.photo ?? ""),
      qr_token: `ff-qr-member-${nextMemberId - 1}-v1`,
      created_by: auth.user.id,
      created_at: now,
      updated_at: now,
    };
    mockMembers = [createdMember, ...mockMembers];

    return HttpResponse.json(createdMember, { status: 201 });
  }),

  http.get("/api/v1/members/:id", ({ request, params }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (!canReadMembersMock(auth.user)) {
      return HttpResponse.json(
        {
          code: "forbidden_role",
          message: "You do not have permission to view members.",
          details: {},
        },
        { status: 403 }
      );
    }

    const member = mockMembers.find((item) => String(item.id) === String(params.id));
    if (!member) {
      return HttpResponse.json(
        {
          code: "not_found",
          message: "Member not found.",
          details: {},
        },
        { status: 404 }
      );
    }

    return HttpResponse.json(member, { status: 200 });
  }),

  http.patch("/api/v1/members/:id", async ({ request, params }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (!canWriteMembersMock(auth.user)) {
      return HttpResponse.json(
        {
          code: "forbidden_role",
          message: "You do not have permission to edit members.",
          details: {},
        },
        { status: 403 }
      );
    }

    const index = mockMembers.findIndex((item) => String(item.id) === String(params.id));
    if (index === -1) {
      return HttpResponse.json(
        {
          code: "not_found",
          message: "Member not found.",
          details: {},
        },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const current = mockMembers[index];
    const nextName =
      body?.name !== undefined ? String(body.name).trim() : current.name;
    const nextPhoneRaw =
      body?.phone !== undefined ? String(body.phone).trim() : current.phone;
    const nextLocalPhone = normalizeLocalPhone(nextPhoneRaw);

    const duplicate = mockMembers.find(
      (item) =>
        item.id !== current.id &&
        normalizeLocalPhone(item.phone) === nextLocalPhone
    );
    if (duplicate) {
      return HttpResponse.json(
        {
          code: "validation_error",
          message: "Validation failed.",
          details: {
            phone: [
              "A member with this phone number already exists in this organization.",
            ],
          },
        },
        { status: 400 }
      );
    }

    const updated = {
      ...current,
      name: nextName || current.name,
      phone: toE164CameroonPhone(nextPhoneRaw),
      photo: body?.photo !== undefined ? String(body.photo) : current.photo,
      updated_at: "2026-11-30T12:15:00Z",
    };
    mockMembers[index] = updated;

    return HttpResponse.json(updated, { status: 200 });
  }),

  http.post("/api/v1/members/:id/regenerate-qr", ({ request, params }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (!canWriteMembersMock(auth.user)) {
      return HttpResponse.json(
        {
          code: "forbidden_role",
          message: "You do not have permission to regenerate QR codes.",
          details: {},
        },
        { status: 403 }
      );
    }

    const index = mockMembers.findIndex((item) => String(item.id) === String(params.id));
    if (index === -1) {
      return HttpResponse.json(
        {
          code: "not_found",
          message: "Member not found.",
          details: {},
        },
        { status: 404 }
      );
    }

    const updated = {
      ...mockMembers[index],
      qr_token: `ff-qr-member-${mockMembers[index].id}-v${qrSequence++}`,
      updated_at: "2026-11-30T12:30:00Z",
    };
    mockMembers[index] = updated;

    return HttpResponse.json(updated, { status: 200 });
  }),
];
