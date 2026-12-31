#!/usr/bin/env vite-node
/**
 * Uploads the extension ZIP to the Chrome Web Store and submits it for review.
 * After the review is approved, the store publishes it (or stages it with
 * --staged). Uses the Chrome Web Store API v2.
 *
 * Setup and credentials: docs/design/chrome-web-store-publish.md
 *
 * Credentials are read from the environment, or from
 * packages/extension/.env (git-ignored):
 *   CWS_PUBLISHER_ID, CWS_EXTENSION_ID
 *   CWS_SERVICE_ACCOUNT_KEY_FILE (path to the service account JSON key)
 *
 * Usage:
 *   yarn publish:store [options]          upload build/*_<version>.zip and submit
 *   yarn publish:store --build [options]  build and zip first (= yarn release:store)
 *
 * Options:
 *   --check                    Only check credentials, store status and version
 *                              (with --build, the build env too; without it, the
 *                              ZIP if there is one). Uploads nothing.
 *   --build                    Run `yarn build` and `yarn zip` before uploading.
 *   --zip=<path>               ZIP to upload instead of build/*_<version>.zip.
 *   --upload-only              Upload without submitting for review.
 *   --staged                   Stage after approval instead of publishing.
 *   --deploy-percentage=<n>    Initial rollout percentage (0-100).
 *   --skip-review              Try to skip the review (fails if one is needed).
 *   --allow-missing-build-env  Build even if analytics/Sentry/key env is missing,
 *                              and accept a ZIP without the extension key.
 *   --yes                      Do not ask for confirmation.
 */
import fs from "fs"
import path from "path"
import readline from "readline/promises"
import { parseArgs } from "util"
import { spawnSync } from "child_process"
import { fileURLToPath } from "url"
import { loadEnv } from "vite"
import { createCwsClient, PUBLISH_TYPE } from "./chromeWebStore/api"
import {
  getAccessTokenByServiceAccount,
  parseServiceAccountKey,
} from "./chromeWebStore/auth"
import {
  assertCanUpload,
  summarizeStatus,
  uploadAndPublish,
} from "./chromeWebStore/publish"
import { assertKeyMatchesItem, assertPackage } from "./chromeWebStore/zip"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const EXTENSION_DIR = path.resolve(__dirname, "..")
const BUILD_DIR = path.join(EXTENSION_DIR, "build")

/**
 * Env the release build needs (see .github/workflows/release.yml). Without
 * them, the published package would lack analytics, Sentry or the fixed key.
 */
const BUILD_ENV_KEYS = [
  "EXTENSION_KEY",
  "VITE_MEASUREMENT_ID",
  "VITE_API_SECRET",
  "VITE_SENTRY_DSN",
]

function fail(message: string): never {
  console.error(`\n✖ ${message}`)
  process.exit(1)
}

function parseCliArgs(argv: string[]) {
  // Unknown options throw, and main() reports them.
  const { values } = parseArgs({
    // yarn passes "--" before the options; it is not an option itself.
    args: argv.filter((arg) => arg !== "--"),
    strict: true,
    options: {
      check: { type: "boolean", default: false },
      build: { type: "boolean", default: false },
      zip: { type: "string" },
      "upload-only": { type: "boolean", default: false },
      staged: { type: "boolean", default: false },
      "deploy-percentage": { type: "string" },
      "skip-review": { type: "boolean", default: false },
      "allow-missing-build-env": { type: "boolean", default: false },
      yes: { type: "boolean", default: false },
    },
  })

  let deployPercentage: number | undefined
  if (values["deploy-percentage"] != null) {
    const raw = values["deploy-percentage"].trim()
    // Number("") is 0, so an empty value must not become a 0% rollout.
    deployPercentage = raw === "" ? NaN : Number(raw)
    if (
      !Number.isInteger(deployPercentage) ||
      deployPercentage < 0 ||
      deployPercentage > 100
    ) {
      fail("--deploy-percentage needs an integer from 0 to 100.")
    }
  }
  if (values.build && values.zip) {
    fail("--build and --zip cannot be used together.")
  }
  return {
    check: values.check,
    build: values.build,
    // yarn runs the script in packages/extension; INIT_CWD is where the user
    // ran yarn, so a relative --zip works from the repository root too.
    zip: values.zip
      ? path.resolve(process.env.INIT_CWD ?? process.cwd(), values.zip)
      : undefined,
    uploadOnly: values["upload-only"],
    staged: values.staged,
    deployPercentage,
    skipReview: values["skip-review"],
    allowMissingBuildEnv: values["allow-missing-build-env"],
    yes: values.yes,
  }
}

