import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App.jsx";
import { queryClient } from "./api/queryClient.js";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import "@fontsource/big-shoulders-display/latin-700";
import "@fontsource/big-shoulders-display/latin-800";
import "@fontsource/schibsted-grotesk/latin-400";
import "@fontsource/schibsted-grotesk/latin-600";
import "@fontsource/schibsted-grotesk/latin-700";

import "./styles/tokens.css";
import "./styles/base.css";
import { reportError } from "./utils/errorReporting.js";

if (typeof window !== "undefined") {
  window.addEventListener("unhandledrejection", (event) => {
    reportError(event.reason, { source: "unhandledrejection" });
  });
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>
);
