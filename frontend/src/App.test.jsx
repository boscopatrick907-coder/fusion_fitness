import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "./App.jsx";
import { ApiError, apiRequest } from "./api/client.js";
import { useSessionStore } from "./auth/sessionStore.js";
import { ToastContainer, useToastStore } from "./components/index.js";
import { mockUsers } from "./mocks/handlers.js";
import DesignSystemPage from "./pages/DesignSystemPage.jsx";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  act(() => {
    useSessionStore.getState().clearSession();
    useToastStore.getState().clearToasts();
  });
});

function renderApp(initialRoute = "/") {
  const testQueryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={testQueryClient}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("App & DesignSystemPage", () => {
  it("redirects unauthenticated root / and unknown routes to /login", () => {
    const first = renderApp("/");
    expect(screen.getByRole("heading", { name: /staff sign in/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/phone number/i)).toBeInTheDocument();
    first.unmount();

    renderApp("/non-existent-route");
    expect(screen.getByRole("heading", { name: /staff sign in/i })).toBeInTheDocument();
  });

  it("displays authenticated gym subtitle in ProtectedLayout header", async () => {
    act(() => {
      useSessionStore.getState().setSession("mock-token-owner", mockUsers.owner);
    });

    renderApp("/dashboard");

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByText("Douala Akwa Flagship")).toBeInTheDocument();
  });

  it("renders AppShell header and DesignSystemPage worst-case data at /design-system", async () => {
    renderApp("/design-system");

    // The page loads on demand (code splitting), so wait for it to appear.
    expect(
      await screen.findByText("Jean-Baptiste Nguepi Tchatchouang — Douala Akwa Flagship")
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /fusion fitness/i })).toBeInTheDocument();
    expect(screen.getByText("Gym Manager")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /primary navigation/i })).not.toBeInTheDocument();

    // Worst-case long name and huge FCFA totals
    expect(
      screen.getByText("Jean-Baptiste Nguepi Tchatchouang — Douala Akwa Flagship")
    ).toBeInTheDocument();
    expect(screen.getAllByText("12 500 000 FCFA").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/30 Nov 2026, 15:30 \(Africa\/Douala\)/)).toBeInTheDocument();
  });

  it("supports interactive Modal open/close, Toast triggers, loading toggle, and offline preview on DesignSystemPage", async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <DesignSystemPage />
        <ToastContainer />
      </MemoryRouter>
    );

    // Open and cancel modal -> restores focus to trigger
    const openModalBtn = screen.getByRole("button", { name: /open bottom-sheet modal/i });
    await user.click(openModalBtn);

    const dialog = screen.getByRole("dialog", { name: /confirm member payment/i });
    expect(dialog).toHaveAttribute("aria-modal", "true");

    await user.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(openModalBtn).toHaveFocus();

    // Open and confirm modal -> closes modal and dispatches success toast
    await user.click(openModalBtn);
    await user.click(screen.getByRole("button", { name: /confirm payment/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Confirmed");
    expect(screen.getByRole("status")).toHaveTextContent("15 000 FCFA · weight_room");

    // Trigger error toast (uses role="alert") and success/info toasts
    await user.click(screen.getByRole("button", { name: /error toast/i }));
    expect(screen.getByRole("alert")).toHaveTextContent("Sync attention");

    await user.click(screen.getByRole("button", { name: /info toast/i }));
    expect(screen.getAllByRole("status").some((el) => el.textContent.includes("Cache refreshed"))).toBe(
      true
    );

    // Toggle loading state on Primary button
    const toggleLoadingBtn = screen.getByRole("button", { name: /toggle loading \(off\)/i });
    await user.click(toggleLoadingBtn);
    expect(screen.getByRole("button", { name: /toggle loading \(on\)/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^primary$/i })).toHaveAttribute("aria-busy", "true");

    // Toggle offline banner preview
    await user.click(screen.getByRole("button", { name: /preview offline banner \(off\)/i }));
    expect(
      screen.getAllByRole("status").some((el) =>
        el.textContent.includes("Offline · 3 item(s) waiting to sync")
      )
    ).toBe(true);

    // Non-numeric amount triggers inline validation alert
    const amountInput = screen.getByLabelText(/amount received/i);
    await user.clear(amountInput);
    await user.type(amountInput, "15.5");
    expect(amountInput).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.getAllByRole("alert").some((el) =>
        el.textContent.includes("Amount must be a whole integer in FCFA")
      )
    ).toBe(true);
  });
});

describe("apiRequest", () => {
  it("parses backend {code, message, details} errors and triggers onUnauthorized on 401", async () => {
    const onUnauthorized = vi.fn();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          code: "invalid_credentials",
          message: "Wrong phone number or PIN.",
          details: { pin: ["Invalid"] },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    );

    await expect(
      apiRequest("/auth/me", { token: "bad-token", onUnauthorized })
    ).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
      code: "invalid_credentials",
      message: "Wrong phone number or PIN.",
      details: { pin: ["Invalid"] },
    });

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(new ApiError(400, "x", "y")).toBeInstanceOf(Error);
  });

  it("sends Authorization and JSON body, returns null on 204, and handles non-JSON error responses", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }));

    const result = await apiRequest("checkins", {
      method: "POST",
      token: "jwt-123",
      body: { member_id: 7 },
    });

    expect(result).toBeNull();
    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      "/api/v1/checkins",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: "Bearer jwt-123",
        }),
        body: JSON.stringify({ member_id: 7 }),
      })
    );

    await expect(apiRequest("/health")).rejects.toMatchObject({
      status: 502,
      code: "request_failed",
      message: "Request failed. Check your connection and try again.",
    });
  });
});