type Args = ReturnType<typeof parseCliArgs>

function readJson(file: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(file, "utf-8"))
}

/** The version in manifest.json, which must match package.json. */
function readLocalVersion(): string {
  const manifestVersion = readJson(path.join(EXTENSION_DIR, "manifest.json"))
    .version as string
  const packageVersion = readJson(path.join(EXTENSION_DIR, "package.json"))
    .version as string
  if (manifestVersion !== packageVersion) {
    fail(
      `Versions differ: manifest.json ${manifestVersion}, package.json ${packageVersion}.`,
    )
  }
  return manifestVersion
}

/**
 * build/*_<version>.zip, as written by `yarn zip` (npm-build-zip), or
 * undefined when there is none.
 */
function findZip(version: string): string | undefined {
  const suffix = `_${version}.zip`
  const files = fs.existsSync(BUILD_DIR)
    ? fs.readdirSync(BUILD_DIR).filter((f) => f.endsWith(suffix))
    : []
  if (files.length === 0) return undefined
  if (files.length > 1) {
    fail(`Several ZIPs for ${version} in ${BUILD_DIR}. Pick one with --zip.`)
  }
  return path.join(BUILD_DIR, files[0])
}

/** Finds and reads the ZIP, and checks that it is the package to upload. */
function readZip(args: Args, version: string, itemId: string): Buffer {
  const zipPath = args.zip ?? findZip(version)
  if (!zipPath) {
    fail(
      `No ZIP for version ${version} in ${BUILD_DIR}. ` +
        "Run with --build, or download the ZIP of the GitHub Release.",
    )
  }
  console.log(`\nZIP: ${zipPath}`)
  if (!fs.existsSync(zipPath)) {
    fail(`ZIP not found: ${zipPath}`)
  }
  const zip = fs.readFileSync(zipPath)
  assertPackage(zip, version, itemId, {
    allowMissingKey: args.allowMissingBuildEnv,
  })
  return zip
}

/**
 * Same files as the production build (.env, .env.production, *.local), plus
 * process.env. vite-node copies the env files of its own mode into process.env,
 * which wins here and in the build, so package.json runs this script with
 * `--mode production`. Otherwise .env.development would leak into the release.
 */
function loadProductionEnv(): Record<string, string> {
  return loadEnv("production", EXTENSION_DIR, "")
}

function checkBuildEnv(
  env: Record<string, string>,
  allowMissing: boolean,
): void {
  const missing = BUILD_ENV_KEYS.filter((key) => !env[key])
  if (missing.length > 0) {
    const message = `Env for the release build is missing: ${missing.join(", ")}.`
    if (!allowMissing) {
      fail(
        `${message} Set them as in the release workflow, or pass --allow-missing-build-env.`,
      )
    }
    console.warn(`⚠ ${message}`)
  }
  if (
    process.env.UPLOAD_SOURCEMAP_TO_SENTRY !== "true" ||
    !process.env.SENTRY_AUTH_TOKEN
  ) {
    console.warn(
      "⚠ Source maps are not uploaded to Sentry. Set UPLOAD_SOURCEMAP_TO_SENTRY=true and SENTRY_AUTH_TOKEN to upload them.",
    )
  }
}

async function getAccessToken(env: Record<string, string>): Promise<string> {
  if (!env.CWS_SERVICE_ACCOUNT_KEY_FILE) {
    fail("No credentials. Set CWS_SERVICE_ACCOUNT_KEY_FILE.")
  }
  const keyFile = path.resolve(EXTENSION_DIR, env.CWS_SERVICE_ACCOUNT_KEY_FILE)
  if (!fs.existsSync(keyFile)) {
    fail(`CWS_SERVICE_ACCOUNT_KEY_FILE not found: ${keyFile}`)
  }
  const key = parseServiceAccountKey(fs.readFileSync(keyFile, "utf-8"))
  return getAccessTokenByServiceAccount(key)
}

