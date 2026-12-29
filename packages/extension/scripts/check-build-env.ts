#!/usr/bin/env vite-node
/**
 * Fails when env the release build needs is missing (see buildEnv.ts).
 * Prints only the names of the missing variables, never their values.
 *
 * Usage: yarn workspace @selection-command/extension check:build-env
 * (package.json runs it with `--mode production`; see productionEnv.ts).
 */
import { findMissingBuildEnv } from "./buildEnv"
import { loadProductionEnv } from "./productionEnv"

const missing = findMissingBuildEnv(loadProductionEnv())
if (missing.length > 0) {
  console.error(
    `✖ Env for the release build is missing: ${missing.join(", ")}.`,
  )
  process.exit(1)
}
console.log("✔ Env for the release build is set.")
