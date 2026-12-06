import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "../App.jsx";
import { useToastStore } from "../components/index.js";
import { mockUsers } from "../mocks/handlers.js";
import { server } from "../mocks/server.js";
import { useSessionStore } from "./sessionStore.js";

function renderApp(initialRoute = "/login") {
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

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  act(() => {
    useSessionStore.getState().clearSession();
    useToastStore.getState().clearToasts();
  });
});

describe("LoginPage", () => {
  it("validates phone and 4-6 digit PIN client-side before sending a request", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    renderApp("/login");

    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(screen.getByText("Please enter your phone number.")).toBeInTheDocument();
    expect(screen.getByText("PIN must be 4 to 6 digits.")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    const phoneInput = screen.getByLabelText(/phone number/i);
    const pinInput = screen.getByLabelText(/^pin/i);

    // 3-digit PIN fails client validation
    await user.type(phoneInput, "690000001");
    await user.type(pinInput, "123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(screen.queryByText("Please enter your phone number.")).not.toBeInTheDocument();
    expect(screen.getByText("PIN must be 4 to 6 digits.")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    // Non-numeric PIN fails client validation
    await user.clear(pinInput);
    await user.type(pinInput, "12a4");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(screen.getByText("PIN must be 4 to 6 digits.")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("toggles PIN visibility back and forth with accessible aria-pressed and aria-label", async () => {
    const user = userEvent.setup();
    renderApp("/login");

    const pinInput = screen.getByLabelText(/^pin/i);
    expect(pinInput).toHaveAttribute("type", "password");

    const showBtn = screen.getByRole("button", { name: "Show PIN" });
    expect(showBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(showBtn);
    expect(pinInput).toHaveAttribute("type", "text");
    const hideBtn = screen.getByRole("button", { name: "Hide PIN" });
    expect(hideBtn).toHaveAttribute("aria-pressed", "true");

    await user.click(hideBtn);
    expect(pinInput).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: "Show PIN" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });

  it("signs in owner successfully, persists token & user without PIN, shows welcome toast, and renders role nav", async () => {
    const user = userEvent.setup();
    renderApp("/login");

    await user.type(screen.getByLabelText(/phone number/i), "690 00 00 01");
    await user.type(screen.getByLabelText(/^pin/i), "1234");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByRole("heading", { name: /^good (morning|afternoon|evening)/i })
    ).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: /primary navigation/i });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Dashboard",
      "Members",
      "Payments",
      "More",
    ]);

    expect(screen.getByRole("status")).toHaveTextContent(
      `Welcome back, ${mockUsers.owner.name}`
    );

    const state = useSessionStore.getState();
    expect(state.token).toBe("mock-token-owner");
    expect(state.expiresAt).toBe("2026-12-07T10:00:00Z");
    expect(state.user).toEqual(mockUsers.owner);
    expect(JSON.stringify(state)).not.toContain("1234");

    const rawPersisted = localStorage.getItem("fusion_fitness_session");
    expect(rawPersisted).toBeTruthy();
    expect(rawPersisted).not.toContain("1234");
    const parsedPersisted = JSON.parse(rawPersisted);
    expect(parsedPersisted.state.token).toBe("mock-token-owner");
    expect(parsedPersisted.state.user).toEqual(mockUsers.owner);
  });

  it("handles invalid credentials without clearing phone", async () => {
    const user = userEvent.setup();
    renderApp("/login");

    const phoneInput = screen.getByLabelText(/phone number/i);
    const pinInput = screen.getByLabelText(/^pin/i);

    await user.type(phoneInput, "690000001");
    await user.type(pinInput, "9999");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Incorrect phone number or PIN. Please try again."
    );
    expect(phoneInput).toHaveValue("690000001");
    expect(pinInput).toHaveValue("");
  });

  it("formats account_locked details.locked_until in Africa/Douala", async () => {
    const user = userEvent.setup();
    renderApp("/login");

    await user.type(screen.getByLabelText(/phone number/i), "690000099");
    await user.type(screen.getByLabelText(/^pin/i), "1234");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Account temporarily locked until 30 Nov 2026, 16:30."
    );
  });

  it("handles throttled login responses", async () => {
    const user = userEvent.setup();
    renderApp("/login");

    await user.type(screen.getByLabelText(/phone number/i), "690000042");
    await user.type(screen.getByLabelText(/^pin/i), "1234");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Too many requests. Please wait a moment and try again."
    );
  });

  it("reveals and focuses Organization ID on organization_required, validates it, and retries login", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const getLoginCallCount = () =>
      fetchSpy.mock.calls.filter(([url]) => String(url).endsWith("/auth/login")).length;
    renderApp("/login");

    await user.type(screen.getByLabelText(/phone number/i), "690000020");
    await user.type(screen.getByLabelText(/^pin/i), "1234");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    const orgInput = await screen.findByLabelText(/organization id/i);
    await waitFor(() => {
      expect(orgInput).toHaveFocus();
    });
    expect(getLoginCallCount()).toBe(1);

    // Submitting without organization ID fails client validation without network call
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    expect(
      screen.getByText("Please enter your numeric organization ID.")
    ).toBeInTheDocument();
    expect(getLoginCallCount()).toBe(1);

    // Non-numeric organization ID also fails client validation
    await user.type(orgInput, "abc");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    expect(
      screen.getByText("Please enter your numeric organization ID.")
    ).toBeInTheDocument();
    expect(getLoginCallCount()).toBe(1);

    // Entering numeric organization ID succeeds
    await user.clear(orgInput);
    await user.type(orgInput, "2");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByRole("heading", { name: /^good (morning|afternoon|evening)/i })
    ).toBeInTheDocument();
    expect(getLoginCallCount()).toBe(2);
    expect(useSessionStore.getState().user.organization).toEqual({
      id: 2,
      name: "Fusion Fitness #2",
    });
  });

  it("shows offline error on network failure and keeps phone & PIN intact", async () => {
    const user = userEvent.setup();
    server.use(
      http.post("/api/v1/auth/login", () => HttpResponse.error())
    );

    renderApp("/login");

    const phoneInput = screen.getByLabelText(/phone number/i);
    const pinInput = screen.getByLabelText(/^pin/i);

    await user.type(phoneInput, "690000001");
    await user.type(pinInput, "1234");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "You are offline. Connect to the internet to sign in."
    );
    expect(phoneInput).toHaveValue("690000001");
    expect(pinInput).toHaveValue("1234");
  });
});

