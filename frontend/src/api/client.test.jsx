import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import OfflineBanner from "../components/OfflineBanner.jsx";
import {
  REQUEST_TIMEOUT_MS,
  SLOW_REQUEST_THRESHOLD_MS,
  apiRequest,
} from "./client.js";
import { useServerStatusStore } from "./serverStatusStore.js";

function createAbortableFetchMock(delayMs, payload = { ok: true }) {
  return vi.fn((_url, init = {}) => {
    return new Promise((resolve, reject) => {
      const timerId = setTimeout(() => {
        resolve(
          new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }, delayMs);

      if (init.signal) {
        if (init.signal.aborted) {
          clearTimeout(timerId);
          reject(new DOMException("Aborted", "AbortError"));
          return;
        }
        init.signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timerId);
            reject(new DOMException("Aborted", "AbortError"));
          },
          { once: true }
        );
      }
    });
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  act(() => {
    useServerStatusStore.getState().resetServerStatus();
  });
});

describe("apiRequest slow wake-up and timeout handling", () => {
  it("shows the calm waking banner after 8s and clears it when the slow response resolves", async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, "fetch").mockImplementation(
      createAbortableFetchMock(12000, { status: "ok" })
    );

    render(<OfflineBanner isOnline pendingCount={0} />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    const requestPromise = apiRequest("/members");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SLOW_REQUEST_THRESHOLD_MS - 100);
    });
    expect(useServerStatusStore.getState().isWaking).toBe(false);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(useServerStatusStore.getState().isWaking).toBe(true);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Starting the server, this can take up to a minute…"
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    const result = await requestPromise;
    expect(result).toEqual({ status: "ok" });
    expect(useServerStatusStore.getState().isWaking).toBe(false);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("aborts after 90s with a friendly server_unreachable error and clears waking state", async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, "fetch").mockImplementation(
      createAbortableFetchMock(REQUEST_TIMEOUT_MS + 10000)
    );

    const requestPromise = apiRequest("/reports/dashboard");
    const assertion = expect(requestPromise).rejects.toMatchObject({
      code: "server_unreachable",
      message: "Server not reachable, try again.",
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 50);
    });

    await assertion;
    expect(useServerStatusStore.getState().isWaking).toBe(false);
  });

  it("never triggers waking banner for fast responses (< 8s)", async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, "fetch").mockImplementation(
      createAbortableFetchMock(500, { count: 0 })
    );

    const requestPromise = apiRequest("/services");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });

    expect(await requestPromise).toEqual({ count: 0 });
    expect(useServerStatusStore.getState().isWaking).toBe(false);
  });

  it("ignores slow threshold when trackWakeUp is false (e.g. background check-in sync)", async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, "fetch").mockImplementation(
      createAbortableFetchMock(12000, { results: [] })
    );

    const requestPromise = apiRequest("/checkins/sync", {
      method: "POST",
      body: { items: [] },
      trackWakeUp: false,
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SLOW_REQUEST_THRESHOLD_MS + 500);
    });
    expect(useServerStatusStore.getState().isWaking).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(await requestPromise).toEqual({ results: [] });
    expect(useServerStatusStore.getState().isWaking).toBe(false);
  });
});
