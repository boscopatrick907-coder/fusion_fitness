import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "../App.jsx";
import { useSessionStore } from "../auth/sessionStore.js";
import { useToastStore } from "../components/index.js";
import { mockUsers, resetMockCatalog } from "../mocks/handlers.js";

function renderApp(initialRoute = "/services") {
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
  act(() => {
    useSessionStore.getState().clearSession();
    useToastStore.getState().clearToasts();
  });
});

describe("Services & Plans page", () => {
  it("renders services grouped with plans and formatted integer FCFA prices", async () => {
    signInAs("main_manager");
    renderApp("/services");

    expect(await screen.findByText("Weight Room")).toBeInTheDocument();
    expect(screen.getByText("Monthly Pass")).toBeInTheDocument();
    expect(screen.getByText("15 000 FCFA")).toBeInTheDocument();
    expect(screen.getByText("Quarterly Pass")).toBeInTheDocument();
    expect(screen.getByText("40 000 FCFA")).toBeInTheDocument();
    expect(screen.getByText("Boxing")).toBeInTheDocument();
    expect(screen.getByText("Cafeteria")).toBeInTheDocument();
    expect(
      screen.getByText(/daily sales services track daily cash/i)
    ).toBeInTheDocument();
  });

  it("allows main_manager to create/edit/deactivate services and create/edit plans", async () => {
    const user = userEvent.setup();
    signInAs("main_manager");
    renderApp("/services");

    await screen.findByText("Weight Room");

    // Create a new service
    await user.click(screen.getByRole("button", { name: /new service/i }));
    const svcDialog = screen.getByRole("dialog", { name: /new service/i });
    await user.type(within(svcDialog).getByLabelText(/service name/i), "Sauna");
    await user.click(within(svcDialog).getByRole("button", { name: /create service/i }));

    expect(await screen.findByText("Service created")).toBeInTheDocument();
    expect(await screen.findByText("Sauna")).toBeInTheDocument();

    // Add a plan to the new active subscription service (last "Add plan" button belongs to Sauna)
    const addPlanButtons = screen.getAllByRole("button", { name: /add plan/i });
    await user.click(addPlanButtons[addPlanButtons.length - 1]);
    const planDialog = screen.getByRole("dialog", { name: /add plan/i });
    await user.type(within(planDialog).getByLabelText(/plan name/i), "Sauna Weekly");
    const durationInput = within(planDialog).getByLabelText(/duration/i);
    await user.clear(durationInput);
    await user.type(durationInput, "7");
    await user.type(within(planDialog).getByLabelText(/price/i), "5000");
    await user.click(within(planDialog).getByRole("button", { name: /create plan/i }));

    expect(await screen.findByText("Plan created")).toBeInTheDocument();
    expect(await screen.findByText("Sauna Weekly")).toBeInTheDocument();
    expect(screen.getByText("5 000 FCFA")).toBeInTheDocument();

    // Deactivate is no longer on every row: it is inside the service's Edit dialog,
    // and still asks for confirmation.
    expect(screen.queryByRole("button", { name: /^deactivate$/i })).not.toBeInTheDocument();
    const editButtons = screen.getAllByRole("button", { name: /^edit$/i });
    await user.click(editButtons[0]);
    const editDialog = screen.getByRole("dialog", { name: /edit service/i });
    await user.click(within(editDialog).getByRole("button", { name: /^deactivate$/i }));
    const confirmDialog = screen.getByRole("dialog", { name: /deactivate service\?/i });
    await user.click(within(confirmDialog).getByRole("button", { name: /^deactivate$/i }));

    expect(await screen.findByText("Service updated")).toBeInTheDocument();
  });

  it("restricts owner to price-only plan updates (sending strictly { price })", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    signInAs("owner");
    renderApp("/services");

    await screen.findByText("Monthly Pass");

    expect(screen.queryByRole("button", { name: /new service/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add plan/i })).not.toBeInTheDocument();

    const editPriceButtons = screen.getAllByRole("button", { name: /edit price/i });
    await user.click(editPriceButtons[0]);

    const dialog = screen.getByRole("dialog", { name: /edit plan price/i });
    expect(within(dialog).queryByLabelText(/plan name/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/duration/i)).not.toBeInTheDocument();

    const priceInput = within(dialog).getByLabelText(/price/i);
    await user.clear(priceInput);
    await user.type(priceInput, "18000");
    await user.click(within(dialog).getByRole("button", { name: /update price/i }));

    expect(await screen.findByText("Plan price updated")).toBeInTheDocument();

    const patchCall = fetchSpy.mock.calls.find(
      ([url, init]) => String(url).includes("/plans/") && init?.method === "PATCH"
    );
    expect(patchCall).toBeTruthy();
    const sentBody = JSON.parse(patchCall[1].body);
    expect(Object.keys(sentBody)).toEqual(["price"]);
    expect(sentBody).toEqual({ price: 18000 });
    expect(await screen.findByText("18 000 FCFA")).toBeInTheDocument();
  });

  it("shows a read-only services & plans view for service_manager", async () => {
    signInAs("service_manager");
    renderApp("/services");

    expect(await screen.findByText("Weight Room")).toBeInTheDocument();
    expect(screen.getByText("Monthly Pass")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /new service/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add plan/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit price/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^edit$/i })).not.toBeInTheDocument();
  });

  it("allows main_manager to create a rental service without membership plans", async () => {
    const user = userEvent.setup();
    signInAs("main_manager");
    renderApp("/services");

    expect(await screen.findByText("Event Hall")).toBeInTheDocument();
    const rentalNotices = screen.getAllByText(
      /rental services record one-off booking payments/i
    );
    expect(rentalNotices.length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole("button", { name: /new service/i }));
    const svcDialog = screen.getByRole("dialog", { name: /new service/i });
    await user.type(within(svcDialog).getByLabelText(/service name/i), "Meeting Room");
    await user.selectOptions(within(svcDialog).getByLabelText(/service type/i), "rental");
    await user.click(within(svcDialog).getByRole("button", { name: /create service/i }));

    expect(await screen.findByText("Service created")).toBeInTheDocument();
    expect(await screen.findByText("Meeting Room")).toBeInTheDocument();
  });
});