describe("RouteGuards, Session Lifecycle & Sign Out", () => {
  it("redirects unauthenticated access on /dashboard to /login", async () => {
    renderApp("/dashboard");

    expect(
      await screen.findByRole("heading", { name: /staff sign in/i })
    ).toBeInTheDocument();
  });

  it("redirects unauthenticated visitors from /members to /login and returns owner to /members after login", async () => {
    const user = userEvent.setup();
    renderApp("/members");

    expect(
      screen.getByRole("heading", { name: /staff sign in/i })
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/phone number/i), "690000001");
    await user.type(screen.getByLabelText(/^pin/i), "1234");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByRole("heading", { name: "Members" })
    ).toBeInTheDocument();
  });

  it("routes service_manager without from state to /checkin on login", async () => {
    const user = userEvent.setup();
    renderApp("/login");

    await user.type(screen.getByLabelText(/phone number/i), "690000003");
    await user.type(screen.getByLabelText(/^pin/i), "1234");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByRole("heading", { name: "Front desk" })
    ).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: /primary navigation/i });
    expect(within(nav).getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Front desk",
      "Members",
      "Take payment",
    ]);
  });

  it("routes daily-sales-only sales_manager without from state to /sales on login", async () => {
    const user = userEvent.setup();
    renderApp("/login");

    await user.type(screen.getByLabelText(/phone number/i), "690000004");
    await user.type(screen.getByLabelText(/^pin/i), "1234");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByRole("heading", { name: "Daily till" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: /primary navigation/i })
    ).not.toBeInTheDocument();
  });

  it("ignores / as redirect origin and routes to role default after login", async () => {
    const user = userEvent.setup();
    renderApp("/");

    await user.type(screen.getByLabelText(/phone number/i), "690000003");
    await user.type(screen.getByLabelText(/^pin/i), "1234");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByRole("heading", { name: "Front desk" })
    ).toBeInTheDocument();
  });

  it("redirects authenticated users on /login away to their role home", async () => {
    act(() => {
      useSessionStore
        .getState()
        .setSession("mock-token-sales_manager", mockUsers.sales_manager);
    });

    renderApp("/login");

    expect(
      await screen.findByRole("heading", { name: "Daily till" })
    ).toBeInTheDocument();
  });

  it("shows loading state when token exists without cached user, hydrates from /auth/me, and routes by role", async () => {
    act(() => {
      useSessionStore.getState().setSession("mock-token-service_manager", null);
    });

    renderApp("/");

    expect(screen.getByRole("status")).toHaveTextContent(
      "Verifying your session..."
    );

    expect(
      await screen.findByRole("heading", { name: "Front desk" })
    ).toBeInTheDocument();
    expect(useSessionStore.getState().user).toEqual(mockUsers.service_manager);
  });

  it("auto-logs out and clears persisted session when /auth/me returns 401", async () => {
    act(() => {
      useSessionStore
        .getState()
        .setSession("expired-token", mockUsers.main_manager);
    });

    renderApp("/dashboard");

    expect(
      await screen.findByRole("heading", { name: /staff sign in/i })
    ).toBeInTheDocument();
    expect(useSessionStore.getState().token).toBeNull();
    expect(useSessionStore.getState().user).toBeNull();

    const persisted = JSON.parse(localStorage.getItem("fusion_fitness_session"));
    expect(persisted.state.token).toBeNull();
    expect(persisted.state.user).toBeNull();
  });

  it("keeps rendering protected content offline when cached user exists and /auth/me fails with network error", async () => {
    server.use(
      http.get("/api/v1/auth/me", () => HttpResponse.error())
    );

    act(() => {
      useSessionStore
        .getState()
        .setSession("mock-token-owner", mockUsers.owner);
    });

    renderApp("/dashboard");

    expect(
      await screen.findByRole("heading", { name: /^good (morning|afternoon|evening)/i })
    ).toBeInTheDocument();
    expect(useSessionStore.getState().token).toBe("mock-token-owner");
    expect(useSessionStore.getState().user).toEqual(mockUsers.owner);
  });

  it("blocks service_manager on /staff with Access restricted and Back to home returns to /checkin", async () => {
    const user = userEvent.setup();
    act(() => {
      useSessionStore
        .getState()
        .setSession("mock-token-service_manager", mockUsers.service_manager);
    });

    renderApp("/staff");

    expect(
      await screen.findByRole("heading", { name: "A colleague runs this screen" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("It belongs to another role in the app. Your own workspace is waiting for you.")
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back to my workspace" }));

    expect(
      await screen.findByRole("heading", { name: "Front desk" })
    ).toBeInTheDocument();
  });

  it("blocks sales_manager on /checkin and /members, and allows /sales", async () => {
    const user = userEvent.setup();
    act(() => {
      useSessionStore
        .getState()
        .setSession("mock-token-sales_manager", mockUsers.sales_manager);
    });

    const firstRender = renderApp("/checkin");
    expect(
      await screen.findByRole("heading", { name: "A colleague runs this screen" })
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to my workspace" }));
    expect(
      await screen.findByRole("heading", { name: "Daily till" })
    ).toBeInTheDocument();
    firstRender.unmount();

    const secondRender = renderApp("/members");
    expect(
      await screen.findByRole("heading", { name: "A colleague runs this screen" })
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to my workspace" }));
    expect(
      await screen.findByRole("heading", { name: "Daily till" })
    ).toBeInTheDocument();
    secondRender.unmount();

    renderApp("/sales");
    expect(
      await screen.findByRole("heading", { name: "Daily till" })
    ).toBeInTheDocument();
  });

  it("opens the More page for the owner with read-only views, no dead end", async () => {
    act(() => {
      useSessionStore.getState().setSession("mock-token-owner", mockUsers.owner);
    });
    renderApp("/more");
    const main = await screen.findByRole("main");
    for (const name of [/daily till/i, /services/i, /staff/i]) {
      expect(await within(main).findByRole("link", { name })).toBeInTheDocument();
    }
    expect(screen.queryByText(/runs this screen/)).not.toBeInTheDocument();
  });

  it("blocks owner from /checkin and redirects Back to home to /dashboard", async () => {
    const user = userEvent.setup();
    act(() => {
      useSessionStore
        .getState()
        .setSession("mock-token-owner", mockUsers.owner);
    });

    renderApp("/checkin");

    expect(
      await screen.findByRole("heading", { name: "Your team runs this screen" })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open my dashboard" }));

    expect(
      await screen.findByRole("heading", { name: /^good (morning|afternoon|evening)/i })
    ).toBeInTheDocument();
  });

  it("signs out via /auth/logout with Bearer token, clears session, shows toast, and navigates to /login", async () => {
    const user = userEvent.setup();
    let logoutAuthHeader = "";
    server.use(
      http.post("/api/v1/auth/logout", ({ request }) => {
        logoutAuthHeader = request.headers.get("Authorization") || "";
        return new HttpResponse(null, { status: 204 });
      })
    );

    act(() => {
      useSessionStore
        .getState()
        .setSession("mock-token-main_manager", mockUsers.main_manager);
    });

    renderApp("/dashboard");

    await user.click(await screen.findByRole("button", { name: /my account/i }));
    const signOutBtn = await screen.findByRole("button", { name: /sign out/i });
    await user.click(signOutBtn);

    expect(
      await screen.findByRole("heading", { name: /staff sign in/i })
    ).toBeInTheDocument();
    expect(logoutAuthHeader).toBe("Bearer mock-token-main_manager");
    expect(useSessionStore.getState().token).toBeNull();
    expect(useSessionStore.getState().user).toBeNull();
    const persisted = JSON.parse(localStorage.getItem("fusion_fitness_session"));
    expect(persisted.state.token).toBeNull();
    expect(persisted.state.user).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(
      "You have been signed out."
    );
  });

  it("still clears session and redirects to /login if /auth/logout fails offline", async () => {
    const user = userEvent.setup();
    server.use(
      http.post("/api/v1/auth/logout", () => HttpResponse.error())
    );

    act(() => {
      useSessionStore
        .getState()
        .setSession("mock-token-owner", mockUsers.owner);
    });

    renderApp("/dashboard");

    await user.click(await screen.findByRole("button", { name: /my account/i }));
    await user.click(await screen.findByRole("button", { name: /sign out/i }));

    expect(
      await screen.findByRole("heading", { name: /staff sign in/i })
    ).toBeInTheDocument();
    expect(useSessionStore.getState().token).toBeNull();
    expect(useSessionStore.getState().user).toBeNull();
  });

  it("rejects non-staff member accounts on login without storing a session or looping", async () => {
    const user = userEvent.setup();
    renderApp("/login");

    await user.type(screen.getByLabelText(/phone number/i), "690000088");
    await user.type(screen.getByLabelText(/^pin/i), "1234");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This action is handled by another role in the team."
    );
    expect(useSessionStore.getState().token).toBeNull();
    expect(useSessionStore.getState().user).toBeNull();
  });
});
