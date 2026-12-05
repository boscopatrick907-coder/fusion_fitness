import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "../App.jsx";
import { useSessionStore } from "../auth/sessionStore.js";
import { useToastStore } from "../components/index.js";
import { mockUsers } from "../mocks/handlers.js";
import { server } from "../mocks/server.js";

function renderApp(initialRoute = "/dashboard") {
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

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  act(() => {
    useSessionStore.getState().clearSession();
    useToastStore.getState().clearToasts();
  });
});

describe("Owner DashboardPage", () => {
  it("renders today & month FCFA KPIs, payment split, check-ins, per-service breakdown, and tap-to-call expiring members", async () => {
    signInAs("owner");
    renderApp("/dashboard");

    expect(await screen.findByText("95 000 FCFA")).toBeInTheDocument();
    expect(screen.getByText("1 250 000 FCFA")).toBeInTheDocument();

    // Cancelled today badge + Payment method breakdown
    expect(
      screen.getByText(/cancelled today: 1 \(15 000 fcfa\)/i)
    ).toBeInTheDocument();
    expect(screen.getAllByText("55 000 FCFA").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("25 000 FCFA")).toBeInTheDocument();
    expect(screen.getAllByText("15 000 FCFA").length).toBeGreaterThanOrEqual(1);

    // Check-ins Today + Revenue by Service
    expect(screen.getByText("Weight Room")).toBeInTheDocument();
    expect(screen.getByText("Cafeteria")).toBeInTheDocument();
    expect(screen.getByText("Till open")).toBeInTheDocument();

    // Expiring this week with clickable tel: link
    expect(screen.getByText("1 expiring")).toBeInTheDocument();
    expect(screen.getByText("Brice Moukoko")).toBeInTheDocument();
    expect(screen.getByText("3d left")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /call brice moukoko/i })
    ).toHaveAttribute("href", "tel:+237655889900");
  });

  it("handles zero totals and empty expiring list cleanly", async () => {
    server.use(
      http.get("/api/v1/reports/dashboard", () =>
        HttpResponse.json({
          gym: { id: 1, name: "Douala Akwa Flagship" },
          date: "2026-11-30",
          month_start: "2026-11-01",
          totals: {
            today: { total: 0, cash: 0, mtn_momo: 0, orange_money: 0 },
            month: { total: 0, cash: 0, mtn_momo: 0, orange_money: 0 },
          },
          cancelled_today: { count: 0, amount: 0 },
          checkins_today: { accepted: 0, rejected: 0 },
          services: [],
          expiring: { count: 0, members: [] },
        })
      )
    );

    signInAs("main_manager");
    renderApp("/dashboard");

    expect(
      await screen.findByText("No memberships expiring in the next 7 days.")
    ).toBeInTheDocument();
    expect(screen.getByText("No services to display yet.")).toBeInTheDocument();
    // No "0 expiring" badge any more: the empty message says it.
    expect(screen.queryByText("0 expiring")).not.toBeInTheDocument();
    expect(screen.getByText(/no memberships expiring/i)).toBeInTheDocument();
  });

  it("blocks service_manager and sales_manager from /dashboard", async () => {
    signInAs("service_manager");
    renderApp("/dashboard");
    expect(await screen.findByText("Access restricted")).toBeInTheDocument();

    cleanup();
    signInAs("sales_manager");
    renderApp("/dashboard");
    expect(await screen.findByText("Access restricted")).toBeInTheDocument();
  });

  it("renders rental services with revenue and Rental label without check-in counts", async () => {
    server.use(
      http.get("/api/v1/reports/dashboard", () =>
        HttpResponse.json({
          gym: { id: 1, name: "Douala Akwa Flagship" },
          date: "2026-12-03",
          month_start: "2026-12-01",
          totals: {
            today: { total: 50000, cash: 0, mtn_momo: 0, orange_money: 50000 },
            month: { total: 150000, cash: 50000, mtn_momo: 0, orange_money: 100000 },
          },
          cancelled_today: { count: 0, amount: 0 },
          checkins_today: { accepted: 0, rejected: 0 },
          services: [
            {
              id: 4,
              name: "Event Hall",
              type: "rental",
              active: true,
              today: { total: 50000, cash: 0, mtn_momo: 0, orange_money: 50000 },
              month: { total: 150000, cash: 50000, mtn_momo: 0, orange_money: 100000 },
            },
          ],
          expiring: { count: 0, members: [] },
        })
      )
    );

    signInAs("owner");
    renderApp("/dashboard");

    expect(await screen.findByText("Event Hall")).toBeInTheDocument();
    expect(screen.getByText("Rental")).toBeInTheDocument();
    expect(screen.getByText("Month 150 000 FCFA")).toBeInTheDocument();
    expect(screen.queryByText(/accepted:.*rejected:/i)).not.toBeInTheDocument();
  });
});
