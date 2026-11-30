import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import buttonStyles from "./Button.module.css";
import cardStyles from "./Card.module.css";
import {
  AppShell,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  OfflineBanner,
  RingProgress,
  Select,
  StatusChip,
  ToastContainer,
  useToastStore,
} from "./index.js";

afterEach(() => {
  vi.useRealTimers();
  act(() => {
    useToastStore.getState().clearToasts();
  });
});

describe("Button", () => {
  it("sets aria-busy, disables clicks, and hides icon while loading", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <Button loading variant="primary" icon={<span data-testid="btn-icon">+</span>} onClick={onClick}>
        Save
      </Button>
    );

    const button = screen.getByRole("button", { name: /save/i });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("type", "button");
    expect(screen.queryByTestId("btn-icon")).not.toBeInTheDocument();

    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("blocks clicks when disabled without setting aria-busy", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <Button disabled onClick={onClick}>
        Locked
      </Button>
    );

    const button = screen.getByRole("button", { name: "Locked" });
    expect(button).toBeDisabled();
    expect(button).not.toHaveAttribute("aria-busy");

    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("supports variants, fullWidth, submit type, icon, and clicks when enabled", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    const { rerender } = render(
      <Button variant="secondary" size="lg" fullWidth icon={<span data-testid="btn-icon">+</span>} onClick={onClick}>
        Continue
      </Button>
    );

    const button = screen.getByRole("button", { name: /continue/i });
    expect(button).toHaveClass(buttonStyles.secondary, buttonStyles.lg, buttonStyles.fullWidth);
    expect(screen.getByTestId("btn-icon")).toBeInTheDocument();

    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button variant="danger" type="submit">
        Delete
      </Button>
    );
    const dangerBtn = screen.getByRole("button", { name: "Delete" });
    expect(dangerBtn).toHaveClass(buttonStyles.danger);
    expect(dangerBtn).toHaveAttribute("type", "submit");

    rerender(<Button variant="ghost">Cancel</Button>);
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveClass(buttonStyles.ghost);
  });
});

describe("Card", () => {
  it("supports tinted, interactive, and polymorphic elements including as='button'", async () => {
    const user = userEvent.setup();
    const onCardClick = vi.fn();

    render(
      <div>
        <Card as="section" tinted data-testid="tinted-card">
          Tinted section
        </Card>
        <Card as="button" type="button" interactive onClick={onCardClick}>
          Clickable member card
        </Card>
      </div>
    );

    const sectionCard = screen.getByTestId("tinted-card");
    expect(sectionCard.tagName).toBe("SECTION");
    expect(sectionCard).toHaveClass(cardStyles.card, cardStyles.tinted);
    expect(sectionCard).not.toHaveClass(cardStyles.interactive);

    const buttonCard = screen.getByRole("button", { name: "Clickable member card" });
    expect(buttonCard).toHaveClass(cardStyles.card, cardStyles.interactive);
    await user.click(buttonCard);
    expect(onCardClick).toHaveBeenCalledTimes(1);
  });
});

describe("StatusChip", () => {
  it.each([
    ["active", "Active"],
    ["expiring_soon", "Expiring soon"],
    ["expired", "Expired"],
    ["frozen", "Frozen"],
    ["cancelled", "Cancelled"],
    ["open", "Open"],
    ["closed", "Closed"],
  ])("renders %s status with label '%s'", (status, expectedLabel) => {
    render(<StatusChip status={status} />);
    expect(screen.getByText(expectedLabel)).toBeInTheDocument();
  });

  it("supports custom label and icon suppression", () => {
    const { container } = render(<StatusChip status="active" label="VIP Active" icon={false} size="sm" />);
    expect(screen.getByText("VIP Active")).toBeInTheDocument();
    expect(container.querySelector("svg")).toBeNull();
  });
});

describe("RingProgress", () => {
  it("renders accessible progressbar attributes, label, and sublabel", () => {
    render(<RingProgress value={7} max={30} label="7d" sublabel="Left" />);

    const bar = screen.getByRole("progressbar", { name: "7d Left" });
    expect(bar).toHaveAttribute("aria-valuenow", "7");
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "30");
    expect(screen.getByText("Left")).toBeInTheDocument();
  });

  it("clamps out-of-range and NaN values and guards against max <= 0", () => {
    const { rerender } = render(<RingProgress value={-15} max={30} ariaLabel="Low clamp" />);
    let bar = screen.getByRole("progressbar", { name: "Low clamp" });
    expect(bar).toHaveAttribute("aria-valuenow", "0");

    rerender(<RingProgress value={150} max={30} ariaLabel="High clamp" />);
    bar = screen.getByRole("progressbar", { name: "High clamp" });
    expect(bar).toHaveAttribute("aria-valuenow", "30");

    rerender(<RingProgress value={Number.NaN} max={0} />);
    bar = screen.getByRole("progressbar", { name: "Progress" });
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar).toHaveAttribute("aria-valuenow", "0");

    rerender(<RingProgress value={42} max={-10} ariaLabel="Negative max" />);
    bar = screen.getByRole("progressbar", { name: "Negative max" });
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar).toHaveAttribute("aria-valuenow", "42");
  });
});

