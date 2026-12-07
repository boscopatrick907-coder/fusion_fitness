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
import { registerSW } from "virtual:pwa-register";

import { wakeServerApi } from "./api/auth.js";
import { initInstallPrompt } from "./pwa/install.js";
import { initTheme } from "./theme/theme.js";
import { reportError } from "./utils/errorReporting.js";

initTheme();
initInstallPrompt();

// Wake the server as soon as the app opens (it sleeps when nobody uses it), so
// it is ready by the time the person has typed their phone number and PIN.
wakeServerApi();

// A new version on the server: the phone downloads it in the background and
// the page reloads once to show it (otherwise the old copy stays until the app
// is fully closed). Phones that stay open all day also check every 30 minutes.
// Offline check-ins are kept in the phone's database, so a reload loses nothing.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    setInterval(() => {
      if (navigator.onLine) registration.update().catch(() => {});
    }, 30 * 60 * 1000);
  },
});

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
