import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  base: "./",
  plugins: [
    react(),
    VitePWA({
      disable: process.env.VITE_BUNDLE_ONLY === "1",
      registerType: "autoUpdate",
      injectRegister: false,
      includeAssets: ["icons/*.png", "icons/icon.svg"],
      manifest: {
        name: "Selah: Bible and study",
        short_name: "Selah",
        description: "A free Bible app: instant offline reading, and AI study that always shows the real verse text.",
        theme_color: "#f6f5f1",
        background_color: "#f6f5f1",
        display: "standalone",
        orientation: "portrait",
        start_url: "./",
        scope: "./",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
        shortcuts: [
          { name: "Read", url: "./?tab=read", icons: [{ src: "icons/icon-192.png", sizes: "192x192" }] },
          { name: "Ask", url: "./?tab=ask", icons: [{ src: "icons/icon-192.png", sizes: "192x192" }] },
        ],
      },
      workbox: {
        // The app shell is precached; Bible chapters and cross-references are cached as they're read.
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}", "bible/translations.json"],
        globIgnores: ["bible/*/*/**", "bible/*/all.json", "xref/**"],
        navigateFallback: "index.html",
        runtimeCaching: [
          {
            // Whole-Bible downloads from Me > Offline Bible: kept in their own cache so they're never evicted.
            urlPattern: ({ url }) => /\/bible\/[^/]+\/all\.json$/.test(url.pathname),
            handler: "CacheFirst",
            options: { cacheName: "bible-offline", cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: ({ url }) => /\/(bible|xref)\//.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "bible-text",
              expiration: { maxEntries: 6000 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  build: { target: "es2022", chunkSizeWarningLimit: 900 },
});
