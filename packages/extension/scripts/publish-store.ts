#!/usr/bin/env vite-node
/**
 * Uploads the extension ZIP to the Chrome Web Store and submits it for review.
 * After the review is approved, the store publishes it (or stages it with
 * --staged). Uses the Chrome Web Store API v2.
 *
 * Setup and credentials: docs/design/chrome-web-store-publish.md
 *
 * Credentials are read from the environment, or from
 * packages/extension/.env.production.local (git-ignored):
 *   CWS_PUBLISHER_ID, CWS_EXTENSION_ID   (required)
 *   and one of:
 *   - CWS_CLIENT_ID, CWS_CLIENT_SECRET, CWS_REFRESH_TOKEN
 *   - CWS_SERVICE_ACCOUNT_KEY_FILE (path to the JSON key)
 *   - CWS_ACCESS_TOKEN (e.g. from `gcloud auth print-access-token`)
 *
 * Usage:
 *   yarn publish:store [options]          upload build/*_<version>.zip and submit
 *   yarn publish:store --build [options]  build and zip first (= yarn release:store)
 *
 * Options:
 *   --check                    Only check credentials, store status and version
 *                              (with --build, the build env too). Uploads nothing.
 *   --build                    Run `yarn build` and `yarn zip` before uploading.
 *   --zip=<path>               ZIP to upload instead of build/*_<version>.zip.
 *   --upload-only              Upload without submitting for review.
 *   --staged                   Stage after approval instead of publishing.
 *   --deploy-percentage=<n>    Initial rollout percentage (0-100).
 *   --skip-review              Try to skip the review (fails if one is needed).
 *   --allow-missing-build-env  Build even if analytics/Sentry/key env is missing.
 *   --yes                      Do not ask for confirmation.
 */
import fs from "fs"
import path from "path"
import readline from "readline/promises"
import { parseArgs } from "util"
import { spawnSync } from "child_process"
import { inflateRawSync } from "zlib"
import { fileURLToPath } from "url"
import { loadEnv } from "vite"
import { createCwsClient, PUBLISH_TYPE } from "@/services/chromeWebStore/api"
import {
  getAccessTokenByRefreshToken,
  getAccessTokenByServiceAccount,
  parseServiceAccountKey,
} from "@/services/chromeWebStore/auth"
import {
  assertCanUpload,
  summarizeStatus,
  uploadAndPublish,
} from "@/services/chromeWebStore/publish"
import {
  extensionIdFromKey,
  readPackageManifest,
} from "@/services/chromeWebStore/zip"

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

/** build/*_<version>.zip, as written by `yarn zip` (npm-build-zip). */
function findZip(version: string): string {
  const suffix = `_${version}.zip`
  const files = fs.existsSync(BUILD_DIR)
    ? fs.readdirSync(BUILD_DIR).filter((f) => f.endsWith(suffix))
    : []
  if (files.length === 0) {
    fail(
      `No ZIP for version ${version} in ${BUILD_DIR}. ` +
        "Run with --build, or `yarn build && yarn zip` first.",
    )
  }
  if (files.length > 1) {
    fail(`Several ZIPs for ${version} in ${BUILD_DIR}. Pick one with --zip.`)
  }
  return path.join(BUILD_DIR, files[0])
}

/**
 * Reads the ZIP and checks its manifest.json: the version must be the local
 * one, and a "key" must give the extension ID of the store item.
 */
async function readZip(
  zipPath: string,
  version: string,
  itemId: string,
): Promise<Buffer> {
  if (!fs.existsSync(zipPath)) {
    fail(`ZIP not found: ${zipPath}`)
  }
  const zip = fs.readFileSync(zipPath)
  const manifest = readPackageManifest(zip, inflateRawSync)
  if (manifest.version !== version) {
    fail(
      `The ZIP is version ${manifest.version}, but manifest.json here is ${version}: ${zipPath}`,
    )
  }
  if (manifest.key) {
    const keyId = await extensionIdFromKey(manifest.key)
    if (keyId !== itemId) {
      fail(
        `The key in the ZIP's manifest.json is for extension ${keyId}, not ${itemId}. ` +
          "Check EXTENSION_KEY and CWS_EXTENSION_ID.",
      )
    }
  }
  return zip
}

/**
 * Same files as the production build (.env, .env.production, *.local), plus
 * process.env.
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
      "⚠ Source maps are not uploaded to Sentry. Export UPLOAD_SOURCEMAP_TO_SENTRY=true and SENTRY_AUTH_TOKEN to upload them.",
    )
  }
}

async function getAccessToken(env: Record<string, string>): Promise<string> {
  if (env.CWS_ACCESS_TOKEN) {
    return env.CWS_ACCESS_TOKEN
  }
  if (env.CWS_SERVICE_ACCOUNT_KEY_FILE) {
    const keyFile = path.resolve(
      EXTENSION_DIR,
      env.CWS_SERVICE_ACCOUNT_KEY_FILE,
    )
    if (!fs.existsSync(keyFile)) {
      fail(`CWS_SERVICE_ACCOUNT_KEY_FILE not found: ${keyFile}`)
    }
    const key = parseServiceAccountKey(fs.readFileSync(keyFile, "utf-8"))
    return getAccessTokenByServiceAccount(key)
  }
  if (env.CWS_CLIENT_ID && env.CWS_CLIENT_SECRET && env.CWS_REFRESH_TOKEN) {
    return getAccessTokenByRefreshToken({
      clientId: env.CWS_CLIENT_ID,
      clientSecret: env.CWS_CLIENT_SECRET,
      refreshToken: env.CWS_REFRESH_TOKEN,
    })
  }
  fail(
    "No credentials. Set CWS_CLIENT_ID, CWS_CLIENT_SECRET and CWS_REFRESH_TOKEN, " +
      "or CWS_SERVICE_ACCOUNT_KEY_FILE, or CWS_ACCESS_TOKEN.",
  )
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
  if (args.build) {
    checkBuildEnv(env, args.allowMissingBuildEnv)
  }

  // Check the ZIP, the credentials and the store before spending time on a
  // build or the confirmation.
  if (!args.build) {
    const zipPath = args.zip ?? findZip(version)
    await readZip(zipPath, version, itemId)
  } else if (
    env.EXTENSION_KEY &&
    (await extensionIdFromKey(env.EXTENSION_KEY)) !== itemId
  ) {
    fail("EXTENSION_KEY is not the key of CWS_EXTENSION_ID. Check both values.")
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

  if (args.check) {
    console.log("\n✔ Ready to upload.")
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
  const zipPath = args.zip ?? findZip(version)
  console.log(`\nZIP: ${zipPath}`)
  const zip = await readZip(zipPath, version, itemId)

  const result = await uploadAndPublish({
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

  if (result.publish) {
    console.log(
      `\n✔ Submitted version ${version}. State: ${result.publish.state ?? "unknown"}`,
    )
  } else {
    console.log(`\n✔ Uploaded version ${version}. Not submitted for review.`)
  }
}

main().catch((e: unknown) => {
  fail(e instanceof Error ? e.message : String(e))
})
