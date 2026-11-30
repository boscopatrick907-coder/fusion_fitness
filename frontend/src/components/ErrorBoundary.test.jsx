import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import ErrorBoundary from "./ErrorBoundary.jsx";

function Bomb({ shouldThrow = true }) {
  if (shouldThrow) {
    throw new Error("Simulated render crash");
  }
  return <div>Recovered content</div>;
}

describe("ErrorBoundary", () => {
  it("renders children normally when no error occurs", () => {
    render(
      <ErrorBoundary>
        <div>Healthy app</div>
      </ErrorBoundary>
    );

    expect(screen.getByText("Healthy app")).toBeInTheDocument();
  });

  it("catches render errors, calls onError, and recovers on Try again", async () => {
    const user = userEvent.setup();
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onError = vi.fn();

    let throwFlag = true;
    function FlakyChild() {
      return <Bomb shouldThrow={throwFlag} />;
    }

    render(
      <ErrorBoundary onError={onError}>
        <FlakyChild />
      </ErrorBoundary>
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(
      screen.getByText(/your offline check-ins are still safe on this phone/i)
    ).toBeInTheDocument();
    expect(onError).toHaveBeenCalledTimes(1);

    throwFlag = false;
    await user.click(screen.getByRole("button", { name: /try again/i }));

    expect(screen.getByText("Recovered content")).toBeInTheDocument();
    consoleSpy.mockRestore();
  });

  it("invokes onReload when clicking Reload app", async () => {
    const user = userEvent.setup();
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onReload = vi.fn();

    render(
      <ErrorBoundary onReload={onReload}>
        <Bomb />
      </ErrorBoundary>
    );

    await user.click(screen.getByRole("button", { name: /reload app/i }));
    expect(onReload).toHaveBeenCalledTimes(1);
    consoleSpy.mockRestore();
  });
});
