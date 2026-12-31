import path from "path"
import { fileURLToPath } from "url"
import { loadEnv } from "vite"

const EXTENSION_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
)

/**
 * Same files as the production build (.env, .env.production, *.local), plus
 * process.env. vite-node copies the env files of its own mode into process.env,
 * which wins here and in the build, so package.json runs the scripts that call
 * this with `--mode production`. Otherwise .env.development would leak into the
 * release.
 */
export function loadProductionEnv(): Record<string, string> {
  return loadEnv("production", EXTENSION_DIR, "")
}
