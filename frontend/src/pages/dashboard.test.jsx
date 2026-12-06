import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "../App.jsx";
import { useSessionStore } from "../auth/sessionStore.js";
import { useToastStore } from "../components/index.js";
import userEvent from "@testing-library/user-event";

import { shiftIsoDate } from "../components/DayStepper.jsx";
import { mockUsers } from "../mocks/handlers.js";
import { getTodayIsoDouala } from "../utils/format.js";
import { daysInRange, presetRange, shiftMonths } from "../utils/periods.js";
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

describe("Owner dashboard with a period menu", () => {
  it("shows today's money, comparison, methods, services, fees, cancellations and who to call", async () => {
    signInAs("owner");
    renderApp("/dashboard");

    // Today: 95 000 on the gradient, compared with the day before.
    expect(await screen.findByText("95 000")).toBeInTheDocument();
    expect(screen.getByText(/\+18\.8% vs the day before/i)).toBeInTheDocument();
    // One day: no average or best day (they would repeat the total).
    expect(screen.queryByText(/average per day/i)).not.toBeInTheDocument();

    // The pie: one slice per service that made money, plus registration fees, named with its share.
    const pie = screen.getByRole("img", { name: /share by service/i });
    expect(pie).toHaveAccessibleName(/weight room 63\.3%.*event hall 27\.1%.*registration fees 9\.5%/i);
    expect(screen.getAllByText("Weight Room").length).toBe(2); // legend + detailed list
    expect(screen.getByText(/2 new · 1 renewal · 3 sessions · 14 check-ins/i)).toBeInTheDocument();
    expect(screen.getAllByText("Registration fees").length).toBe(2); // legend + list
    expect(screen.getByText(/1 payment\(s\) cancelled in this period/i)).toBeInTheDocument();

    const call = await screen.findByRole("link", { name: /call brice moukoko/i });
    expect(call).toHaveAttribute("href", "tel:+237655889900");
  });

  it("asks the server for exactly the chosen period", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    signInAs("owner");
    renderApp("/dashboard");
    await screen.findByText("95 000");

    await user.selectOptions(screen.getByRole("combobox", { name: "Period" }), "last7");
    const today = getTodayIsoDouala();
    const expectedFrom = shiftIsoDate(today, -6);
    await screen.findByText(/average per day/i);
    const urls = fetchSpy.mock.calls.map(([url]) => String(url));
    expect(urls.some((u) => u.includes(`/reports/revenue?from=${expectedFrom}&to=${today}`))).toBe(true);
    expect(screen.getByText(/· 7 days$/)).toBeInTheDocument();
  });

  it("lets the owner pick two days, and never a day after today", async () => {
    const user = userEvent.setup();
    signInAs("owner");
    renderApp("/dashboard");
    await screen.findByText("95 000");

    await user.selectOptions(screen.getByRole("combobox", { name: "Period" }), "custom");
    expect(screen.getByText("From")).toBeInTheDocument();
    expect(screen.getByText("To")).toBeInTheDocument();
    const nextButtons = screen.getAllByRole("button", { name: /next day/i });
    expect(nextButtons[nextButtons.length - 1]).toBeDisabled(); // "To" is already today
  });

  it("shows a clear error with a retry when the report fails", async () => {
    server.use(
      http.get("/api/v1/reports/revenue", () =>
        HttpResponse.json({ code: "server_error", message: "Boom", details: {} }, { status: 500 })
      )
    );
    signInAs("owner");
    renderApp("/dashboard");
    expect(await screen.findByText(/could not load dashboard report/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });
});

describe("period presets", () => {
  it("computes exact calendar periods", () => {
    expect(presetRange("today", "2026-12-05")).toEqual({ from: "2026-12-05", to: "2026-12-05" });
    expect(presetRange("last7", "2026-12-05")).toEqual({ from: "2026-11-29", to: "2026-12-05" });
    expect(presetRange("this_month", "2026-12-05")).toEqual({ from: "2026-12-01", to: "2026-12-05" });
    expect(presetRange("last_month", "2026-01-10")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(presetRange("last3m", "2026-12-05")).toEqual({ from: "2026-09-06", to: "2026-12-05" });
    expect(presetRange("this_year", "2026-12-05")).toEqual({ from: "2026-01-01", to: "2026-12-05" });
    expect(presetRange("last12m", "2026-12-05")).toEqual({ from: "2025-12-06", to: "2026-12-05" });
  });

  it("clamps month ends and counts days inclusively", () => {
    expect(shiftMonths("2026-05-31", 3)).toBe("2026-02-28");
    expect(shiftMonths("2028-05-31", 3)).toBe("2028-02-29");
    expect(daysInRange("2026-12-01", "2026-12-01")).toBe(1);
    expect(daysInRange("2026-09-06", "2026-12-05")).toBe(91);
  });
});

describe("service pie colours", () => {
  it("colours the biggest earners; a service with no revenue never takes a colour", async () => {
    const { buildSlices, OTHERS_COLOR } = await import("../components/ShareDonut.jsx");
    // Borne 15: disciplines without prices yet, created before the cafeteria.
    const services = [
      { id: 1, name: "Musculation", type: "subscription", total: 357000 },
      { id: 2, name: "Gym / Fitness", type: "subscription", total: 459500 },
      { id: 3, name: "Muscu + Fitness", type: "subscription", total: 417500 },
      { id: 4, name: "Judo", type: "subscription", total: 0 },
      { id: 5, name: "Karaté", type: "subscription", total: 0 },
      { id: 6, name: "Boxe", type: "subscription", total: 0 },
      { id: 7, name: "Cafétéria", type: "daily_sales", total: 874000 },
      { id: 8, name: "Lavage auto", type: "daily_sales", total: 558500 },
      { id: 9, name: "Location de salle", type: "rental", total: 225000 },
    ];
    const slices = buildSlices(services, { total: 120000 });
    const names = slices.map((x) => x.name);
    expect(names.slice(0, 5)).toEqual(["Cafétéria", "Lavage auto", "Gym / Fitness", "Muscu + Fitness", "Musculation"]);
    expect(slices[0].color).toBe("var(--chart-1)");
    // Only the two smallest earners share "Others"; no empty discipline appears.
    expect(slices[5]).toMatchObject({ name: "Others", total: 225000 + 120000, color: OTHERS_COLOR });
    expect(names).not.toContain("Judo");
  });

  it("groups services beyond five colours into Others", async () => {
    const { buildSlices, OTHERS_COLOR } = await import("../components/ShareDonut.jsx");
    const services = Array.from({ length: 7 }, (_, i) => ({ id: i + 1, name: `S${i + 1}`, type: "subscription", total: 10 }));
    const slices = buildSlices(services, null);
    expect(slices).toHaveLength(6);
    expect(slices[5]).toMatchObject({ name: "Others", total: 20, color: OTHERS_COLOR });
  });
});

describe("greetingName", () => {
  it("greets by first name, or by the whole name when it starts with a small word", async () => {
    const { greetingName } = await import("./DashboardPage.jsx");
    expect(greetingName("Paul Mbarga")).toBe("Paul");
    expect(greetingName("Le Papa de Lovely")).toBe("Le Papa de Lovely");
    expect(greetingName("")).toBe("");
  });
});
