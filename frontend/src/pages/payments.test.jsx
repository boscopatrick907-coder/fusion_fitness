import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { http, HttpResponse } from "msw";

import App from "../App.jsx";
import { server } from "../mocks/server.js";

// Every payment request carries a request id so a retry is never recorded twice.
const UUID = expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
import { useSessionStore } from "../auth/sessionStore.js";
import { useToastStore } from "../components/index.js";
import {
  mockUsers,
  resetMockBilling,
  resetMockCatalog,
  resetMockMembers,
} from "../mocks/handlers.js";

function renderApp(initialRoute = "/payments") {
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
  resetMockMembers();
  resetMockCatalog();
  resetMockBilling();
  act(() => {
    useSessionStore.getState().clearSession();
    useToastStore.getState().clearToasts();
  });
});

describe("Subscriptions, Quick Subscribe Wizard & Payments Log", () => {
  it("completes Quick Subscribe & Pay without sending client amount and shows receipt", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    signInAs("service_manager");
    renderApp("/payments/new");

    // Step 1: Select Brice Moukoko (no existing subscriptions)
    const pickBrice = await screen.findByRole("button", {
      name: /brice moukoko/i,
    });
    await user.click(pickBrice);

    // Step 2: Select Weight Room + Monthly Pass (default first plan)
    expect(
      await screen.findByText(/new subscription starting today/i)
    ).toBeInTheDocument();

    // Step 3: Pick MTN MoMo and confirm
    await user.click(screen.getByRole("button", { name: /mtn momo/i }));
    await user.click(
      screen.getByRole("button", { name: /confirm & record payment/i })
    );

    expect(
      await screen.findByRole("heading", { name: /payment recorded/i })
    ).toBeInTheDocument();
    expect(screen.getByText("15 000 FCFA")).toBeInTheDocument();

    const postCall = fetchSpy.mock.calls.find(
      ([url, init]) =>
        String(url).endsWith("/subscriptions") && init?.method === "POST"
    );
    expect(postCall).toBeTruthy();
    const body = JSON.parse(postCall[1].body);
    expect(body).toEqual({ member: 3, plan: 1, method: "mtn_momo", client_uuid: UUID });
    expect(body).not.toHaveProperty("amount");
  });

  it("switches Quick Subscribe to renewal mode when selected member already holds the service", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    signInAs("main_manager");
    renderApp("/payments/new");

    const pickJean = await screen.findByRole("button", {
      name: /jean-baptiste nguepi/i,
    });
    await user.click(pickJean);

    expect(
      await screen.findByText(/existing subscription found — this will renew/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /orange money/i }));
    await user.click(
      screen.getByRole("button", { name: /confirm renewal & payment/i })
    );

    expect(
      await screen.findByRole("heading", { name: /payment recorded/i })
    ).toBeInTheDocument();
    const renewCall = fetchSpy.mock.calls.find(
      ([url, init]) =>
        String(url).includes("/subscriptions/1/renew") && init?.method === "POST"
    );
    expect(renewCall).toBeTruthy();
  });

  it("renders live subscriptions & payment history on MemberProfilePage and supports 1-tap Renew", async () => {
    const user = userEvent.setup();
    signInAs("main_manager");
    renderApp("/members/1");

    expect(
      await screen.findByText(/weight room · monthly pass/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(screen.getByText("15 000 FCFA")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^renew$/i }));

    const dialog = screen.getByRole("dialog", { name: /renew weight room/i });
    await user.click(within(dialog).getByRole("button", { name: /orange money/i }));
    await user.click(
      within(dialog).getByRole("button", { name: /confirm renewal/i })
    );

    expect(
      await screen.findByText("Subscription renewed and payment recorded")
    ).toBeInTheDocument();
  });

  it("allows main_manager to filter and cancel payments with a required reason while keeping row visible", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    signInAs("main_manager");
    renderApp("/payments");

    const firstCard = await screen.findByTestId("payment-card-1");
    expect(within(firstCard).getByText("15 000 FCFA")).toBeInTheDocument();
    expect(
      within(firstCard).queryByRole("button", { name: /cancel payment/i })
    ).not.toBeInTheDocument();

    await user.click(
      within(firstCard).getByRole("button", { name: /details/i })
    );
    const detailDialog = screen.getByRole("dialog", { name: /payment details/i });
    await user.click(
      within(detailDialog).getByRole("button", { name: /cancel payment/i })
    );

    const dialog = screen.getByRole("dialog", { name: /cancel payment\?/i });
    // The warning comes from the server's cancel_effect, so it appears after a fetch.
    expect(
      await within(dialog).findByTestId("cancel-subscription-warning")
    ).toHaveTextContent(
      /this also cancels jean-baptiste nguepi tchatchouang's weight room subscription/i
    );

    await user.click(
      within(dialog).getByRole("button", { name: /confirm cancellation/i })
    );
    expect(
      within(dialog).getByText(/please enter at least 3 characters/i)
    ).toBeInTheDocument();

    await user.type(
      within(dialog).getByLabelText(/cancellation reason/i),
      "Duplicate entry by mistake"
    );
    await user.click(
      within(dialog).getByRole("button", { name: /confirm cancellation/i })
    );

    expect(await screen.findByText("Payment cancelled")).toBeInTheDocument();
    const updatedCard = screen.getByTestId("payment-card-1");
    expect(within(updatedCard).getByText("Cancelled")).toBeInTheDocument();
    expect(
      within(updatedCard).getByText(/duplicate entry by mistake/i)
    ).toBeInTheDocument();

    // Door active-members cache refresh was triggered after subscription payment cancel
    const activeMembersCall = fetchSpy.mock.calls.find(([url]) =>
      String(url).includes("/checkins/active-members?service=1")
    );
    expect(activeMembersCall).toBeTruthy();

    // Clarisse's renewal is her subscription's only valid payment, so the server
    // says cancelling it cancels the subscription (an app-side guess said "roll back").
    const renewalCard = screen.getByTestId("payment-card-2");
    await user.click(
      within(renewalCard).getByRole("button", { name: /details/i })
    );
    const renewalDetailDialog = screen.getByRole("dialog", { name: /payment details/i });
    await user.click(
      within(renewalDetailDialog).getByRole("button", { name: /cancel payment/i })
    );
    const renewalCancelDialog = screen.getByRole("dialog", { name: /cancel payment\?/i });
    expect(
      await within(renewalCancelDialog).findByTestId("cancel-subscription-warning")
    ).toHaveTextContent(/this also cancels clarisse bella's weight room subscription/i);
  });

  it("records a hall rental payment with empty amount start, client validation, and displays customer name & event date", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    signInAs("main_manager");
    renderApp("/payments");

    await screen.findByTestId("payment-card-1");
    await user.click(screen.getByRole("button", { name: /record rental/i }));

    const dialog = screen.getByRole("dialog", { name: /record hall rental/i });
    const amountInput = within(dialog).getByLabelText(/amount \(fcfa\)/i);
    expect(amountInput).toHaveValue(null);

    // Submit empty -> client validation for required fields & amount > 0
    await user.click(within(dialog).getByRole("button", { name: /record payment/i }));
    expect(
      within(dialog).getByText(/please enter the customer's name/i)
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/enter a whole integer between 1 and 10 000 000 fcfa/i)
    ).toBeInTheDocument();

    await user.type(
      within(dialog).getByLabelText(/customer name/i),
      "Église Bethel"
    );
    await user.type(within(dialog).getByLabelText(/customer phone/i), "690400001");
    await user.type(within(dialog).getByLabelText(/event date/i), "2026-12-20");
    await user.type(amountInput, "50000");
    await user.click(within(dialog).getByRole("button", { name: /orange money/i }));
    await user.type(within(dialog).getByLabelText(/note/i), "Saturday afternoon");
    await user.click(within(dialog).getByRole("button", { name: /record payment/i }));

    expect(await screen.findByText("Rental payment recorded")).toBeInTheDocument();
    const rentalName = await screen.findByText("Église Bethel");
    // The amount is on the payment's own card (the day heading also shows a total).
    const rentalCard = rentalName.closest("[data-testid^='payment-card-']");
    expect(within(rentalCard).getByText("50 000 FCFA")).toBeInTheDocument();
    expect(screen.getByText(/event hall · 20 dec 2026/i)).toBeInTheDocument();

    const rentalPost = fetchSpy.mock.calls.find(
      ([url, init]) => String(url).endsWith("/payments") && init?.method === "POST"
    );
    expect(rentalPost).toBeTruthy();
    expect(JSON.parse(rentalPost[1].body)).toEqual({
      service: 4,
      amount: 50000,
      method: "orange_money",
      customer_name: "Église Bethel",
      customer_phone: "690400001",
      event_date: "2026-12-20",
      note: "Saturday afternoon",
      client_uuid: UUID,
    });
  });

  it("enforces role permissions across service_manager, owner, and sales_manager", async () => {
    // service_manager: can open /payments and start Quick subscribe, cannot cancel payments
    signInAs("service_manager");
    renderApp("/payments");
    expect(
      await screen.findByRole("button", { name: /quick subscribe & pay/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /cancel payment/i })
    ).not.toBeInTheDocument();

    // owner: read-only on /payments, blocked on /payments/new
    cleanup();
    signInAs("owner");
    renderApp("/payments");
    expect(await screen.findByTestId("payment-card-1")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /quick subscribe & pay/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /record rental/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /cancel payment/i })
    ).not.toBeInTheDocument();

    cleanup();
    renderApp("/payments/new");
    expect(await screen.findByText(/runs this screen/)).toBeInTheDocument();

    // daily-sales-only sales_manager: blocked on both /payments and /payments/new
    cleanup();
    signInAs("sales_manager");
    renderApp("/payments");
    expect(await screen.findByText(/runs this screen/)).toBeInTheDocument();

    cleanup();
    renderApp("/payments/new");
    expect(await screen.findByText(/runs this screen/)).toBeInTheDocument();
  });

  it("sends the same request id when a rental is retried after a lost answer", async () => {
    // Weak network: the first try never gets an answer. Staff tap again.
    // The retry must carry the same client_uuid so the server records it once.
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    server.use(
      http.post("/api/v1/payments", () => HttpResponse.error(), { once: true })
    );
    signInAs("main_manager");
    renderApp("/payments");

    await screen.findByTestId("payment-card-1");
    await user.click(screen.getByRole("button", { name: /record rental/i }));
    const dialog = screen.getByRole("dialog", { name: /record hall rental/i });
    await user.type(within(dialog).getByLabelText(/customer name/i), "Club Mfoundi");
    await user.type(within(dialog).getByLabelText(/amount \(fcfa\)/i), "30000");
    await user.click(within(dialog).getByRole("button", { name: /record payment/i }));
    expect(await within(dialog).findByRole("alert")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /record payment/i }));
    expect(await screen.findByText("Rental payment recorded")).toBeInTheDocument();

    const posts = fetchSpy.mock.calls
      .filter(([url, init]) => String(url).endsWith("/payments") && init?.method === "POST")
      .map(([, init]) => JSON.parse(init.body).client_uuid);
    expect(posts).toHaveLength(2);
    expect(posts[0]).toEqual(UUID);
    expect(posts[1]).toBe(posts[0]);
  });

  it("still lets the manager cancel when the warning cannot be checked", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("/api/v1/payments/:id", () =>
        HttpResponse.json(
          { code: "server_error", message: "Boom", details: {} },
          { status: 500 }
        )
      )
    );
    signInAs("main_manager");
    renderApp("/payments");

    const card = await screen.findByTestId("payment-card-1");
    await user.click(within(card).getByRole("button", { name: /details/i }));
    await user.click(
      within(screen.getByRole("dialog", { name: /payment details/i })).getByRole("button", {
        name: /cancel payment/i,
      })
    );
    const dialog = screen.getByRole("dialog", { name: /cancel payment\?/i });
    expect(
      await within(dialog).findByTestId("cancel-subscription-warning")
    ).toHaveTextContent(/could not check what this does to .*weight room subscription/i);

    await user.type(within(dialog).getByLabelText(/cancellation reason/i), "Wrong member");
    await user.click(within(dialog).getByRole("button", { name: /confirm cancellation/i }));
    expect(await screen.findByText("Payment cancelled")).toBeInTheDocument();
  });

  it("shows the registration fee and the full total before a first subscription is confirmed", async () => {
    const user = userEvent.setup();
    const withFee = { ...mockUsers.service_manager,
                      organization: { ...mockUsers.service_manager.organization, registration_fee: 5000 } };
    // The app refreshes the user from the server on load: the server says there is a fee.
    server.use(http.get("/api/v1/auth/me", () => HttpResponse.json(withFee)));
    act(() => {
      useSessionStore.getState().setSession("mock-token-service_manager", withFee, "2026-12-07T10:00:00Z");
    });
    renderApp("/payments/new");
    await user.click(await screen.findByRole("button", { name: /brice moukoko/i }));
    await screen.findByText(/new subscription starting today/i);
    expect(screen.getByTestId("registration-fee-line")).toHaveTextContent(/registration \(first time only\)\s*5 000 fcfa/i);
    expect(screen.getByText("20 000 FCFA")).toBeInTheDocument();
  });
});