async function confirm(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) {
    fail("Not a terminal, so the confirmation cannot be asked. Pass --yes.")
  }
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  const answer = await rl.question(`${question} [y/N] `)
  rl.close()
  return /^y(es)?$/i.test(answer.trim())
}

function run(command: string, args: string[]): void {
  console.log(`\n$ ${command} ${args.join(" ")}`)
  const result = spawnSync(command, args, {
    cwd: EXTENSION_DIR,
    stdio: "inherit",
    // vite-node sets NODE_ENV to "development" when it is unset. Inheriting it
    // would put the development build of React into the package.
    env: { ...process.env, NODE_ENV: "production" },
  })
  if (result.status !== 0) {
    fail(`\`${command} ${args.join(" ")}\` failed.`)
  }
}

function describeSubmission(args: Args): string {
  if (args.uploadOnly) return "upload it (not submitted for review)"
  const after = args.staged
    ? "staged after approval"
    : "published automatically after approval"
  const rollout =
    args.deployPercentage != null ? `, ${args.deployPercentage}% rollout` : ""
  const review = args.skipReview ? ", trying to skip the review" : ""
  return `upload it and submit it for review (${after}${rollout}${review})`
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2))
  const env = loadProductionEnv()
  const publisherId = env.CWS_PUBLISHER_ID
  const itemId = env.CWS_EXTENSION_ID
  if (!publisherId || !itemId) {
    fail("Set CWS_PUBLISHER_ID and CWS_EXTENSION_ID.")
  }

  const version = readLocalVersion()
  // Check the build env, the credentials, the store and the ZIP before spending
  // time on a build or the confirmation.
  if (args.build) {
    checkBuildEnv(env, args.allowMissingBuildEnv)
    if (env.EXTENSION_KEY) {
      assertKeyMatchesItem(env.EXTENSION_KEY, itemId)
    }
  }
  const createClient = async () =>
    createCwsClient({
      accessToken: await getAccessToken(env),
      publisherId,
      itemId,
    })
  const status = await (await createClient()).fetchStatus()
  const summary = summarizeStatus(status)
  console.log(`Item: ${itemId}`)
  console.log(
    `  published: ${summary.publishedVersion ?? "-"} (${summary.publishedState ?? "-"})`,
  )
  console.log(
    `  submitted: ${summary.submittedVersion ?? "-"} (${summary.submittedState ?? "-"})`,
  )
  if (status.warned) {
    console.warn(
      "⚠ The item has a policy warning. See the developer dashboard.",
    )
  }
  console.log(`Local version: ${version}`)
  assertCanUpload(status, version)

  if (args.check && !args.build && !args.zip && !findZip(version)) {
    console.warn(
      `⚠ No ZIP for version ${version} in ${BUILD_DIR}, so the package was not checked.`,
    )
  } else if (!args.build) {
    readZip(args, version, itemId)
  }

  if (args.check) {
    console.log("\n✔ Check passed. Nothing was uploaded.")
    return
  }

  if (
    !args.yes &&
    !(await confirm(
      `\n${args.build ? "Build" : "Take"} version ${version} and ${describeSubmission(args)}?`,
    ))
  ) {
    console.log("Cancelled.")
    return
  }

  if (args.build) {
    run("yarn", ["build"])
    fs.mkdirSync(BUILD_DIR, { recursive: true })
    run("yarn", ["zip"])
  }

  // Read again: with --build the ZIP is new, and without it the file may have
  // changed while the confirmation waited.
  const zip = readZip(args, version, itemId)

  const submission = await uploadAndPublish({
    // A new token, since the build and the confirmation can take long.
    client: await createClient(),
    zip,
    localVersion: version,
    uploadOnly: args.uploadOnly,
    publishOptions: {
      publishType: args.staged ? PUBLISH_TYPE.STAGED : PUBLISH_TYPE.DEFAULT,
      deployPercentage: args.deployPercentage,
      skipReview: args.skipReview,
    },
    log: console.log,
  })

  if (submission) {
    console.log(
      `\n✔ Submitted version ${version}. State: ${submission.state ?? "unknown"}`,
    )
  } else {
    console.log(`\n✔ Uploaded version ${version}. Not submitted for review.`)
  }
}

main().catch((e: unknown) => {
  fail(e instanceof Error ? e.message : String(e))
})
