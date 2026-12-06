import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg"],
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,ico,webmanifest,woff2}"],
        // API calls always go to the server (through Vercel), never to the cached app page.
        navigateFallbackDenylist: [/^\/api\//],
      },
      manifest: {
        name: "Fusion Fitness",
        short_name: "Fusion",
        description: "Gym Manager for Fusion Fitness",
        theme_color: "#141414",
        background_color: "#F8F7F5",
        display: "standalone",
        icons: [
          {
            src: "icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any maskable",
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    // Forward /api/* requests to Django in local development.
    proxy: {
      "/api": "http://localhost:8000",
    },
  },
  build: {
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules") && id.includes("dexie")) {
            return "offline-vendor";
          }
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: "./src/test/setup.js",
    globals: true,
    testTimeout: 15000,
    // Tests read the English copy; the app itself defaults to French.
    env: { VITE_DEFAULT_LOCALE: "en" },
  },
});
