import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/literata";
import "@fontsource-variable/inter";
import "./styles.css";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Offline support: cache the app shell and every chapter read (service worker from vite-plugin-pwa).
if ("serviceWorker" in navigator && import.meta.env.PROD && import.meta.env.VITE_BUNDLE_ONLY !== "1") {
  import("virtual:pwa-register").then(({ registerSW }) => registerSW({ immediate: true })).catch(() => {});
}
