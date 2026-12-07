import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg", "apple-touch-icon.png"],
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
        // PNG icons: Android needs 192 and 512 px to offer installation;
        // the maskable one keeps "Ff" inside the safe zone of round icons.
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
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
