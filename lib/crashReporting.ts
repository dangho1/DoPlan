import * as Sentry from "@sentry/react-native";
import Constants from "expo-constants";

/**
 * Crash reporting.
 *
 * Sentry is only enabled when `EXPO_PUBLIC_SENTRY_DSN` is present, so local
 * development and builds without a Sentry project stay completely offline.
 * See `.env.example` for how to set the DSN and `docs/RUNBOOK.md` for creating
 * the project.
 *
 * `initCrashReporting` is called once from the root layout. It installs
 * Sentry's global handlers, which capture uncaught JS errors, unhandled promise
 * rejections and native crashes. React render errors go through the route
 * `ErrorBoundary`, which calls `reportError`.
 */

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
const appEnv =
  process.env.EXPO_PUBLIC_APP_ENV ?? (__DEV__ ? "development" : "production");

let initialised = false;

/** Strip e-mail addresses from anything we send off-device. */
function scrubEmails(value: unknown): unknown {
  if (typeof value === "string") {
    return value.replace(
      /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
      "[email]",
    );
  }
  if (Array.isArray(value)) return value.map(scrubEmails);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
        key,
        scrubEmails(entry),
      ]),
    );
  }
  return value;
}

export function initCrashReporting(): void {
  if (initialised) return;
  initialised = true;

  Sentry.init({
    dsn,
    enabled: Boolean(dsn),
    environment: appEnv,
    release: Constants.expoConfig?.version,
    // No performance tracing yet (DOP-121); crashes are the priority.
    tracesSampleRate: 0,
    enableAutoSessionTracking: true,
    sendDefaultPii: false,
    beforeSend(event) {
      if (event.exception?.values) {
        event.exception.values = event.exception.values.map((exception) => ({
          ...exception,
          value: scrubEmails(exception.value) as string,
        }));
      }
      if (event.breadcrumbs) {
        event.breadcrumbs = scrubEmails(event.breadcrumbs) as typeof event.breadcrumbs;
      }
      return event;
    },
  });
}

/**
 * Report a caught error. Safe to call when Sentry is disabled: it still logs to
 * the console so a local crash is never silent.
 */
export function reportError(
  error: unknown,
  context?: Record<string, unknown>,
): void {
  console.error("[crash]", error, context ?? {});
  if (!dsn) return;

  const normalised =
    error instanceof Error ? error : new Error(String(error ?? "Unknown error"));

  Sentry.withScope((scope) => {
    if (context) scope.setContext("details", scrubEmails(context) as Record<string, unknown>);
    Sentry.captureException(normalised);
  });
}

/** Attach the signed-in user (id only — never the e-mail) to later reports. */
export function setCrashReportingUser(user: { id: string } | null): void {
  if (!dsn) return;
  Sentry.setUser(user ? { id: user.id } : null);
}