describe("Modal", () => {
  it("renders dialog attributes, closes via Escape/backdrop/button, and restores focus to trigger", async () => {
    const user = userEvent.setup();

    function ModalHarness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open trigger
          </button>
          <Modal
            open={open}
            onClose={() => setOpen(false)}
            title="Confirm Action"
            description="Review before proceeding"
            footer={
              <button type="button" onClick={() => setOpen(false)}>
                Confirm
              </button>
            }
          >
            <p>Modal content</p>
          </Modal>
        </div>
      );
    }

    render(<ModalHarness />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: "Open trigger" });
    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Confirm Action" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("Review before proceeding");
    expect(dialog).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");

    // Clicking inside the dialog must not dismiss
    await user.click(screen.getByText("Modal content"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Tab wraps within the dialog between Close and Confirm
    await user.tab();
    const closeBtn = screen.getByRole("button", { name: "Close" });
    const confirmBtn = screen.getByRole("button", { name: "Confirm" });
    expect(closeBtn).toHaveFocus();
    await user.tab();
    expect(confirmBtn).toHaveFocus();
    await user.tab();
    expect(closeBtn).toHaveFocus();
    await user.tab({ shift: true });
    expect(confirmBtn).toHaveFocus();

    // Escape closes and restores focus to trigger
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe("");

    // Reopen and close via backdrop click
    await user.click(trigger);
    fireEvent.click(screen.getByRole("dialog").parentElement);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Reopen and close via close button
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("respects closeOnBackdrop={false}", () => {
    const onClose = vi.fn();
    render(
      <Modal open closeOnBackdrop={false} title="Locked backdrop" onClose={onClose}>
        <p>Body</p>
      </Modal>
    );

    fireEvent.click(screen.getByRole("dialog").parentElement);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("Toast & useToastStore", () => {
  it("caps stack at 3, uses role=alert for error vs role=status for info/success/warning, and dismisses", async () => {
    const user = userEvent.setup();
    const { container } = render(<ToastContainer />);
    expect(container).toBeEmptyDOMElement();

    act(() => {
      useToastStore.getState().addToast({ message: "First", variant: "info", duration: 0 });
      useToastStore.getState().addToast({ message: "Second", variant: "success", duration: 0 });
      useToastStore.getState().addToast({ message: "Third", variant: "warning", duration: 0 });
      useToastStore.getState().addToast({
        title: "Error title",
        message: "Fourth",
        variant: "error",
        duration: 0,
      });
    });

    expect(screen.queryByText("First")).not.toBeInTheDocument();
    const statusToasts = screen.getAllByRole("status");
    expect(statusToasts).toHaveLength(2);
    expect(statusToasts[0]).toHaveTextContent("Second");
    expect(statusToasts[1]).toHaveTextContent("Third");

    const errorToast = screen.getByRole("alert");
    expect(errorToast).toHaveTextContent("Error title");
    expect(errorToast).toHaveTextContent("Fourth");

    const dismissButtons = screen.getAllByRole("button", { name: /dismiss notification/i });
    await user.click(dismissButtons[0]);
    expect(screen.queryByText("Second")).not.toBeInTheDocument();
  });

  it("supports store push/update/remove/clear and auto-dismiss timers", () => {
    vi.useFakeTimers();

    const id = useToastStore.getState().addToast({
      id: "fixed-id",
      message: "Initial",
      duration: 2000,
    });
    expect(id).toBe("fixed-id");
    expect(useToastStore.getState().toasts).toHaveLength(1);

    // Updating same id replaces instead of duplicating
    useToastStore.getState().addToast({
      id: "fixed-id",
      message: "Updated",
      duration: 2000,
    });
    expect(useToastStore.getState().toasts).toHaveLength(1);
    expect(useToastStore.getState().toasts[0].message).toBe("Updated");

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(useToastStore.getState().toasts).toHaveLength(0);

    const id2 = useToastStore.getState().addToast({ message: "Manual", duration: 0 });
    useToastStore.getState().removeToast(id2);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });
});

describe("Input & Select", () => {
  it("associates Input label, prefix/suffix, aria-invalid, and aria-describedby for error + helper", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <Input
        id="member-phone"
        label="Phone"
        prefix="+237"
        suffix="CMR"
        helper="9 digits"
        required
      />
    );

    const input = screen.getByLabelText(/phone/i);
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).toHaveAttribute("aria-describedby", "member-phone-helper");
    expect(screen.getByText("+237")).toBeInTheDocument();
    expect(screen.getByText("CMR")).toBeInTheDocument();

    await user.type(input, "690123456");
    expect(input).toHaveValue("690123456");

    rerender(
      <Input
        id="member-phone"
        label="Phone"
        helper="9 digits"
        error="Invalid phone"
        required
      />
    );

    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "member-phone-error member-phone-helper");
    expect(screen.getByRole("alert")).toHaveTextContent("Invalid phone");
  });

  it("associates Select label, options, aria-invalid, and aria-describedby", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <Select
        id="gym-service"
        label="Service"
        placeholder="Choose"
        helper="Pick one discipline"
        error="Service is required"
        required
        defaultValue=""
        onChange={onChange}
        options={[
          { value: "boxing", label: "Boxing" },
          "Judo",
        ]}
      />
    );

    const select = screen.getByLabelText(/service/i);
    expect(select).toHaveDisplayValue("Choose");
    expect(select).toHaveAttribute("aria-invalid", "true");
    expect(select).toHaveAttribute("aria-describedby", "gym-service-error gym-service-helper");
    expect(screen.getByRole("alert")).toHaveTextContent("Service is required");

    await user.selectOptions(select, "boxing");
    expect(select).toHaveValue("boxing");
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe("EmptyState, OfflineBanner & AppShell", () => {
  it("renders EmptyState with icon, description, and interactive action", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();

    render(
      <EmptyState
        icon={<span data-testid="empty-icon">!</span>}
        title="No members"
        description="Add one to begin."
        action={<Button onClick={onAction}>Add member</Button>}
      />
    );

    expect(screen.getByTestId("empty-icon")).toBeInTheDocument();
    expect(screen.getByText("No members")).toBeInTheDocument();
    expect(screen.getByText("Add one to begin.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add member" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("handles OfflineBanner online/offline, pendingCount, sync button, and browser network events", async () => {
    const user = userEvent.setup();
    const onSyncNow = vi.fn();

    const { rerender } = render(<OfflineBanner isOnline pendingCount={0} />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    rerender(<OfflineBanner isOnline pendingCount={2} onSyncNow={onSyncNow} />);
    expect(screen.getByRole("status")).toHaveTextContent("2 check-in(s) waiting to sync");

    await user.click(screen.getByRole("button", { name: /sync now/i }));
    expect(onSyncNow).toHaveBeenCalledTimes(1);

    rerender(<OfflineBanner isOnline pendingCount={2} isSyncing onSyncNow={onSyncNow} />);
    expect(screen.getByRole("button", { name: /syncing/i })).toBeDisabled();

    rerender(<OfflineBanner isOnline={false} pendingCount={0} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "You are offline. Check-ins stay saved on this phone."
    );
    expect(screen.queryByRole("button", { name: /sync/i })).not.toBeInTheDocument();

    rerender(<OfflineBanner isOnline={false} pendingCount={1} />);
    expect(screen.getByRole("status")).toHaveTextContent("Offline · 1 item(s) waiting to sync");

    // Browser event listener fallback when isOnline prop is omitted
    rerender(<OfflineBanner pendingCount={0} />);
    fireEvent(window, new Event("offline"));
    expect(screen.getByRole("status")).toHaveTextContent(
      "You are offline. Check-ins stay saved on this phone."
    );
    fireEvent(window, new Event("online"));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("renders AppShell header, offline banner, and bottom nav with 99+ badge cap", () => {
    render(
      <MemoryRouter>
        <AppShell
          title="Fusion Fitness"
          subtitle="Gym Manager"
          headerAction={<Button size="sm">Sign out</Button>}
          offlineBannerProps={{ isOnline: true, pendingCount: 4 }}
          navItems={[
            { to: "/", label: "Home", icon: <span>H</span>, badge: 3, end: true },
            { to: "/queue", label: "Queue", icon: <span>Q</span>, badge: 120 },
          ]}
        >
          <div>Shell body</div>
        </AppShell>
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: "Fusion Fitness" })).toBeInTheDocument();
    expect(screen.getByText("Gym Manager")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("4 check-in(s) waiting to sync");
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("99+")).toBeInTheDocument();
    expect(screen.getByText("Shell body")).toBeInTheDocument();
  });
});
