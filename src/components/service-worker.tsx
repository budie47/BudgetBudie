"use client";

import { useEffect } from "react";

/** Registers the service worker, which browsers only allow over HTTPS or on localhost. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator) || !window.isSecureContext) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Installing to the home screen still works without it.
    });
  }, []);
  return null;
}
