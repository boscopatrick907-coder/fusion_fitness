import "@testing-library/jest-dom/vitest";
import "fake-indexeddb/auto";
import { configure } from "@testing-library/react";
import { afterAll, afterEach, beforeAll } from "vitest";

configure({ asyncUtilTimeout: 8000 });

import { useServerStatusStore } from "../api/serverStatusStore.js";
import { server } from "../mocks/server.js";

beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
});

afterEach(() => {
  server.resetHandlers();
  useServerStatusStore.getState().resetServerStatus();
});

afterAll(() => {
  server.close();
});
