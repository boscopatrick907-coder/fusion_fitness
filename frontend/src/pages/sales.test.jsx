import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "../App.jsx";
import { useSessionStore } from "../auth/sessionStore.js";
import { useToastStore } from "../components/index.js";
import {
  mockUsers,
  resetMockCatalog,
  resetMockSales,
} from "../mocks/handlers.js";

function renderApp(initialRoute = "/sales") {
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
  resetMockSales();
  act(() => {
    useSessionStore.getState().clearSession();
    useToastStore.getState().clearToasts();
  });
});

describe("DailySalesPage", () => {
  it("computes live cash difference on close, locks entry, and hides closed-edit for sales_manager", async () => {
    const user = userEvent.setup();
    signInAs("sales_manager");
    renderApp("/sales");

    expect(
      await screen.findByText(/^Cafeteria ·/, {}, { timeout: 4000 })
    ).toBeInTheDocument();
    expect(screen.getAllByText("40 000 FCFA").length).toBeGreaterThanOrEqual(1);

    // Close day with cash discrepancy (23000 vs 25000 expected -> -2 000 FCFA)
    await user.click(screen.getByRole("button", { name: /close day/i }));
    const dialog = screen.getByRole("dialog", { name: /close day & lock till\?/i });
    const countedInput = within(dialog).getByLabelText(/counted cash/i);

    await user.clear(countedInput);
    await user.type(countedInput, "23000");

    expect(
      within(dialog).getByTestId("live-cash-difference")
    ).toHaveTextContent("-2 000 FCFA");

    await user.click(
      within(dialog).getByRole("button", { name: /confirm close day/i })
    );

    expect(await screen.findByText("Day closed and locked")).toBeInTheDocument();
    expect(
      await screen.findByText("This day is closed and locked.")
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /edit closed entry/i })
    ).not.toBeInTheDocument();
  });

  it("allows main_manager to correct a closed daily sale with a required reason", async () => {
    const user = userEvent.setup();

    // Pre-close entry as sales_manager first, then inspect as main_manager
    signInAs("sales_manager");
    renderApp("/sales");
    await screen.findByText(/^Cafeteria ·/);
    await user.click(screen.getByRole("button", { name: /close day/i }));
    const closeDialog = screen.getByRole("dialog", {
      name: /close day & lock till\?/i,
    });
    const countedInput = within(closeDialog).getByLabelText(/counted cash/i);
    await user.clear(countedInput);
    await user.type(countedInput, "23000");
    await user.click(
      within(closeDialog).getByRole("button", { name: /confirm close day/i })
    );
    await screen.findByText("Day closed and locked");

    cleanup();
    signInAs("main_manager");
    renderApp("/sales");

    await user.click(
      await screen.findByRole("button", { name: /edit closed entry/i })
    );
    const editDialog = screen.getByRole("dialog", {
      name: /correct closed daily sale/i,
    });

    // Reason is required before submitting
    await user.click(
      within(editDialog).getByRole("button", { name: /save correction/i })
    );
    expect(
      within(editDialog).getByText(/please explain why you are correcting/i)
    ).toBeInTheDocument();

    const editCounted = within(editDialog).getByLabelText(/counted cash/i);
    await user.clear(editCounted);
    await user.type(editCounted, "25000");
    await user.type(
      within(editDialog).getByLabelText(/correction reason/i),
      "Found missing 2000 FCFA note in drawer"
    );
    await user.click(
      within(editDialog).getByRole("button", { name: /save correction/i })
    );

    expect(
      await screen.findByText("Closed daily sale corrected")
    ).toBeInTheDocument();
    // Shown in the hero footer and in the day's history row.
    expect(
      (await screen.findAllByText(/balanced \(0 fcfa\)/i)).length
    ).toBeGreaterThanOrEqual(1);
  });

  it("renders read-only daily sales totals for owner", async () => {
    signInAs("owner");
    renderApp("/sales");

    expect(await screen.findByText("25 000 FCFA")).toBeInTheDocument();
    expect(screen.getAllByText("40 000 FCFA").length).toBeGreaterThanOrEqual(1);
    expect(
      screen.queryByRole("button", { name: /save daily totals/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /update open totals/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /close day/i })
    ).not.toBeInTheDocument();
  });
});
