import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App.jsx";
import { queryClient } from "./api/queryClient.js";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
// Encre & Framboise type: Instrument Serif for money and names, Geist for the
// interface. Served with the app (no Google Fonts request), Latin only.
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "@fontsource-variable/geist/wght.css";

import "./styles/tokens.css";
import "./styles/base.css";
import { initTheme } from "./theme/theme.js";
import { reportError } from "./utils/errorReporting.js";

initTheme();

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
