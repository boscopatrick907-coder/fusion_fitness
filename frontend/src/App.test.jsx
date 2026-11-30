import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "./App.jsx";
import { ApiError, apiRequest } from "./api/client.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("App", () => {
  it("renders the Fusion Fitness starter shell", () => {
    const testQueryClient = new QueryClient();
    render(
      <QueryClientProvider client={testQueryClient}>
        <MemoryRouter>
          <App />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByRole("heading", { name: /fusion fitness/i })).toBeInTheDocument();
  });
});

describe("apiRequest", () => {
  it("parses backend {code, message, details} errors and triggers onUnauthorized on 401", async () => {
    const onUnauthorized = vi.fn();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          code: "invalid_credentials",
          message: "Wrong phone number or PIN.",
          details: {},
        }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    );

    await expect(
      apiRequest("/auth/me", { token: "bad-token", onUnauthorized })
    ).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
      code: "invalid_credentials",
      message: "Wrong phone number or PIN.",
    });

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(new ApiError(400, "x", "y")).toBeInstanceOf(Error);
  });
});
