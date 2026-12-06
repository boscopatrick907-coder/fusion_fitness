import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "../App.jsx";
import { useSessionStore } from "../auth/sessionStore.js";
import { useToastStore } from "../components/index.js";
import { mockUsers, resetMockCheckins } from "../mocks/handlers.js";
import { server } from "../mocks/server.js";
import { clearOfflineCheckinData, db } from "../offline/db.js";
import {
  enqueueCheckin,
  flushCheckinQueue,
  generateClientUuid,
  needsAttention,
} from "../offline/syncEngine.js";

function renderApp(initialRoute = "/checkin") {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function signInAs(roleKey) {
  act(() => {
    useSessionStore
      .getState()
      .setSession(`mock-token-${roleKey}`, mockUsers[roleKey], "2026-12-07T10:00:00Z");
  });
}

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  resetMockCheckins();
  await clearOfflineCheckinData();
  act(() => {
    useSessionStore.getState().clearSession();
    useToastStore.getState().clearToasts();
  });
});

describe("Offline Door Check-in PWA & Sync Queue", () => {
  it("caches active members into Dexie and shows instant Active, Expiring, Expired, and Frozen verdicts", async () => {
    const user = userEvent.setup();
    signInAs("service_manager");
    renderApp("/checkin");

    // Wait for automatic cache download into Dexie
    expect(
      await screen.findByText(/4 cached/i, {}, { timeout: 4000 })
    ).toBeInTheDocument();

    // Switch to offline Phone / Name search mode (and verify camera fallback doesn't crash)
    await user.click(screen.getByRole("button", { name: /^search$/i }));
    const searchInput = screen.getByRole("searchbox", { name: /search member pass/i });

    // 1. Active member via last 4 phone digits -> Green "Access granted"
    await user.type(searchInput, "1222");
    await user.click(await screen.findByRole("button", { name: /jean-baptiste nguepi/i }));
    let banner = await screen.findByTestId("verdict-banner");
    expect(within(banner).getByText(/access granted/i)).toBeInTheDocument();

    // 2. Expiring soon (3 days left) -> Amber "Expiring soon"
    await user.clear(searchInput);
    await user.type(searchInput, "9900");
    await user.click(await screen.findByRole("button", { name: /brice moukoko/i }));
    banner = await screen.findByTestId("verdict-banner");
    expect(within(banner).getByText(/expiring soon — 3 day\(s\) left/i)).toBeInTheDocument();

    // 3. Expired member -> Coral Red "Refused — Subscription expired"
    await user.clear(searchInput);
    await user.type(searchInput, "3344");
    await user.click(await screen.findByRole("button", { name: /clarisse bella/i }));
    banner = await screen.findByTestId("verdict-banner");
    expect(within(banner).getByText(/refused — subscription expired/i)).toBeInTheDocument();

    // 4. Frozen member -> Coral Red "Refused — Subscription frozen"
    await user.clear(searchInput);
    await user.type(searchInput, "6655");
    await user.click(await screen.findByRole("button", { name: /mireille frozen/i }));
    banner = await screen.findByTestId("verdict-banner");
    expect(within(banner).getByText(/refused — subscription frozen/i)).toBeInTheDocument();
  });

  it("persists offline queued check-ins across reloads and drains them on Sync now", async () => {
    const user = userEvent.setup();
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    signInAs("service_manager");

    // Simulate network drop on sync while cache was already populated
    server.use(
      http.post("/api/v1/checkins/sync", () => HttpResponse.error())
    );

    const { unmount } = renderApp("/checkin");
    await user.click(screen.getByRole("button", { name: /^search$/i }));

    // Trigger manual refresh after restoring cache via direct seed for offline start
    await db.activeMembers.bulkPut([
      {
        key: "1:1",
        service_id: 1,
        member: 1,
        name: "Jean-Baptiste Nguepi Tchatchouang",
        phone: "+237690111222",
        qr_token: "ff-qr-member-1-v1",
        subscription: 1,
        end_date: "2099-12-31",
        status: "active",
      },
      {
        key: "1:3",
        service_id: 1,
        member: 3,
        name: "Brice Moukoko",
        phone: "+237655889900",
        qr_token: "ff-qr-member-3-v1",
        subscription: 3,
        end_date: "2099-12-31",
        status: "active",
      },
    ]);

    await user.click(
      await screen.findByRole("button", { name: /jean-baptiste nguepi/i })
    );
    await user.click(await screen.findByRole("button", { name: /brice moukoko/i }));

    await waitFor(() => {
      expect(screen.getByTestId("pending-sync-pill")).toHaveTextContent(
        "Pending sync (2)"
      );
    });

    // Unmount and remount to confirm IndexedDB persistence across page reloads
    unmount();
    renderApp("/checkin");
    expect(await screen.findByTestId("pending-sync-pill")).toHaveTextContent(
      "Pending sync (2)"
    );

    // Restore network and click Sync now
    server.resetHandlers();
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(true);

    const syncButtons = screen.getAllByRole("button", { name: /sync now/i });
    await user.click(syncButtons[syncButtons.length - 1]);

    await waitFor(() => {
      expect(screen.queryByTestId("pending-sync-pill")).not.toBeInTheDocument();
      expect(screen.getByText("All synced")).toBeInTheDocument();
    });
  });

  it("handles duplicate client_uuid idempotency cleanly on repeated flush calls", async () => {
    const uuid = generateClientUuid();
    await db.checkinQueue.put({
      client_uuid: uuid,
      service: 1,
      member: 1,
      member_name: "Jean-Baptiste",
      member_phone: "+237690111222",
      qr_token: "ff-qr-member-1-v1",
      checked_at: "2026-11-30T15:00:00Z",
      local_verdict: "active",
      local_reason: "",
      status: "pending",
      server_outcome: null,
      server_result: null,
      server_reason: "",
    });

    const firstFlush = await flushCheckinQueue("mock-token-service_manager");
    expect(firstFlush).toEqual({ synced: 1, attention: 0, remaining: 0 });

    // Re-insert same client_uuid to simulate retry after dropped ACK
    await db.checkinQueue.put({
      client_uuid: uuid,
      service: 1,
      member: 1,
      member_name: "Jean-Baptiste",
      member_phone: "+237690111222",
      qr_token: "ff-qr-member-1-v1",
      checked_at: "2026-11-30T15:00:00Z",
      local_verdict: "active",
      local_reason: "",
      status: "pending",
      server_outcome: null,
      server_result: null,
      server_reason: "",
    });

    const secondFlush = await flushCheckinQueue("mock-token-service_manager");
    expect(secondFlush).toEqual({ synced: 1, attention: 0, remaining: 0 });
  });

  it("moves server-rejected offline check-ins to Needs Attention without discarding them", async () => {
    const user = userEvent.setup();
    signInAs("service_manager");

    await enqueueCheckin({
      serviceId: 1,
      memberRecord: {
        member: 99,
        name: "Expired While Offline",
        phone: "+237699000099",
        qr_token: "ff-qr-server-expired",
      },
      qrToken: "ff-qr-server-expired",
      verdictInfo: { verdict: "active", reason: "" },
    });

    renderApp("/checkin");

    const syncButtons = await screen.findAllByRole("button", { name: /sync now/i });
    await user.click(syncButtons[syncButtons.length - 1]);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /needs attention \(1\)/i })
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /needs attention \(1\)/i }));
    const dialog = screen.getByRole("dialog", { name: /needs attention \(1\)/i });
    expect(within(dialog).getByText("Expired While Offline")).toBeInTheDocument();
    expect(within(dialog).getByText(/expired on server/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /dismiss/i }));
    await waitFor(() => {
      expect(within(dialog).getByText("No rejected check-ins.")).toBeInTheDocument();
    });
  });

  it("clears a refusal the door already gave instead of flagging it", async () => {
    signInAs("service_manager");

    await enqueueCheckin({
      serviceId: 1,
      memberRecord: {
        member: 98,
        name: "Refused At The Door",
        phone: "+237699000098",
        qr_token: "ff-qr-server-expired",
      },
      qrToken: "ff-qr-server-expired",
      verdictInfo: { verdict: "rejected", reason: "expired" },
    });

    const token = useSessionStore.getState().token;
    const result = await flushCheckinQueue(token);
    expect(result).toEqual({ synced: 1, attention: 0, remaining: 0 });
    expect(await db.checkinQueue.count()).toBe(0);
  });

  it("decides attention from the door verdict and the server answer", () => {
    const granted = { local_verdict: "active" };
    const refused = { local_verdict: "rejected" };
    expect(needsAttention(granted, { outcome: "created", result: "rejected" })).toBe(true);
    expect(needsAttention(refused, { outcome: "created", result: "rejected" })).toBe(false);
    expect(needsAttention(granted, { outcome: "created", result: "accepted" })).toBe(false);
    expect(needsAttention(refused, { outcome: "invalid", result: null })).toBe(true);
  });

  it("records whether the phone was online at the scan", async () => {
    const onlineSpy = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const offlineEntry = await enqueueCheckin({ serviceId: 1, verdictInfo: { verdict: "active" } });
    onlineSpy.mockReturnValue(true);
    const onlineEntry = await enqueueCheckin({ serviceId: 1, verdictInfo: { verdict: "active" } });
    onlineSpy.mockRestore();
    expect(offlineEntry.source).toBe("offline");
    expect(onlineEntry.source).toBe("online");
  });

  it("shows the daily till one tap away from Accueil for the main manager", async () => {
    signInAs("main_manager");
    renderApp("/checkin");
    const link = await screen.findByRole("link", { name: /daily till/i });
    expect(link).toHaveAttribute("href", "/sales");
  });

  it("blocks owner and daily-sales-only service_manager from /checkin", async () => {
    signInAs("owner");
    renderApp("/checkin");
    expect(await screen.findByText(/runs this screen/)).toBeInTheDocument();

    cleanup();
    signInAs("sales_manager");
    renderApp("/checkin");
    expect(await screen.findByText(/runs this screen/)).toBeInTheDocument();
  });

  it("sells a single session at the door: price from the plan, name optional, retry-safe", async () => {
    const user = userEvent.setup();
    let sent = null;
    server.use(
      http.get("/api/v1/plans", () =>
        HttpResponse.json([
          { id: 99, service: 1, service_name: "Weight Room", gym: 1, name: "Séance", kind: "session",
            duration_days: 1, price: 2000, active: true },
          { id: 1, service: 1, service_name: "Weight Room", gym: 1, name: "Monthly Pass", kind: "period",
            duration_days: 30, price: 15000, active: true },
        ])
      ),
      http.post("/api/v1/payments/sessions", async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ id: 500, kind: "session", amount: 2000, method: sent.method,
                                   customer_name: sent.customer_name, service: 1 }, { status: 201 });
      })
    );
    signInAs("main_manager");
    renderApp("/checkin");

    const tile = await screen.findByRole("button", { name: /séance, 2 000 fcfa/i });
    await user.click(tile);
    const dialog = screen.getByRole("dialog", { name: /weight room session/i });
    await user.click(within(dialog).getByRole("button", { name: "MoMo" }));
    await user.type(within(dialog).getByLabelText(/name \(optional\)/i), "Paul");
    await user.click(within(dialog).getByRole("button", { name: /record 2 000 fcfa/i }));

    expect(await screen.findByText(/session recorded · 2 000 fcfa/i)).toBeInTheDocument();
    expect(sent).toMatchObject({ plan: 99, method: "mtn_momo", customer_name: "Paul" });
    expect(sent.client_uuid).toMatch(/^[0-9a-f-]{36}$/);
    expect(sent.amount).toBeUndefined(); // the price is the server's
  });

  it("a coach works the door but sees no money: no session sales, no Caisse", async () => {
    signInAs("coach");
    renderApp("/checkin");
    expect(await screen.findByRole("heading", { name: "Front desk" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /single session/i })).not.toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: /primary navigation/i });
    expect(within(nav).getAllByRole("link").map((l) => l.textContent)).toEqual(["Front desk", "Members"]);
  });
});
