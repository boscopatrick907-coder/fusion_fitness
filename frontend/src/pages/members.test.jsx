import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "../App.jsx";
import { useSessionStore } from "../auth/sessionStore.js";
import { useToastStore } from "../components/index.js";
import { mockUsers, resetMockMembers } from "../mocks/handlers.js";
import { server } from "../mocks/server.js";

function renderApp(initialRoute = "/members") {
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
  vi.restoreAllMocks();
  localStorage.clear();
  resetMockMembers();
  act(() => {
    useSessionStore.getState().clearSession();
    useToastStore.getState().clearToasts();
  });
});

describe("Members directory, registration, and QR profile", () => {
  it("renders members list and supports debounced search by name and formatted phone", async () => {
    const user = userEvent.setup();
    signInAs("main_manager");
    renderApp("/members");

    expect(
      await screen.findByText("Jean-Baptiste Nguepi Tchatchouang")
    ).toBeInTheDocument();
    expect(screen.getByText("Clarisse Bella")).toBeInTheDocument();
    expect(screen.getByText("Brice Moukoko")).toBeInTheDocument();

    const searchInput = screen.getByRole("searchbox", { name: /search members/i });
    await user.type(searchInput, "Clarisse");

    await waitFor(() => {
      expect(screen.getByText("Clarisse Bella")).toBeInTheDocument();
      expect(
        screen.queryByText("Jean-Baptiste Nguepi Tchatchouang")
      ).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /clear search/i }));
    expect(
      await screen.findByText("Jean-Baptiste Nguepi Tchatchouang")
    ).toBeInTheDocument();

    await user.type(searchInput, "655 88 99 00");
    await waitFor(() => {
      expect(screen.getByText("Brice Moukoko")).toBeInTheDocument();
      expect(screen.queryByText("Clarisse Bella")).not.toBeInTheDocument();
    });

    await user.clear(searchInput);
    await user.type(searchInput, "Nobody Matches");
    expect(await screen.findByText("No matching members")).toBeInTheDocument();
  });

  it("paginates forward and backward across member pages", async () => {
    const user = userEvent.setup();
    signInAs("main_manager");

    server.use(
      http.get("/api/v1/members", ({ request }) => {
        const url = new URL(request.url);
        const page = Number(url.searchParams.get("page") || 1);
        if (page === 2) {
          return HttpResponse.json({
            count: 25,
            next: null,
            previous: "/api/v1/members?page=1",
            results: [
              {
                id: 21,
                gym: 1,
                name: "Page Two Member",
                phone: "+237690000021",
                photo: "",
                qr_token: "ff-qr-21",
                created_by: 2,
                created_at: "2026-11-28T10:00:00Z",
                updated_at: "2026-11-28T10:00:00Z",
              },
            ],
          });
        }

        return HttpResponse.json({
          count: 25,
          next: "/api/v1/members?page=2",
          previous: null,
          results: [
            {
              id: 1,
              gym: 1,
              name: "Page One Member",
              phone: "+237690000001",
              photo: "",
              qr_token: "ff-qr-1",
              created_by: 2,
              created_at: "2026-11-28T10:00:00Z",
              updated_at: "2026-11-28T10:00:00Z",
            },
          ],
        });
      })
    );

    renderApp("/members");

    expect(await screen.findByText("Page One Member")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();

    const prevButton = screen.getByRole("button", { name: /previous/i });
    const nextButton = screen.getByRole("button", { name: /next/i });
    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeEnabled();

    await user.click(nextButton);
    expect(await screen.findByText("Page Two Member")).toBeInTheDocument();
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /previous/i }));
    expect(await screen.findByText("Page One Member")).toBeInTheDocument();
  });

  it("registers a new member (201), shows success toast, and opens profile with SVG QR pass", async () => {
    const user = userEvent.setup();
    signInAs("main_manager");
    renderApp("/members");

    await screen.findByText("Clarisse Bella");
    await user.click(screen.getByRole("button", { name: /new member/i }));

    const dialog = screen.getByRole("dialog", { name: /new member/i });
    await user.type(within(dialog).getByLabelText(/full name/i), "Estelle Kamdem");
    await user.type(within(dialog).getByLabelText(/phone number/i), "691234567");
    await user.click(within(dialog).getByRole("button", { name: /register member/i }));

    expect(await screen.findByText("Member registered")).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Estelle Kamdem" })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /\+237691234567/i })).toHaveAttribute(
      "href",
      "tel:+237691234567"
    );
    expect(
      screen.getByTitle(/qr check-in code for estelle kamdem/i)
    ).toBeInTheDocument();
  });

  it("handles duplicate phone on registration (200) without duplicating and navigates to existing profile", async () => {
    const user = userEvent.setup();
    signInAs("service_manager");
    renderApp("/members");

    await screen.findByText("Clarisse Bella");
    await user.click(screen.getByRole("button", { name: /new member/i }));

    const dialog = screen.getByRole("dialog", { name: /new member/i });
    await user.type(within(dialog).getByLabelText(/full name/i), "Clarisse Duplicate");
    await user.type(within(dialog).getByLabelText(/phone number/i), "677223344");
    await user.click(within(dialog).getByRole("button", { name: /register member/i }));

    expect(
      await screen.findByText("Member already registered — opened existing profile.")
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Clarisse Bella" })
    ).toBeInTheDocument();
  });

  it("shows 409 member_exists_in_other_gym inline alert while preserving typed values", async () => {
    const user = userEvent.setup();
    signInAs("main_manager");
    renderApp("/members");

    await screen.findByText("Clarisse Bella");
    await user.click(screen.getByRole("button", { name: /new member/i }));

    const dialog = screen.getByRole("dialog", { name: /new member/i });
    const nameInput = within(dialog).getByLabelText(/full name/i);
    const phoneInput = within(dialog).getByLabelText(/phone number/i);

    await user.type(nameInput, "Cross Gym Member");
    await user.type(phoneInput, "690999999");
    await user.click(within(dialog).getByRole("button", { name: /register member/i }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(
      /already registered at another gym location/i
    );
    expect(nameInput).toHaveValue("Cross Gym Member");
    expect(phoneInput).toHaveValue("690999999");
  });

  it("edits member details and surfaces duplicate phone validation errors on profile", async () => {
    const user = userEvent.setup();
    signInAs("main_manager");
    renderApp("/members/2");

    expect(
      await screen.findByRole("heading", { name: "Clarisse Bella" })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /edit member/i }));
    const dialog = screen.getByRole("dialog", { name: /edit member/i });
    const nameInput = within(dialog).getByLabelText(/full name/i);
    const phoneInput = within(dialog).getByLabelText(/phone number/i);

    // Duplicate phone belongs to member #3
    await user.clear(phoneInput);
    await user.type(phoneInput, "655889900");
    await user.click(within(dialog).getByRole("button", { name: /save changes/i }));

    expect(
      await within(dialog).findByText(
        /a member with this phone number already exists/i
      )
    ).toBeInTheDocument();

    await user.clear(phoneInput);
    await user.type(phoneInput, "677223344");
    await user.clear(nameInput);
    await user.type(nameInput, "Clarisse Bella Updated");
    await user.click(within(dialog).getByRole("button", { name: /save changes/i }));

    expect(await screen.findByText("Member details updated")).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Clarisse Bella Updated" })
    ).toBeInTheDocument();
  });

  it("confirms and regenerates the member QR code pass", async () => {
    const user = userEvent.setup();
    signInAs("main_manager");
    renderApp("/members/1");

    expect(
      await screen.findByRole("heading", {
        name: "Jean-Baptiste Nguepi Tchatchouang",
      })
    ).toBeInTheDocument();

    const qrTitleBefore = screen.getByTitle(
      /qr check-in code for jean-baptiste nguepi tchatchouang/i
    );
    const svgBefore = qrTitleBefore.closest("svg")?.outerHTML;
    expect(svgBefore).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /regenerate qr/i }));

    const confirmDialog = screen.getByRole("dialog", {
      name: /regenerate qr pass\?/i,
    });
    await user.click(
      within(confirmDialog).getByRole("button", { name: /^regenerate$/i })
    );

    expect(await screen.findByText("New QR code generated")).toBeInTheDocument();

    await waitFor(() => {
      const svgAfter = screen
        .getByTitle(/qr check-in code for jean-baptiste nguepi tchatchouang/i)
        .closest("svg")?.outerHTML;
      expect(svgAfter).not.toBe(svgBefore);
    });
  });

  it("enforces read-only owner view and blocks daily-sales-only service managers", async () => {
    signInAs("owner");
    renderApp("/members");

    expect(await screen.findByText("Clarisse Bella")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /new member/i })
    ).not.toBeInTheDocument();

    cleanup();
    renderApp("/members/1");

    expect(
      await screen.findByRole("heading", {
        name: "Jean-Baptiste Nguepi Tchatchouang",
      })
    ).toBeInTheDocument();
    expect(
      screen.getByTitle(/qr check-in code for jean-baptiste nguepi tchatchouang/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /edit member/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /regenerate qr/i })
    ).not.toBeInTheDocument();

    cleanup();
    signInAs("sales_manager");
    renderApp("/members");
    expect(await screen.findByText("Access restricted")).toBeInTheDocument();

    cleanup();
    renderApp("/members/1");
    expect(await screen.findByText("Access restricted")).toBeInTheDocument();
  });
});
