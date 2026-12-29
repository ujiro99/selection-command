/**
 * Env the release build needs. Without them, the package would lack analytics,
 * Sentry (or its source maps) or the fixed extension key.
 *
 * Checked before the release build in .github/workflows/release.yml (via
 * check-build-env.ts) and in `yarn release:store` (publish-store.ts). The local
 * `yarn build` does not require them, so vite.config.ts does not check them.
 * When the release build takes a new secret, add it here too.
 */
export const BUILD_ENV_KEYS = [
  "EXTENSION_KEY",
  "VITE_MEASUREMENT_ID",
  "VITE_API_SECRET",
  "VITE_SENTRY_DSN",
  // Uploads the source maps to Sentry; without it, stack traces are unreadable.
  "SENTRY_AUTH_TOKEN",
] as const

type BuildEnvKey = (typeof BUILD_ENV_KEYS)[number]

/**
 * The names of the build env that are unset, empty or only whitespace.
 * Never the values.
 */
export function findMissingBuildEnv(
  env: Record<string, string | undefined>,
): BuildEnvKey[] {
  return BUILD_ENV_KEYS.filter((key) => !env[key]?.trim())
}
