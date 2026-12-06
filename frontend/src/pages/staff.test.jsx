import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "../App.jsx";
import { useSessionStore } from "../auth/sessionStore.js";
import { useToastStore } from "../components/index.js";
import { server } from "../mocks/server.js";
import {
  mockUsers,
  resetMockCatalog,
  resetMockStaff,
} from "../mocks/handlers.js";

function renderApp(initialRoute = "/staff") {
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
  resetMockCatalog();
  resetMockStaff();
  act(() => {
    useSessionStore.getState().clearSession();
    useToastStore.getState().clearToasts();
  });
});

describe("Staff management page", () => {
  it("allows owner to create main_manager and hides edit controls on service_manager and owner", async () => {
    const user = userEvent.setup();
    signInAs("owner");
    renderApp("/staff");

    expect(await screen.findByText("Chantal Mbarga")).toBeInTheDocument();
    expect(screen.getByText("Patrick Nkodo")).toBeInTheDocument();
    expect(screen.getByText("Nadine Fotso")).toBeInTheDocument();

    // Owner cannot edit self (#1) or service_manager (#3), only main_manager (#2)
    expect(
      within(screen.getByTestId("staff-card-1")).queryByRole("button", {
        name: /edit/i,
      })
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId("staff-card-3")).queryByRole("button", {
        name: /edit/i,
      })
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId("staff-card-2")).getByRole("button", {
        name: /edit/i,
      })
    ).toBeInTheDocument();

    // Create Main Manager (no service checkboxes)
    await user.click(screen.getByRole("button", { name: /add staff/i }));
    const dialog = screen.getByRole("dialog", { name: /add main manager/i });
    expect(within(dialog).queryByText(/assigned services/i)).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/full name/i), "Estelle Biya");
    await user.type(within(dialog).getByLabelText(/phone number/i), "698112233");
    await user.type(within(dialog).getByLabelText(/initial pin/i), "4321");
    await user.click(within(dialog).getByRole("button", { name: /create staff/i }));

    expect(await screen.findByText("Staff account created")).toBeInTheDocument();
    expect(await screen.findByText("Estelle Biya")).toBeInTheDocument();
  });

  it("allows main_manager to create service_manager with services, reset PIN, unlock, and deactivate", async () => {
    const user = userEvent.setup();
    signInAs("main_manager");
    renderApp("/staff");

    expect(await screen.findByText("Samuel Tchoupo")).toBeInTheDocument();
    const samuelCard = screen.getByTestId("staff-card-4");
    expect(within(samuelCard).getByText("Locked")).toBeInTheDocument();

    // Unlock locked service_manager
    await user.click(within(samuelCard).getByRole("button", { name: /unlock/i }));
    expect(await screen.findByText("Staff account unlocked")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("staff-card-4")).queryByText("Locked")
    ).not.toBeInTheDocument();

    // Create Service Manager with multi-select service checkboxes
    await user.click(screen.getByRole("button", { name: /add staff/i }));
    const createDialog = screen.getByRole("dialog", { name: /add service manager/i });
    await user.type(within(createDialog).getByLabelText(/full name/i), "Henriette Eboa");
    await user.type(within(createDialog).getByLabelText(/phone number/i), "670445566");
    await user.type(within(createDialog).getByLabelText(/initial pin/i), "2468");

    await user.click(within(createDialog).getByLabelText("Weight Room"));
    await user.click(within(createDialog).getByLabelText("Boxing"));
    await user.click(
      within(createDialog).getByRole("button", { name: /create staff/i })
    );

    expect(await screen.findByText("Staff account created")).toBeInTheDocument();
    expect(await screen.findByText("Henriette Eboa")).toBeInTheDocument();

    // Reset PIN with explicit active-session warning
    const nadineCard = screen.getByTestId("staff-card-3");
    await user.click(within(nadineCard).getByRole("button", { name: /reset pin/i }));
    const pinDialog = screen.getByRole("dialog", { name: /reset staff pin/i });
    expect(
      within(pinDialog).getByText(/immediately signs the staff member out/i)
    ).toBeInTheDocument();
    await user.type(within(pinDialog).getByLabelText(/new pin/i), "5678");
    await user.click(within(pinDialog).getByRole("button", { name: /^reset pin$/i }));

    expect(
      await screen.findByText("PIN updated and active sessions signed out")
    ).toBeInTheDocument();

    // Deactivate service_manager via confirmation modal
    await user.click(
      within(screen.getByTestId("staff-card-3")).getByRole("button", {
        name: /^deactivate$/i,
      })
    );
    const deactivateDialog = screen.getByRole("dialog", {
      name: /deactivate staff account\?/i,
    });
    await user.click(
      within(deactivateDialog).getByRole("button", { name: /^deactivate$/i })
    );

    expect(await screen.findByText("Staff account deactivated")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("staff-card-3")).getByText("Inactive")
    ).toBeInTheDocument();
  });

  it("lets the main manager add a coach, offering only disciplines with members", async () => {
    const user = userEvent.setup();
    signInAs("main_manager");
    renderApp("/staff");
    await user.click(await screen.findByRole("button", { name: /add staff/i }));
    const dialog = screen.getByRole("dialog", { name: /add service manager/i });
    expect(within(dialog).getByText("Cafeteria")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Coach" }));
    const coachDialog = screen.getByRole("dialog", { name: /add coach/i });
    expect(within(coachDialog).getByText(/never money/i)).toBeInTheDocument();
    expect(within(coachDialog).getByText("Weight Room")).toBeInTheDocument();
    expect(within(coachDialog).queryByText("Cafeteria")).not.toBeInTheDocument();
  });

  it("lets the main manager turn a service manager into a coach", async () => {
    const user = userEvent.setup();
    let sent = null;
    server.events.on("request:start", async ({ request }) => {
      if (request.method === "PATCH" && request.url.includes("/api/v1/staff/")) {
        sent = await request.clone().json();
      }
    });
    signInAs("main_manager");
    renderApp("/staff");

    const card = await screen.findByTestId("staff-card-4");
    await user.click(within(card).getByRole("button", { name: /^edit$/i }));
    const dialog = screen.getByRole("dialog", { name: /edit staff member/i });
    expect(within(dialog).getByText(/front desk and payments/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Coach" }));
    expect(within(dialog).getByText(/sign in again/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /save/i }));

    expect(await screen.findByText(/staff member updated|updated/i)).toBeInTheDocument();
    expect(sent.role).toBe("coach");
    expect(within(screen.getByTestId("staff-card-4")).getByText("Coach")).toBeInTheDocument();
    server.events.removeAllListeners();
  });

  it("blocks service_manager from accessing /staff", async () => {
    signInAs("service_manager");
    renderApp("/staff");

    expect(await screen.findByText(/runs this screen/)).toBeInTheDocument();
  });
});
