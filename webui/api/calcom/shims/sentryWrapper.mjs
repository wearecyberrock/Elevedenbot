// A stand-in for Cal.com's packages/lib/sentryWrapper.ts (components/calcom/packages/lib/sentryWrapper.ts), copy-first
// 2026-11-17. The original reports to Sentry when NEXT_PUBLIC_SENTRY_DSN and SENTRY_TRACES_SAMPLE_RATE are set, and
// otherwise hands back the function unchanged. Assimilis has no Sentry, so this is that second branch, as written there:
// the same name check, then the function itself. (Importing the original would pull in @sentry/nextjs.)
export function withReporting(func, name) {
  if (!name?.trim()) {
    throw new Error("withReporting requires a non-empty name parameter");
  }
  return func;
}
