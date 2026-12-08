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
    services: [{ id: 3, name: "Cafeteria", type: "daily_sales" }],
  },
  coach: {
    id: 6,
    name: "Coach Ebogo",
    phone: "+237690000005",
    role: "coach",
    organization: { id: 1, name: "Fusion Fitness" },
    gyms: [{ id: 1, name: "Douala Akwa Flagship", city: "Douala" }],
    services: [{ id: 1, name: "Weight Room", type: "subscription" }],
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
  "mock-token-coach": mockUsers.coach,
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

const DEFAULT_SERVICES = [
  {
    id: 1,
    gym: 1,
    name: "Weight Room",
    type: "subscription",
    active: true,
    created_at: "2026-10-01T08:00:00Z",
    updated_at: "2026-10-01T08:00:00Z",
  },
  {
    id: 2,
    gym: 1,
    name: "Boxing",
    type: "subscription",
    active: true,
    created_at: "2026-10-02T08:00:00Z",
    updated_at: "2026-10-02T08:00:00Z",
  },
  {
    id: 3,
    gym: 1,
    name: "Cafeteria",
    type: "daily_sales",
    active: true,
    created_at: "2026-10-03T08:00:00Z",
    updated_at: "2026-10-03T08:00:00Z",
  },
  {
    id: 4,
    gym: 1,
    name: "Event Hall",
    type: "rental",
    active: true,
    created_at: "2026-10-04T08:00:00Z",
    updated_at: "2026-10-04T08:00:00Z",
  },
];

const DEFAULT_PLANS = [
  {
    id: 1,
    service: 1,
    service_name: "Weight Room",
    gym: 1,
    name: "Monthly Pass",
    duration_days: 30,
    price: 15000,
    active: true,
    created_at: "2026-10-01T09:00:00Z",
    updated_at: "2026-10-01T09:00:00Z",
  },
  {
    id: 2,
    service: 1,
    service_name: "Weight Room",
    gym: 1,
    name: "Quarterly Pass",
    duration_days: 90,
    price: 40000,
    active: true,
    created_at: "2026-10-01T09:10:00Z",
    updated_at: "2026-10-01T09:10:00Z",
  },
  {
    id: 3,
    service: 2,
    service_name: "Boxing",
    gym: 1,
    name: "Boxing Monthly",
    duration_days: 30,
    price: 20000,
    active: true,
    created_at: "2026-10-02T09:00:00Z",
    updated_at: "2026-10-02T09:00:00Z",
  },
];

const DEFAULT_STAFF = [
  {
    id: 1,
    name: "Chantal Mbarga",
    phone: "+237690000001",
    role: "owner",
    is_active: true,
    is_locked: false,
    gyms: [{ id: 1, name: "Douala Akwa Flagship", city: "Douala" }],
    services: [],
    created_at: "2026-10-01T08:00:00Z",
    updated_at: "2026-10-01T08:00:00Z",
  },
  {
    id: 2,
    name: "Patrick Nkodo",
    phone: "+237690000002",
    role: "main_manager",
    is_active: true,
    is_locked: false,
    gyms: [{ id: 1, name: "Douala Akwa Flagship", city: "Douala" }],
    services: [],
    created_at: "2026-10-01T08:15:00Z",
    updated_at: "2026-10-01T08:15:00Z",
  },
  {
    id: 3,
    name: "Nadine Fotso",
    phone: "+237690000003",
    role: "service_manager",
    is_active: true,
    is_locked: false,
    gyms: [{ id: 1, name: "Douala Akwa Flagship", city: "Douala" }],
    services: [{ id: 1, name: "Weight Room", type: "subscription", gym: 1 }],
    created_at: "2026-10-01T08:30:00Z",
    updated_at: "2026-10-01T08:30:00Z",
  },
  {
    id: 4,
    name: "Samuel Tchoupo",
    phone: "+237690000004",
    role: "service_manager",
    is_active: true,
    is_locked: true,
    gyms: [{ id: 1, name: "Douala Akwa Flagship", city: "Douala" }],
    services: [{ id: 3, name: "Cafeteria", type: "daily_sales", gym: 1 }],
    created_at: "2026-10-01T08:45:00Z",
    updated_at: "2026-10-01T08:45:00Z",
  },
];

let mockServices = DEFAULT_SERVICES.map((item) => ({ ...item }));
let mockPlans = DEFAULT_PLANS.map((item) => ({ ...item }));
let mockStaff = DEFAULT_STAFF.map((item) => ({
  ...item,
  gyms: item.gyms.map((g) => ({ ...g })),
  services: item.services.map((s) => ({ ...s })),
}));
let nextServiceId = 5;
let nextPlanId = 4;
let nextStaffId = 5;

export function resetMockCatalog() {
  mockServices = DEFAULT_SERVICES.map((item) => ({ ...item }));
  mockPlans = DEFAULT_PLANS.map((item) => ({ ...item }));
  nextServiceId = 5;
  nextPlanId = 4;
}

export function resetMockStaff() {
  mockStaff = DEFAULT_STAFF.map((item) => ({
    ...item,
    gyms: item.gyms.map((g) => ({ ...g })),
    services: item.services.map((s) => ({ ...s })),
  }));
  nextStaffId = 5;
}

const DEFAULT_SUBSCRIPTIONS = [
  {
    id: 1,
    gym: 1,
    member: 1,
    member_name: "Jean-Baptiste Nguepi Tchatchouang",
    service: 1,
    service_name: "Weight Room",
    plan: 1,
    plan_name: "Monthly Pass",
    start_date: "2026-11-20",
    end_date: "2026-12-20",
    status: "active",
    state: "active",
    days_left: 20,
    created_by: 2,
    created_at: "2026-11-20T09:00:00Z",
    updated_at: "2026-11-20T09:00:00Z",
  },
  {
    id: 2,
    gym: 1,
    member: 2,
    member_name: "Clarisse Bella",
    service: 1,
    service_name: "Weight Room",
    plan: 1,
    plan_name: "Monthly Pass",
    start_date: "2026-10-26",
    end_date: "2026-11-25",
    status: "active",
    state: "expired",
    days_left: -5,
    created_by: 2,
    created_at: "2026-10-26T10:00:00Z",
    updated_at: "2026-10-26T10:00:00Z",
  },
];

const DEFAULT_PAYMENTS = [
  {
    id: 1,
    gym: 1,
    member: 1,
    member_name: "Jean-Baptiste Nguepi Tchatchouang",
    subscription: 1,
    service: 1,
    service_name: "Weight Room",
    amount: 15000,
    method: "cash",
    plan_price_snapshot: 15000,
    previous_end_date: null,
    period_end_date: "2026-12-20",
    days_added: 30,
    customer_name: "",
    customer_phone: "",
    event_date: null,
    note: "",
    status: "valid",
    cancel_reason: "",
    cancelled_by: null,
    cancelled_at: null,
    recorded_by: 2,
    created_at: "2026-11-20T09:00:00Z",
  },
  {
    id: 2,
    gym: 1,
    member: 2,
    member_name: "Clarisse Bella",
    subscription: 2,
    service: 1,
    service_name: "Weight Room",
    amount: 15000,
    method: "mtn_momo",
    plan_price_snapshot: 15000,
    previous_end_date: "2026-10-26",
    period_end_date: "2026-11-25",
    days_added: 30,
    customer_name: "",
    customer_phone: "",
    event_date: null,
    note: "",
    status: "valid",
    cancel_reason: "",
    cancelled_by: null,
    cancelled_at: null,
    recorded_by: 3,
    created_at: "2026-10-26T10:00:00Z",
  },
];

let mockSubscriptions = DEFAULT_SUBSCRIPTIONS.map((item) => ({ ...item }));
let mockPayments = DEFAULT_PAYMENTS.map((item) => ({ ...item }));
let mockRentalReplays = new Map(); // client_uuid -> payment
let nextSubscriptionId = 3;
let nextPaymentId = 3;

export function resetMockBilling() {
  mockSubscriptions = DEFAULT_SUBSCRIPTIONS.map((item) => ({ ...item }));
  mockPayments = DEFAULT_PAYMENTS.map((item) => ({ ...item }));
  mockRentalReplays = new Map();
  nextSubscriptionId = 3;
  nextPaymentId = 3;
}

function addDaysIso(baseIsoDate, durationDays) {
  const [y, m, d] = baseIsoDate.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + durationDays));
  const yyyy = next.getUTCFullYear();
  const mm = String(next.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(next.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Mirror of the server's plan_cancel_effect: what cancelling a payment would
 * do to its subscription. null for rentals and already-cancelled payments.
 */
function mockCancelEffect(payment) {
  if (!payment?.subscription || payment.status !== "valid") return null;
  const sub = mockSubscriptions.find((s) => s.id === payment.subscription);
  if (!sub) return null;
  const effect = { subscription: sub.id, end_date_before: sub.end_date };
  if (sub.status === "cancelled") return { ...effect, action: "none", end_date_after: sub.end_date };
  const othersValid = mockPayments.some(
    (p) => p.subscription === sub.id && p.id !== payment.id && p.status === "valid"
  );
  if (!othersValid) return { ...effect, action: "cancel_subscription", end_date_after: null };
  if (payment.previous_end_date && payment.period_end_date === sub.end_date) {
    return { ...effect, action: "restore_end_date", end_date_after: payment.previous_end_date };
  }
  return {
    ...effect,
    action: "remove_days",
    end_date_after: addDaysIso(sub.end_date, -(payment.days_added || 0)),
  };
}

function getTodayIsoDouala() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Douala",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

function diffDaysIso(endIso, startIso) {
  const [ey, em, ed] = endIso.split("-").map(Number);
  const [sy, sm, sd] = startIso.split("-").map(Number);
  return Math.round(
    (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86_400_000
  );
}

let mockSyncedUuids = new Set();
let nextCheckinId = 100;

export function resetMockCheckins() {
  mockSyncedUuids = new Set();
  nextCheckinId = 100;
}

function buildInitialDailySales() {
  const todayIso = getTodayIsoDouala();
  return [
    {
      id: 1,
      gym: 1,
      service: 3,
      service_name: "Cafeteria",
      date: todayIso,
      amount_cash: 25000,
      amount_momo: 10000,
      amount_orange: 5000,
      total: 40000,
      counted_cash: null,
      difference: null,
      status: "open",
      entered_by: 4,
      closed_by: null,
      closed_at: null,
      created_at: "2026-11-30T10:00:00Z",
      updated_at: "2026-11-30T10:00:00Z",
    },
  ];
}

let mockDailySales = buildInitialDailySales();
let nextDailySaleId = 2;

export function resetMockSales() {
  mockDailySales = buildInitialDailySales();
  nextDailySaleId = 2;
}


// --- Follow-ups ("Relances") ----------------------------------------------------
function makeFollowUpRows() {
  return {
    ending: [
      { subscription: 901, member: 1, member_name: "Paul Mbarga", member_phone: "+237690000011", service: 1, service_name: "Weight Room", plan: 1, plan_name: "Monthly Pass", end_date: "2026-12-10", days_left: 3, last_follow_up_at: null, last_follow_up_by: null, last_follow_up_channel: null },
      { subscription: 902, member: 2, member_name: "Awa Ngono", member_phone: "+237690000012", service: 1, service_name: "Weight Room", plan: 1, plan_name: "Monthly Pass", end_date: "2026-12-08", days_left: 1, last_follow_up_at: "2026-12-06T09:00:00Z", last_follow_up_by: "Abdou", last_follow_up_channel: "whatsapp" },
    ],
    ended: [
      { subscription: 903, member: 3, member_name: "Eric Fouda", member_phone: "+237690000013", service: 1, service_name: "Weight Room", plan: 1, plan_name: "Monthly Pass", end_date: "2026-12-01", days_left: -6, last_follow_up_at: null, last_follow_up_by: null, last_follow_up_channel: null },
    ],
    lapsed: [],
  };
}
let mockFollowUpRows = makeFollowUpRows();
let mockFollowUpTemplates = { gym: 1, gym_name: "Borne 15", ending: "", ended: "" };
export const mockFollowUpLog = [];

export function resetMockFollowUps() {
  mockFollowUpRows = makeFollowUpRows();
  mockFollowUpTemplates = { gym: 1, gym_name: "Borne 15", ending: "", ended: "" };
  mockFollowUpLog.length = 0;
}

function followUpReader(user) {
  return ["owner", "main_manager", "service_manager"].includes(user.role);
}

const forbiddenFollowUp = () =>
  HttpResponse.json({ code: "permission_denied", message: "Permission denied.", details: {} }, { status: 403 });

export const handlers = [
  http.get("/api/v1/health/live", () =>
    HttpResponse.json({ status: "ok" }, { status: 200 })
  ),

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

      const orgId = Number(organization);
      const scopedToken = `mock-token-main_manager-org-${orgId}`;
      const scopedUser = {
        ...mockUsers.main_manager,
        organization: {
          id: orgId,
          name: `Fusion Fitness #${orgId}`,
        },
      };
      TOKEN_TO_USER[scopedToken] = scopedUser;

      return HttpResponse.json(
        {
          token: scopedToken,
          expires_at: "2026-12-07T10:00:00Z",
          user: scopedUser,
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

  http.get("/api/v1/services", ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    const url = new URL(request.url);
    const gymFilter = url.searchParams.get("gym");
    const typeFilter = url.searchParams.get("type");
    const activeParam = url.searchParams.get("active");

    let filtered = [...mockServices];
    if (gymFilter) {
      filtered = filtered.filter((svc) => String(svc.gym) === String(gymFilter));
    }
    if (typeFilter) {
      filtered = filtered.filter((svc) => svc.type === typeFilter);
    }
    if (activeParam === "true" || activeParam === "false") {
      const wantActive = activeParam === "true";
      filtered = filtered.filter((svc) => svc.active === wantActive);
    }

    return HttpResponse.json(
      { count: filtered.length, next: null, previous: null, results: filtered },
      { status: 200 }
    );
  }),

  http.post("/api/v1/services", async ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (auth.user.role !== "main_manager") {
      return HttpResponse.json(
        {
          code: "forbidden_role",
          message: "Only main managers can create services.",
          details: {},
        },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const name = String(body?.name ?? "").trim();
    const type = body?.type;
    const gym = Number(body?.gym || auth.user.gyms?.[0]?.id || 1);

    if (!name) {
      return HttpResponse.json(
        {
          code: "validation_error",
          message: "Validation failed.",
          details: { name: ["Name cannot be blank."] },
        },
        { status: 400 }
      );
    }

    if (mockServices.some((svc) => svc.gym === gym && svc.name === name)) {
      return HttpResponse.json(
        {
          code: "validation_error",
          message: "Validation failed.",
          details: { name: ["A service with this name already exists in this gym."] },
        },
        { status: 400 }
      );
    }

    const created = {
      id: nextServiceId++,
      gym,
      name,
      type:
        type === "daily_sales"
          ? "daily_sales"
          : type === "rental"
          ? "rental"
          : "subscription",
      active: true,
      created_at: "2026-11-30T15:00:00Z",
      updated_at: "2026-11-30T15:00:00Z",
    };
    mockServices = [...mockServices, created];
    return HttpResponse.json(created, { status: 201 });
  }),

  http.patch("/api/v1/services/:id", async ({ request, params }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (auth.user.role !== "main_manager") {
      return HttpResponse.json(
        {
          code: "forbidden_role",
          message: "Only main managers can update services.",
          details: {},
        },
        { status: 403 }
      );
    }

    const index = mockServices.findIndex((svc) => String(svc.id) === String(params.id));
    if (index === -1) {
      return HttpResponse.json(
        { code: "not_found", message: "Service not found.", details: {} },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const current = mockServices[index];

    if (body?.type !== undefined && body.type !== current.type) {
      return HttpResponse.json(
        {
          code: "validation_error",
          message: "Validation failed.",
          details: { type: ["Service type cannot be changed."] },
        },
        { status: 400 }
      );
    }

    const nextName = body?.name !== undefined ? String(body.name).trim() : current.name;
    const updated = {
      ...current,
      name: nextName || current.name,
      active: body?.active !== undefined ? Boolean(body.active) : current.active,
      updated_at: "2026-11-30T15:05:00Z",
    };
    mockServices[index] = updated;
    return HttpResponse.json(updated, { status: 200 });
  }),

  http.get("/api/v1/plans", ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    const url = new URL(request.url);
    const serviceFilter = url.searchParams.get("service");
    const activeParam = url.searchParams.get("active");

    let filtered = [...mockPlans];
    if (serviceFilter) {
      filtered = filtered.filter((p) => String(p.service) === String(serviceFilter));
    }
    if (activeParam === "true" || activeParam === "false") {
      const wantActive = activeParam === "true";
      filtered = filtered.filter((p) => p.active === wantActive);
    }

    return HttpResponse.json(
      { count: filtered.length, next: null, previous: null, results: filtered },
      { status: 200 }
    );
  }),

  http.post("/api/v1/plans", async ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (auth.user.role !== "main_manager") {
      return HttpResponse.json(
        {
          code: "forbidden_role",
          message: "Only main managers can create plans.",
          details: {},
        },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const serviceObj = mockServices.find(
      (svc) => Number(svc.id) === Number(body?.service) && svc.active
    );
    if (!serviceObj) {
      return HttpResponse.json(
        {
          code: "validation_error",
          message: "Validation failed.",
          details: { service: ["Active service not found or not accessible."] },
        },
        { status: 400 }
      );
    }
    if (serviceObj.type !== "subscription") {
      return HttpResponse.json(
        {
          code: "validation_error",
          message: "Validation failed.",
          details: { service: ["Plans can only be created for subscription services."] },
        },
        { status: 400 }
      );
    }

    const created = {
      id: nextPlanId++,
      service: serviceObj.id,
      service_name: serviceObj.name,
      gym: serviceObj.gym,
      name: String(body?.name ?? "").trim(),
      duration_days: Number(body?.duration_days),
      price: Number(body?.price),
      active: true,
      created_at: "2026-11-30T15:10:00Z",
      updated_at: "2026-11-30T15:10:00Z",
    };
    mockPlans = [...mockPlans, created];
    return HttpResponse.json(created, { status: 201 });
  }),

  http.patch("/api/v1/plans/:id", async ({ request, params }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (auth.user.role !== "owner" && auth.user.role !== "main_manager") {
      return HttpResponse.json(
        {
          code: "forbidden_role",
          message: "You do not have permission to edit plans.",
          details: {},
        },
        { status: 403 }
      );
    }

    const index = mockPlans.findIndex((p) => String(p.id) === String(params.id));
    if (index === -1) {
      return HttpResponse.json(
        { code: "not_found", message: "Plan not found.", details: {} },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => ({}));
    if (auth.user.role === "owner") {
      const extraKeys = Object.keys(body || {}).filter((key) => key !== "price");
      if (extraKeys.length > 0) {
        return HttpResponse.json(
          {
            code: "forbidden_field",
            message: "Owners can only update plan prices.",
            details: {},
          },
          { status: 403 }
        );
      }
    }

    const current = mockPlans[index];
    const updated = {
      ...current,
      name: body?.name !== undefined ? String(body.name).trim() : current.name,
      duration_days:
        body?.duration_days !== undefined
          ? Number(body.duration_days)
          : current.duration_days,
      price: body?.price !== undefined ? Number(body.price) : current.price,
      active: body?.active !== undefined ? Boolean(body.active) : current.active,
      updated_at: "2026-11-30T15:15:00Z",
    };
    mockPlans[index] = updated;
    return HttpResponse.json(updated, { status: 200 });
  }),

  http.get("/api/v1/staff", ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (auth.user.role !== "owner" && auth.user.role !== "main_manager") {
      return HttpResponse.json(
        {
          code: "forbidden_role",
          message: "You do not have permission to view staff.",
          details: {},
        },
        { status: 403 }
      );
    }

    const url = new URL(request.url);
    const roleFilter = url.searchParams.get("role");
    const activeParam = url.searchParams.get("is_active");

    let filtered =
      auth.user.role === "owner"
        ? [...mockStaff]
        : mockStaff.filter((s) => s.role !== "owner");

    if (roleFilter) {
      filtered = filtered.filter((s) => s.role === roleFilter);
    }
    if (activeParam === "true" || activeParam === "false") {
      const wantActive = activeParam === "true";
      filtered = filtered.filter((s) => s.is_active === wantActive);
    }

    return HttpResponse.json(
      { count: filtered.length, next: null, previous: null, results: filtered },
      { status: 200 }
    );
  }),

  http.post("/api/v1/staff", async ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (auth.user.role !== "owner" && auth.user.role !== "main_manager") {
      return HttpResponse.json(
        { code: "forbidden_role", message: "Permission denied.", details: {} },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const allowedRole =
      auth.user.role === "owner" ? "main_manager" : "service_manager";
    if (body?.role !== allowedRole) {
      return HttpResponse.json(
        {
          code: "forbidden_role",
          message: "You cannot create a user with this role.",
          details: {},
        },
        { status: 403 }
      );
    }

    const localPhone = normalizeLocalPhone(body?.phone);
    if (mockStaff.some((s) => normalizeLocalPhone(s.phone) === localPhone)) {
      return HttpResponse.json(
        {
          code: "validation_error",
          message: "Validation failed.",
          details: { phone: ["A staff account with this phone already exists."] },
        },
        { status: 400 }
      );
    }

    const gymIds = Array.isArray(body?.gyms) ? body.gyms : [];
    const actorGyms = auth.user.gyms || [];
    const assignedGyms = actorGyms.filter((g) => gymIds.includes(g.id));
    const serviceIds = Array.isArray(body?.services) ? body.services : [];
    const assignedServices = mockServices
      .filter((s) => serviceIds.includes(s.id))
      .map(({ id, name, type, gym }) => ({ id, name, type, gym }));

    const created = {
      id: nextStaffId++,
      name: String(body?.name ?? "").trim(),
      phone: toE164CameroonPhone(body?.phone),
      role: body.role,
      is_active: true,
      is_locked: false,
      gyms: assignedGyms.length > 0 ? assignedGyms : actorGyms.slice(0, 1),
      services: body.role === "service_manager" ? assignedServices : [],
      created_at: "2026-11-30T15:20:00Z",
      updated_at: "2026-11-30T15:20:00Z",
    };
    mockStaff = [...mockStaff, created];
    return HttpResponse.json(created, { status: 201 });
  }),

  http.patch("/api/v1/staff/:id", async ({ request, params }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    const index = mockStaff.findIndex((s) => String(s.id) === String(params.id));
    if (index === -1) {
      return HttpResponse.json(
        { code: "not_found", message: "Staff member not found.", details: {} },
        { status: 404 }
      );
    }

    const target = mockStaff[index];
    const allowed =
      (auth.user.role === "owner" && target.role === "main_manager") ||
      (auth.user.role === "main_manager" && ["service_manager", "coach"].includes(target.role));
    if (!allowed) {
      return HttpResponse.json(
        {
          code: "permission_denied",
          message: "You cannot edit this staff account.",
          details: {},
        },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const updated = { ...target, updated_at: "2026-11-30T15:25:00Z" };

    if (body?.name !== undefined) {
      updated.name = String(body.name).trim();
    }
    if (body?.phone !== undefined) {
      updated.phone = toE164CameroonPhone(body.phone);
    }
    if (body?.is_active !== undefined) {
      updated.is_active = Boolean(body.is_active);
    }
    if (body?.unlock === true) {
      updated.is_locked = false;
    }
    if (body?.role === "coach" || body?.role === "service_manager") {
      updated.role = body.role;
    }
    if (Array.isArray(body?.services) && ["service_manager", "coach"].includes(updated.role)) {
      updated.services = mockServices
        .filter((s) => body.services.includes(s.id))
        .map(({ id, name, type, gym }) => ({ id, name, type, gym }));
    }

    mockStaff[index] = updated;
    return HttpResponse.json(updated, { status: 200 });
  }),

  http.get("/api/v1/follow-ups/counts", ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;
    if (!followUpReader(auth.user)) return forbiddenFollowUp();
    const body = {};
    for (const [group, rows] of Object.entries(mockFollowUpRows)) {
      body[group] = { total: rows.length, to_contact: rows.filter((r) => !r.last_follow_up_at).length };
    }
    return HttpResponse.json(body);
  }),

  http.get("/api/v1/follow-ups/templates", ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;
    if (!followUpReader(auth.user)) return forbiddenFollowUp();
    return HttpResponse.json(mockFollowUpTemplates);
  }),

  http.patch("/api/v1/follow-ups/templates", async ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;
    if (auth.user.role !== "main_manager") return forbiddenFollowUp();
    const body = await request.json();
    mockFollowUpTemplates = { ...mockFollowUpTemplates, ...body };
    return HttpResponse.json(mockFollowUpTemplates);
  }),

  http.get("/api/v1/follow-ups", ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;
    if (!followUpReader(auth.user)) return forbiddenFollowUp();
    const group = new URL(request.url).searchParams.get("group") || "ending";
    const rows = mockFollowUpRows[group] || [];
    return HttpResponse.json({ count: rows.length, next: null, previous: null, results: rows });
  }),

  http.post("/api/v1/follow-ups", async ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;
    if (!["main_manager", "service_manager"].includes(auth.user.role)) return forbiddenFollowUp();
    const body = await request.json();
    mockFollowUpLog.push(body);
    for (const rows of Object.values(mockFollowUpRows)) {
      const row = rows.find((r) => r.subscription === body.subscription);
      if (row) {
        row.last_follow_up_at = "2026-12-07T10:00:00Z";
        row.last_follow_up_by = auth.user.name;
        row.last_follow_up_channel = body.channel;
      }
    }
    return HttpResponse.json({ id: mockFollowUpLog.length, subscription: body.subscription, channel: body.channel }, { status: 201 });
  }),

  http.get("/api/v1/subscriptions", ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (!canReadMembersMock(auth.user)) {
      return HttpResponse.json(
        { code: "forbidden_role", message: "Permission denied.", details: {} },
        { status: 403 }
      );
    }

    const url = new URL(request.url);
    const memberParam = url.searchParams.get("member");
    const serviceParam = url.searchParams.get("service");
    const stateParam = url.searchParams.get("state");

    let filtered = [...mockSubscriptions];
    if (memberParam) {
      filtered = filtered.filter((s) => String(s.member) === String(memberParam));
    }
    if (serviceParam) {
      filtered = filtered.filter((s) => String(s.service) === String(serviceParam));
    }
    if (stateParam) {
      filtered = filtered.filter((s) => s.state === stateParam);
    }

    return HttpResponse.json(
      { count: filtered.length, next: null, previous: null, results: filtered },
      { status: 200 }
    );
  }),

  http.post("/api/v1/subscriptions", async ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (!canWriteMembersMock(auth.user)) {
      return HttpResponse.json(
        { code: "forbidden_role", message: "Permission denied.", details: {} },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const memberObj = mockMembers.find((m) => m.id === Number(body?.member));
    const planObj = mockPlans.find((p) => p.id === Number(body?.plan));
    if (!memberObj || !planObj) {
      return HttpResponse.json(
        { code: "not_found", message: "Member or plan not found.", details: {} },
        { status: 404 }
      );
    }

    const existing = mockSubscriptions.find(
      (s) =>
        s.member === memberObj.id &&
        s.service === planObj.service &&
        s.status !== "cancelled"
    );
    if (existing) {
      return HttpResponse.json(
        {
          code: "subscription_exists",
          message:
            "This member already has a subscription for this service. Renew it instead.",
          details: { subscription: existing.id },
        },
        { status: 409 }
      );
    }

    const todayIso = getTodayIsoDouala();
    const endDate = addDaysIso(todayIso, planObj.duration_days);
    const daysLeft = planObj.duration_days;
    const subId = nextSubscriptionId++;
    const subscription = {
      id: subId,
      gym: memberObj.gym,
      member: memberObj.id,
      member_name: memberObj.name,
      service: planObj.service,
      service_name: planObj.service_name,
      plan: planObj.id,
      plan_name: planObj.name,
      start_date: todayIso,
      end_date: endDate,
      status: "active",
      state: daysLeft <= 7 ? "expiring_soon" : "active",
      days_left: daysLeft,
      created_by: auth.user.id,
      created_at: "2026-11-30T15:30:00Z",
      updated_at: "2026-11-30T15:30:00Z",
    };

    const payment = {
      id: nextPaymentId++,
      gym: memberObj.gym,
      member: memberObj.id,
      member_name: memberObj.name,
      subscription: subId,
      service: planObj.service,
      service_name: planObj.service_name,
      amount: planObj.price,
      method: body?.method || "cash",
      plan_price_snapshot: planObj.price,
      previous_end_date: null,
      period_end_date: endDate,
      days_added: planObj.duration_days,
      customer_name: "",
      customer_phone: "",
      event_date: null,
      note: "",
      status: "valid",
      cancel_reason: "",
      cancelled_by: null,
      cancelled_at: null,
      recorded_by: auth.user.id,
      created_at: "2026-11-30T15:30:00Z",
    };

    mockSubscriptions = [...mockSubscriptions, subscription];
    mockPayments = [payment, ...mockPayments];
    return HttpResponse.json({ subscription, payment }, { status: 201 });
  }),

  http.post("/api/v1/subscriptions/:id/renew", async ({ request, params }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (!canWriteMembersMock(auth.user)) {
      return HttpResponse.json(
        { code: "forbidden_role", message: "Permission denied.", details: {} },
        { status: 403 }
      );
    }

    const index = mockSubscriptions.findIndex(
      (s) => String(s.id) === String(params.id)
    );
    if (index === -1) {
      return HttpResponse.json(
        { code: "not_found", message: "Subscription not found.", details: {} },
        { status: 404 }
      );
    }

    const current = mockSubscriptions[index];
    const body = await request.json().catch(() => ({}));
    const chosenPlan =
      mockPlans.find((p) => p.id === Number(body?.plan || current.plan)) ||
      mockPlans[0];

    const todayIso = getTodayIsoDouala();
    const isStillActive = current.days_left >= 0 && current.end_date >= todayIso;
    const baseDate = isStillActive ? current.end_date : todayIso;
    const newEndDate = addDaysIso(baseDate, chosenPlan.duration_days);
    const daysLeft = diffDaysIso(newEndDate, todayIso);

    const updatedSubscription = {
      ...current,
      plan: chosenPlan.id,
      plan_name: chosenPlan.name,
      end_date: newEndDate,
      days_left: daysLeft,
      state: daysLeft <= 7 ? "expiring_soon" : "active",
      updated_at: "2026-11-30T15:35:00Z",
    };
    mockSubscriptions[index] = updatedSubscription;

    const payment = {
      id: nextPaymentId++,
      gym: current.gym,
      member: current.member,
      member_name: current.member_name,
      subscription: current.id,
      service: current.service,
      service_name: current.service_name,
      amount: chosenPlan.price,
      method: body?.method || "cash",
      plan_price_snapshot: chosenPlan.price,
      previous_end_date: current.end_date,
      period_end_date: newEndDate,
      days_added: chosenPlan.duration_days,
      customer_name: "",
      customer_phone: "",
      event_date: null,
      note: "",
      status: "valid",
      cancel_reason: "",
      cancelled_by: null,
      cancelled_at: null,
      recorded_by: auth.user.id,
      created_at: "2026-11-30T15:35:00Z",
    };
    mockPayments = [payment, ...mockPayments];

    return HttpResponse.json(
      { subscription: updatedSubscription, payment },
      { status: 200 }
    );
  }),

  http.get("/api/v1/payments", ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (!canReadMembersMock(auth.user)) {
      return HttpResponse.json(
        { code: "forbidden_role", message: "Permission denied.", details: {} },
        { status: 403 }
      );
    }

    const url = new URL(request.url);
    const memberParam = url.searchParams.get("member");
    const serviceParam = url.searchParams.get("service");
    const statusParam = url.searchParams.get("status");
    const methodParam = url.searchParams.get("method");

    let filtered = [...mockPayments];
    if (memberParam) {
      filtered = filtered.filter((p) => String(p.member) === String(memberParam));
    }
    if (serviceParam) {
      filtered = filtered.filter((p) => String(p.service) === String(serviceParam));
    }
    if (statusParam) {
      filtered = filtered.filter((p) => p.status === statusParam);
    }
    if (methodParam) {
      filtered = filtered.filter((p) => p.method === methodParam);
    }

    return HttpResponse.json(
      { count: filtered.length, next: null, previous: null, results: filtered },
      { status: 200 }
    );
  }),

  http.post("/api/v1/payments", async ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (
      auth.user.role !== "main_manager" &&
      auth.user.role !== "service_manager"
    ) {
      return HttpResponse.json(
        { code: "forbidden", message: "Permission denied.", details: {} },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const replay = body?.client_uuid && mockRentalReplays.get(body.client_uuid);
    if (replay) {
      return HttpResponse.json(replay, {
        status: 201,
        headers: { "Idempotent-Replayed": "true" },
      });
    }
    const serviceObj = mockServices.find(
      (s) => Number(s.id) === Number(body?.service)
    );
    if (!serviceObj) {
      return HttpResponse.json(
        {
          code: "validation_error",
          message: "Validation failed.",
          details: { service: ["Invalid service."] },
        },
        { status: 400 }
      );
    }

    if (
      auth.user.role === "service_manager" &&
      !(auth.user.services || []).some((s) => Number(s.id) === Number(serviceObj.id))
    ) {
      return HttpResponse.json(
        { code: "not_your_service", message: "You do not manage this service.", details: {} },
        { status: 403 }
      );
    }

    if (serviceObj.type !== "rental") {
      return HttpResponse.json(
        {
          code: "not_rental_service",
          message: "Only rental services take direct payments.",
          details: {},
        },
        { status: 400 }
      );
    }

    if (!serviceObj.active) {
      return HttpResponse.json(
        {
          code: "service_unavailable",
          message: "This service is deactivated.",
          details: {},
        },
        { status: 400 }
      );
    }

    const amount = Number(body?.amount);
    const customerName = String(body?.customer_name ?? "").trim();
    const fieldErrors = {};
    if (customerName.length < 2) {
      fieldErrors.customer_name = ["Enter the customer's name."];
    }
    if (!Number.isInteger(amount) || amount < 1 || amount > 10_000_000) {
      fieldErrors.amount = ["Enter a whole integer between 1 and 10 000 000."];
    }
    if (!["cash", "mtn_momo", "orange_money"].includes(body?.method)) {
      fieldErrors.method = ["Select a valid method."];
    }
    if (Object.keys(fieldErrors).length > 0) {
      return HttpResponse.json(
        { code: "validation_error", message: "Validation failed.", details: fieldErrors },
        { status: 400 }
      );
    }

    const created = {
      id: nextPaymentId++,
      gym: serviceObj.gym,
      member: null,
      member_name: null,
      subscription: null,
      service: serviceObj.id,
      service_name: serviceObj.name,
      amount,
      method: body.method,
      plan_price_snapshot: null,
      previous_end_date: null,
      period_end_date: null,
      days_added: null,
      customer_name: customerName,
      customer_phone: String(body?.customer_phone ?? "").trim(),
      event_date: body?.event_date || null,
      note: String(body?.note ?? "").trim(),
      status: "valid",
      cancel_reason: "",
      cancelled_by: null,
      cancelled_at: null,
      recorded_by: auth.user.id,
      created_at: "2026-12-03T10:00:00Z",
    };

    mockPayments = [created, ...mockPayments];
    if (body?.client_uuid) mockRentalReplays.set(body.client_uuid, created);
    return HttpResponse.json(created, { status: 201 });
  }),

  http.get("/api/v1/payments/:id", ({ request, params }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;
    const payment = mockPayments.find((p) => String(p.id) === String(params.id));
    if (!payment) {
      return HttpResponse.json(
        { code: "not_found", message: "Payment not found.", details: {} },
        { status: 404 }
      );
    }
    return HttpResponse.json({ ...payment, cancel_effect: mockCancelEffect(payment) });
  }),

  http.post("/api/v1/payments/:id/cancel", async ({ request, params }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (auth.user.role !== "main_manager") {
      return HttpResponse.json(
        {
          code: "forbidden",
          message: "Only the main manager can cancel payments.",
          details: {},
        },
        { status: 403 }
      );
    }

    const index = mockPayments.findIndex((p) => String(p.id) === String(params.id));
    if (index === -1) {
      return HttpResponse.json(
        { code: "not_found", message: "Payment not found.", details: {} },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const reason = String(body?.reason ?? "").trim();
    if (reason.length < 3) {
      return HttpResponse.json(
        {
          code: "validation_error",
          message: "Validation failed.",
          details: { reason: ["Say why the payment is cancelled."] },
        },
        { status: 400 }
      );
    }

    const effect = mockCancelEffect(mockPayments[index]); // computed before cancelling
    const updated = {
      ...mockPayments[index],
      status: "cancelled",
      cancel_reason: reason,
      cancelled_by: auth.user.id,
      cancelled_at: "2026-11-30T15:40:00Z",
    };
    mockPayments[index] = updated;

    const subIdx = effect
      ? mockSubscriptions.findIndex((s) => s.id === effect.subscription)
      : -1;
    if (subIdx !== -1 && effect.action === "cancel_subscription") {
      mockSubscriptions[subIdx] = { ...mockSubscriptions[subIdx], status: "cancelled", state: "expired" };
    } else if (subIdx !== -1 && effect.action !== "none") {
      mockSubscriptions[subIdx] = { ...mockSubscriptions[subIdx], end_date: effect.end_date_after };
    }

    return HttpResponse.json(updated, { status: 200 });
  }),

  http.get("/api/v1/checkins/active-members", ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (!canWriteMembersMock(auth.user)) {
      return HttpResponse.json(
        {
          code: "forbidden_role",
          message: "You do not work the door of this service.",
          details: {},
        },
        { status: 403 }
      );
    }

    const url = new URL(request.url);
    const serviceId = Number(url.searchParams.get("service") || 0);
    if (!serviceId) {
      return HttpResponse.json(
        {
          code: "validation_error",
          message: "Choose a service.",
          details: { service: ["Required."] },
        },
        { status: 400 }
      );
    }

    const todayIso = getTodayIsoDouala();
    return HttpResponse.json(
      {
        service: serviceId,
        today: todayIso,
        generated_at: "2026-11-30T16:00:00Z",
        members: [
          {
            member: 1,
            name: "Jean-Baptiste Nguepi Tchatchouang",
            phone: "+237690111222",
            qr_token: "ff-qr-member-1-v1",
            subscription: 1,
            start_date: addDaysIso(todayIso, -10),
            end_date: addDaysIso(todayIso, 20),
            status: "active",
          },
          {
            member: 2,
            name: "Clarisse Bella",
            phone: "+237677223344",
            qr_token: "ff-qr-member-2-v1",
            subscription: 2,
            start_date: addDaysIso(todayIso, -35),
            end_date: addDaysIso(todayIso, -5),
            status: "active",
          },
          {
            member: 3,
            name: "Brice Moukoko",
            phone: "+237655889900",
            qr_token: "ff-qr-member-3-v1",
            subscription: 3,
            start_date: addDaysIso(todayIso, -27),
            end_date: addDaysIso(todayIso, 3),
            status: "active",
          },
          {
            member: 4,
            name: "Mireille Frozen",
            phone: "+237699776655",
            qr_token: "ff-qr-member-4-v1",
            subscription: 4,
            start_date: addDaysIso(todayIso, -15),
            end_date: addDaysIso(todayIso, 15),
            status: "frozen",
          },
        ],
      },
      { status: 200 }
    );
  }),

  http.post("/api/v1/checkins/sync", async ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (!canWriteMembersMock(auth.user)) {
      return HttpResponse.json(
        {
          code: "forbidden_role",
          message: "You do not work the door of this service.",
          details: {},
        },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const items = Array.isArray(body?.items) ? body.items : [];

    const results = items.map((item) => {
      if (mockSyncedUuids.has(item.client_uuid)) {
        return {
          client_uuid: item.client_uuid,
          outcome: "duplicate",
          result: "accepted",
          reason: "",
          checkin: nextCheckinId,
        };
      }

      mockSyncedUuids.add(item.client_uuid);

      if (item.qr_token === "ff-qr-server-expired") {
        return {
          client_uuid: item.client_uuid,
          outcome: "created",
          result: "rejected",
          reason: "expired",
          checkin: 999,
        };
      }

      return {
        client_uuid: item.client_uuid,
        outcome: "created",
        result: "accepted",
        reason: "",
        checkin: nextCheckinId++,
      };
    });

    return HttpResponse.json({ results }, { status: 200 });
  }),

  http.get("/api/v1/daily-sales", ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    const url = new URL(request.url);
    const serviceParam = url.searchParams.get("service");
    const dateParam = url.searchParams.get("date");
    const statusParam = url.searchParams.get("status");

    let filtered = [...mockDailySales];
    if (serviceParam) {
      filtered = filtered.filter((s) => String(s.service) === String(serviceParam));
    }
    if (dateParam) {
      filtered = filtered.filter((s) => s.date === dateParam);
    }
    if (statusParam) {
      filtered = filtered.filter((s) => s.status === statusParam);
    }

    return HttpResponse.json(
      { count: filtered.length, next: null, previous: null, results: filtered },
      { status: 200 }
    );
  }),

  http.post("/api/v1/daily-sales", async ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (auth.user.role === "owner") {
      return HttpResponse.json(
        { code: "forbidden_role", message: "Permission denied.", details: {} },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const serviceObj = mockServices.find(
      (s) => s.id === Number(body?.service) && s.type === "daily_sales"
    );
    if (!serviceObj) {
      return HttpResponse.json(
        { code: "not_daily_sales", message: "Invalid daily sales service.", details: {} },
        { status: 400 }
      );
    }

    const day = body?.date || getTodayIsoDouala();
    const existing = mockDailySales.find(
      (s) => s.service === serviceObj.id && s.date === day
    );
    if (existing) {
      return HttpResponse.json(
        {
          code: "sale_exists",
          message: "Daily sales for this service and date already exist.",
          details: { daily_sale: existing.id },
        },
        { status: 409 }
      );
    }

    const cash = Number(body?.amount_cash ?? 0);
    const momo = Number(body?.amount_momo ?? 0);
    const orange = Number(body?.amount_orange ?? 0);
    const created = {
      id: nextDailySaleId++,
      gym: serviceObj.gym,
      service: serviceObj.id,
      service_name: serviceObj.name,
      date: day,
      amount_cash: cash,
      amount_momo: momo,
      amount_orange: orange,
      total: cash + momo + orange,
      counted_cash: null,
      difference: null,
      status: "open",
      entered_by: auth.user.id,
      closed_by: null,
      closed_at: null,
      created_at: "2026-11-30T16:15:00Z",
      updated_at: "2026-11-30T16:15:00Z",
    };
    mockDailySales = [created, ...mockDailySales];
    return HttpResponse.json(created, { status: 201 });
  }),

  http.patch("/api/v1/daily-sales/:id", async ({ request, params }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (auth.user.role === "owner") {
      return HttpResponse.json(
        { code: "forbidden_role", message: "Permission denied.", details: {} },
        { status: 403 }
      );
    }

    const index = mockDailySales.findIndex(
      (s) => String(s.id) === String(params.id)
    );
    if (index === -1) {
      return HttpResponse.json(
        { code: "not_found", message: "Daily sale not found.", details: {} },
        { status: 404 }
      );
    }

    const current = mockDailySales[index];
    const body = await request.json().catch(() => ({}));

    if (current.status === "closed") {
      if (auth.user.role !== "main_manager") {
        return HttpResponse.json(
          {
            code: "closed",
            message: "This day is closed. Only the main manager can correct it.",
            details: {},
          },
          { status: 403 }
        );
      }
      if (!String(body?.reason ?? "").trim()) {
        return HttpResponse.json(
          {
            code: "validation_error",
            message: "Validation failed.",
            details: { reason: ["Required for a closed day."] },
          },
          { status: 400 }
        );
      }
    } else if (body?.counted_cash !== undefined) {
      return HttpResponse.json(
        {
          code: "validation_error",
          message: "Validation failed.",
          details: { counted_cash: ["Close the day to enter it."] },
        },
        { status: 400 }
      );
    }

    const cash =
      body?.amount_cash !== undefined
        ? Number(body.amount_cash)
        : current.amount_cash;
    const momo =
      body?.amount_momo !== undefined
        ? Number(body.amount_momo)
        : current.amount_momo;
    const orange =
      body?.amount_orange !== undefined
        ? Number(body.amount_orange)
        : current.amount_orange;
    const counted =
      body?.counted_cash !== undefined
        ? Number(body.counted_cash)
        : current.counted_cash;

    const updated = {
      ...current,
      amount_cash: cash,
      amount_momo: momo,
      amount_orange: orange,
      total: cash + momo + orange,
      counted_cash: counted,
      difference:
        current.status === "closed" && counted !== null ? counted - cash : null,
      updated_at: `2026-11-30T16:${String(20 + index).padStart(2, "0")}:00Z`,
    };
    mockDailySales[index] = updated;
    return HttpResponse.json(updated, { status: 200 });
  }),

  http.post("/api/v1/daily-sales/:id/close", async ({ request, params }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    if (auth.user.role === "owner") {
      return HttpResponse.json(
        { code: "forbidden_role", message: "Permission denied.", details: {} },
        { status: 403 }
      );
    }

    const index = mockDailySales.findIndex(
      (s) => String(s.id) === String(params.id)
    );
    if (index === -1) {
      return HttpResponse.json(
        { code: "not_found", message: "Daily sale not found.", details: {} },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const current = mockDailySales[index];
    const counted = Number(body?.counted_cash ?? 0);

    const updated = {
      ...current,
      counted_cash: counted,
      difference: counted - current.amount_cash,
      status: "closed",
      closed_by: auth.user.id,
      closed_at: "2026-11-30T16:25:00Z",
      updated_at: "2026-11-30T16:25:00Z",
    };
    mockDailySales[index] = updated;
    return HttpResponse.json(updated, { status: 200 });
  }),

  http.get("/api/v1/reports/revenue", ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;
    if (auth.user.role === "coach") {
      return HttpResponse.json({ code: "forbidden", message: "No money for coaches.", details: {} }, { status: 403 });
    }
    const url = new URL(request.url);
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    if (!from || !to || from > to) {
      return HttpResponse.json({ code: "validation_error", message: "Choose a period.", details: {} }, { status: 400 });
    }
    // Same shape as the server: one bar per day for short periods.
    const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
    const series = Array.from({ length: Math.min(days, 31) }, (_, i) => {
      const day = addDaysIso(from, i);
      return { start: day, end: day, total: i === Math.min(days, 31) - 1 ? 95000 : 40000 };
    });
    const total = series.reduce((sum, b) => sum + b.total, 0);
    return HttpResponse.json({
      gym: { id: 1, name: "Douala Akwa Flagship" },
      from, to, days, granularity: "day",
      totals: { total, cash: Math.round(total * 0.6), mtn_momo: Math.round(total * 0.25),
                orange_money: total - Math.round(total * 0.6) - Math.round(total * 0.25) },
      average_per_day: Math.round(total / days),
      best_day: { date: to, total: 95000 },
      previous: { from, to, total: 80000, change_pct: days === 1 ? 18.8 : null },
      series,
      by_service: [
        { id: 1, name: "Weight Room", type: "subscription", active: true, total: Math.round(total * 0.7),
          cash: 0, mtn_momo: 0, orange_money: 0, share_pct: 70, sessions_sold: 3, new_subscriptions: 2,
          renewals: 1, checkins: { accepted: 14, refused: 2 } },
        { id: 4, name: "Event Hall", type: "rental", active: true, total: total - Math.round(total * 0.7),
          cash: 0, mtn_momo: 0, orange_money: 0, share_pct: 30, sessions_sold: 0, new_subscriptions: 0, renewals: 0 },
      ],
      by_kind: { subscription: total, registration: 0, session: 0, rental: 0, daily_sales: 0 },
      counts: { checkins_accepted: 14, checkins_refused: 2, sessions_sold: 3, new_subscriptions: 2,
                renewals: 1, new_members: 2, cancelled_payments: { count: 1, amount: 15000 } },
      registration: { count: 2, total: 10000, cash: 10000, mtn_momo: 0, orange_money: 0 },
    });
  }),

  http.get("/api/v1/reports/dashboard", ({ request }) => {
    const auth = getAuthenticatedUser(request);
    if (auth.error) return auth.error;

    const todayIso = getTodayIsoDouala();
    return HttpResponse.json(
      {
        gym: { id: 1, name: "Douala Akwa Flagship" },
        date: todayIso,
        month_start: `${todayIso.slice(0, 7)}-01`,
        totals: {
          today: {
            total: 95000,
            cash: 55000,
            mtn_momo: 25000,
            orange_money: 15000,
          },
          month: {
            total: 1250000,
            cash: 750000,
            mtn_momo: 320000,
            orange_money: 180000,
          },
        },
        cancelled_today: { count: 1, amount: 15000 },
        checkins_today: { accepted: 18, rejected: 2 },
        services: [
          {
            id: 1,
            name: "Weight Room",
            type: "subscription",
            active: true,
            today: {
              total: 55000,
              cash: 30000,
              mtn_momo: 15000,
              orange_money: 10000,
            },
            month: {
              total: 850000,
              cash: 500000,
              mtn_momo: 220000,
              orange_money: 130000,
            },
            checkins_today: { accepted: 14, rejected: 2 },
          },
          {
            id: 3,
            name: "Cafeteria",
            type: "daily_sales",
            active: true,
            today: {
              total: 40000,
              cash: 25000,
              mtn_momo: 10000,
              orange_money: 5000,
            },
            month: {
              total: 400000,
              cash: 250000,
              mtn_momo: 100000,
              orange_money: 50000,
            },
            daily_sale_today: { id: 1, status: "open", difference: null },
          },
        ],
        expiring: {
          count: 1,
          members: [
            {
              subscription: 3,
              member: 3,
              member_name: "Brice Moukoko",
              phone: "+237655889900",
              service: 1,
              service_name: "Weight Room",
              end_date: addDaysIso(todayIso, 3),
              days_left: 3,
            },
          ],
        },
      },
      { status: 200 }
    );
  }),
];
