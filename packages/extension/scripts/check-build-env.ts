#!/usr/bin/env vite-node
/**
 * Fails when env the release build needs is missing (see buildEnv.ts).
 * Prints only the names of the missing variables, never their values.
 *
 * Usage: yarn check:build-env
 *
 * Reads the same files as the production build (.env, .env.production,
 * *.local) and process.env, like publish-store.ts. package.json runs it with
 * `--mode production`, so .env.development is not read.
 */
import path from "path"
import { fileURLToPath } from "url"
import { loadEnv } from "vite"
import { BUILD_ENV_KEYS, findMissingBuildEnv } from "./buildEnv"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const EXTENSION_DIR = path.resolve(__dirname, "..")

const missing = findMissingBuildEnv(loadEnv("production", EXTENSION_DIR, ""))
if (missing.length > 0) {
  console.error(
    `✖ Env for the release build is missing: ${missing.join(", ")}.`,
  )
  process.exit(1)
}
console.log(`✔ Env for the release build is set: ${BUILD_ENV_KEYS.join(", ")}.`)
