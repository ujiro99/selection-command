/**
 * Env the release build needs. Without them, the package would lack analytics,
 * Sentry or the fixed extension key.
 *
 * Checked before the release build in .github/workflows/release.yml (via
 * check-build-env.ts) and in `yarn release:store` (publish-store.ts). The local
 * `yarn build` does not require them, so vite.config.ts does not check them.
 */
export const BUILD_ENV_KEYS = [
  "EXTENSION_KEY",
  "VITE_MEASUREMENT_ID",
  "VITE_API_SECRET",
  "VITE_SENTRY_DSN",
] as const

export type BuildEnvKey = (typeof BUILD_ENV_KEYS)[number]

/** The names of the build env that are unset or empty. Never the values. */
export function findMissingBuildEnv(
  env: Record<string, string | undefined>,
): BuildEnvKey[] {
  return BUILD_ENV_KEYS.filter((key) => !env[key])
}
