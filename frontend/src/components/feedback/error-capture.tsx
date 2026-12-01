"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { api, ApiError } from "@/lib/api";
import { BOUNDARY_ERROR_EVENT, isNoise, rememberError } from "@/lib/feedback";
import { APP_VERSION } from "@/lib/version";

/** At most this many automatic reports per page load, so a render loop cannot flood the server. */
const MAX_SENT = 5;

/**
 * Catches unhandled errors and promise rejections in the browser: keeps the last few for the report form and,
 * for signed-in users, sends each distinct one to the server (grouped there into one row with a counter).
 */
export function ErrorCapture() {
  const { me } = useAuth();
  const signedIn = useRef(false);
  const sent = useRef(new Set<string>());

  useEffect(() => {
    signedIn.current = !!me;
  }, [me]);

  useEffect(() => {
    const report = (message: string, stack: string | null) => {
      if (!message || isNoise(message)) return;
      rememberError(message);
      const key = `${message}\n${stack?.split("\n")[1] ?? ""}`;
      if (!signedIn.current || sent.current.has(key) || sent.current.size >= MAX_SENT) return;
      sent.current.add(key);
      // Only the path: query strings can carry tokens.
      api("POST", "/api/client-errors", { message, stack, path: window.location.pathname, appVersion: APP_VERSION })
        .catch(() => undefined);
    };
    const onError = (e: ErrorEvent) =>
      report(e.message || String(e.error), e.error instanceof Error ? e.error.stack ?? null : null);
    const onRejection = (e: PromiseRejectionEvent) => {
      const reason: unknown = e.reason;
      // Failed API calls are handled (and shown) by the pages themselves.
      if (reason instanceof ApiError) return;
      report(reason instanceof Error ? `${reason.name}: ${reason.message}` : `Unhandled rejection: ${String(reason)}`,
        reason instanceof Error ? reason.stack ?? null : null);
    };
    // Errors caught by the page error boundary (app/error.tsx) arrive as this event.
    const onBoundary = (e: Event) => {
      const err: unknown = (e as CustomEvent).detail;
      if (err instanceof Error) report(`${err.name}: ${err.message}`, err.stack ?? null);
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener(BOUNDARY_ERROR_EVENT, onBoundary);
    return () => {
      window.removeEventListener(BOUNDARY_ERROR_EVENT, onBoundary);
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
