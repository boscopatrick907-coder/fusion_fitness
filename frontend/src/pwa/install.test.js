import { afterEach, describe, expect, it, vi } from "vitest";

import { useInstallStore } from "./install.js";

function fakeInstallEvent(outcome = "accepted") {
  return { prompt: vi.fn(), userChoice: Promise.resolve({ outcome }) };
}

describe("install prompt", () => {
  afterEach(() => {
    useInstallStore.setState({ deferred: null, installed: false, snoozed: false });
    localStorage.clear();
  });

  it("offers Android installation once Chrome says the app can be installed", async () => {
    const event = fakeInstallEvent();
    useInstallStore.setState({ deferred: event });
    expect(useInstallStore.getState().mode()).toBe("android");
    await expect(useInstallStore.getState().install()).resolves.toBe(true);
    expect(event.prompt).toHaveBeenCalled();
  });

  it("shows nothing once installed", () => {
    useInstallStore.setState({ deferred: fakeInstallEvent(), installed: true });
    expect(useInstallStore.getState().mode()).toBeNull();
  });

  it("'Later' hides it and remembers it for a few days", () => {
    useInstallStore.setState({ deferred: fakeInstallEvent() });
    useInstallStore.getState().snooze();
    expect(useInstallStore.getState().mode()).toBeNull();
    expect(Number(localStorage.getItem("ff.installSnoozedUntil"))).toBeGreaterThan(Date.now());
  });
});
