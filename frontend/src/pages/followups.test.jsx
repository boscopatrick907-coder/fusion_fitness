import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "../App.jsx";
import { useSessionStore } from "../auth/sessionStore.js";
import { useToastStore } from "../components/index.js";
import { mockFollowUpLog, mockUsers, resetMockFollowUps } from "../mocks/handlers.js";

function renderApp(route = "/relances") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function signInAs(roleKey) {
  act(() => {
    useSessionStore.getState().setSession(`mock-token-${roleKey}`, mockUsers[roleKey], "2026-12-07T10:00:00Z");
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  resetMockFollowUps();
  act(() => {
    useSessionStore.getState().clearSession();
    useToastStore.getState().clearToasts();
  });
});

describe("Follow-ups (Relances)", () => {
  it("opens WhatsApp with the message ready and notes the follow-up", async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    signInAs("service_manager");
    renderApp();

    expect(await screen.findByText("Paul Mbarga")).toBeInTheDocument();
    expect(screen.getByText("To contact")).toBeInTheDocument();
    expect(screen.getByText(/Contacted .* · Abdou/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Message Paul Mbarga on WhatsApp" }));

    const url = open.mock.calls[0][0];
    expect(url).toMatch(/^https:\/\/wa\.me\/237690000011\?text=/);
    const text = decodeURIComponent(url.split("text=")[1]);
    expect(text).toMatch(/^Hello Paul .* Weight Room subscription at Fusion Fitness \(Borne 15\) ends on 10 December/);

    expect(await screen.findByText("Paul Mbarga: follow-up noted")).toBeInTheDocument();
    expect(mockFollowUpLog).toEqual([{ subscription: 901, channel: "whatsapp" }]);
  });

  it("switches groups and uses the 'ended' message there", async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    signInAs("main_manager");
    renderApp();
    await screen.findByText("Paul Mbarga");

    await user.click(screen.getByRole("button", { name: /Ended/ }));
    expect(await screen.findByText("Eric Fouda")).toBeInTheDocument();
    expect(screen.getByText(/Ended .* · 6 days ago/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Message Eric Fouda on WhatsApp" }));
    expect(decodeURIComponent(open.mock.calls[0][0])).toMatch(/ended on 1 December\. We miss you!/);

    await user.click(screen.getByRole("button", { name: /Former/ }));
    expect(await screen.findByText("No former member to win back.")).toBeInTheDocument();
  });

  it("lets the main manager rewrite the message, with a live preview", async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    signInAs("main_manager");
    renderApp();
    await screen.findByText("Paul Mbarga");

    await user.click(screen.getByRole("button", { name: "Messages" }));
    const dialog = screen.getByRole("dialog", { name: "WhatsApp messages" });
    const ending = within(dialog).getByLabelText("Subscription ending soon");
    await user.clear(ending);
    await user.type(ending, "Salut {{prenom}, ton {{service} finit le {{date}." /* user-event: "{{" types "{" */);
    expect(within(dialog).getByText(/Salut Paul, ton Weight Room finit le/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Save the messages" }));
    expect(await screen.findByText("Messages saved")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Message Paul Mbarga on WhatsApp" }));
    expect(decodeURIComponent(open.mock.calls[0][0])).toMatch(/text=Salut Paul, ton Weight Room finit le 10 December\.$/);
  });

  it("shows the owner who was contacted, without send buttons or editing", async () => {
    signInAs("owner");
    renderApp();
    expect(await screen.findByText("Paul Mbarga")).toBeInTheDocument();
    expect(screen.getByText(/Your team sends the follow-ups/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /on WhatsApp/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Messages" })).not.toBeInTheDocument();
  });

  it("puts a shortcut on the members screen with the number to contact", async () => {
    signInAs("service_manager");
    renderApp("/members");
    const link = await screen.findByRole("link", { name: /Follow-ups · 2 members to contact on WhatsApp/ });
    expect(link).toHaveAttribute("href", "/relances");
  });

  it("keeps the cashier out", async () => {
    signInAs("sales_manager");
    renderApp();
    expect(await screen.findByText("A colleague runs this screen")).toBeInTheDocument();
    expect(screen.queryByText("Paul Mbarga")).not.toBeInTheDocument();
  });
});
