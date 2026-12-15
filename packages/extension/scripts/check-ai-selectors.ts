#!/usr/bin/env vite-node
/**
 * Checks that the selectors in pages/public/data/ai-services.json still match
 * the live AI service pages.
 *
 * For each service:
 *   1. Open `url` and wait for any of `inputSelectors`.
 *   2. Check `submitSelectors` on the initial page, then type a dummy text
 *      (never submitted) and check them again, since the button often
 *      changes on input (e.g. voice mode button -> send button).
 *   3. Check `autoSubmitWhen` (when defined) on the initial page.
 *   4. Check `uploadingSelectors` (when defined) by attaching a dummy file
 *      (never submitted), observing the uploading state, and removing the
 *      attachment from the composer afterwards. When attaching is not
 *      possible (e.g. signed out), the group is skipped.
 *   5. When the input was not found, classify the page (ok / blocked /
 *      login_required) with Gemini from its text and screenshot, so that a
 *      challenge or login page is not reported as a broken selector.
 *      Set GEMINI_API_KEY to enable it; otherwise such pages are reported
 *      as "unclassified" (treated like blocked: no issue, only a failed run).
 *
 * `copySelectors` are not checked because they only appear after a response
 * has been generated, which requires actually sending a prompt.
 *
 * Outputs (under OUT_DIR):
 *   - result.json   : raw results
 *   - summary.md    : Markdown report
 *   - <id>.png      : screenshot of each page
 * When running on GitHub Actions, `broken` / `blocked` flags are also written
 * to $GITHUB_OUTPUT.
 *
 * Usage: yarn check:ai-selectors [--only=gemini,chatgpt] [--headless]
 */
import crypto from "crypto"
import fs from "fs"
import path from "path"
import zlib from "zlib"
import { fileURLToPath } from "url"
import { chromium, type Page } from "@playwright/test"
import {
  PAGE_STATE,
  SNAPSHOT_TEXT_LENGTH,
  takePageSnapshot,
} from "@/services/aiSelectorCheck/pageState"
import { classifyResult } from "@/services/aiSelectorCheck/geminiClassifier"
import {
  hasAnyMatch,
  matchEach,
} from "@/services/aiSelectorCheck/selectorMatch"
import {
  decideVerdict,
  toMarkdown,
  SELECTOR_KIND,
  VERDICT,
  type SelectorGroupResult,
  type ServiceCheckResult,
} from "@/services/aiSelectorCheck/result"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const AI_SERVICES_PATH = path.resolve(
  __dirname,
  "../../pages/public/data/ai-services.json",
)
const OUT_DIR = path.resolve(__dirname, "../selector-check-results")

/**
 * Services excluded from the CI check.
 * - claude: redirects to a login page when not signed in.
 * - perplexity: blocked by Cloudflare's Bot Protection.
 */
const EXCLUDED_SERVICE_IDS = ["claude", "perplexity"]

const NAVIGATION_TIMEOUT_MS = 30_000
const INPUT_TIMEOUT_MS = 15_000
const SUBMIT_TIMEOUT_MS = 5_000
/** Time for the page to react to the dummy text before matching again. */
const SETTLE_MS = 1_000
const DUMMY_TEXT = "selector check"
/** How long to watch for the uploading state after attaching the dummy file. */
const UPLOAD_OBSERVE_TIMEOUT_MS = 15_000
/** How long to wait for the upload to finish before removing the attachment. */
const UPLOAD_SETTLE_TIMEOUT_MS = 15_000

type AiServiceJson = {
  id: string
  name: string
  url: string
  inputSelectors?: string[]
  submitSelectors?: string[]
  autoSubmitWhen?: string[]
  uploadingSelectors?: string[]
}

const parseArgs = () => {
  const args = process.argv.slice(2)
  const only = args
    .find((a) => a.startsWith("--only="))
    ?.slice("--only=".length)
    .split(",")
  return { only, headless: args.includes("--headless") }
}

/** Wait until any selector of the list matches (see selectorMatch.ts). */
const waitForAny = async (
  page: Page,
  selectors: string[],
  timeout: number,
): Promise<boolean> => {
  if (selectors.length === 0) return false
  try {
    await page.waitForFunction(hasAnyMatch, selectors, {
      timeout,
      polling: 500,
    })
    return true
  } catch {
    return false
  }
}

const matchSelectors = (
  page: Page,
  selectors: string[],
): Promise<SelectorGroupResult["matches"]> =>
  page.evaluate(matchEach, selectors)

/** Wait until none of the selectors match anymore (upload finished). */
const waitForNone = async (
  page: Page,
  selectors: string[],
  timeout: number,
): Promise<void> => {
  if (selectors.length === 0) return
  await page
    .waitForFunction(
      (sels: string[]) =>
        // Match individually like the observation side: an invalid selector
        // must not make the whole wait succeed immediately.
        sels.every((sel) => {
          try {
            return document.querySelector(sel) == null
          } catch {
            return true
          }
        }),
      selectors,
      { timeout, polling: 200 },
    )
    .catch(() => {})
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

const crc32 = (buf: Buffer): number => {
  let crc = 0xffffffff
  for (const byte of buf)
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

const pngChunk = (type: string, data: Buffer): Buffer => {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, "ascii"), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

let dummyPngCache: Buffer | null = null

/**
 * A valid PNG of random noise (~3 MB). The size keeps the uploading state
 * observable long enough to match selectors against it; a tiny file would
 * finish uploading before the first poll. Generated once and reused.
 */
const makeDummyPng = (size = 1024): Buffer => {
  if (dummyPngCache) return dummyPngCache
  const raw = crypto.randomFillSync(Buffer.alloc(size * (size * 3 + 1)))
  for (let y = 0; y < size; y++) raw[y * (size * 3 + 1)] = 0 // filter: none
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // color type: RGB
  dummyPngCache = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 0 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ])
  return dummyPngCache
}

/**
 * Poll the page for the uploading selectors (self-contained for
 * page.evaluate). Stops shortly after the first match so that the other
 * selectors get a chance to appear too, or at the timeout.
 */
const observeUploadingMatches = (args: {
  selectors: string[]
  timeoutMs: number
}): Promise<SelectorGroupResult["matches"]> =>
  new Promise((resolve) => {
    const results = args.selectors.map((selector) => ({
      selector,
      found: false,
      invalid: false,
    }))
    const deadline = Date.now() + args.timeoutMs
    let firstFoundAt: number | null = null
    const tick = () => {
      for (const r of results) {
        if (r.found || r.invalid) continue
        try {
          if (document.querySelector(r.selector) != null) {
            r.found = true
            firstFoundAt ??= Date.now()
          }
        } catch {
          r.invalid = true
        }
      }
      const settled =
        firstFoundAt != null && Date.now() - firstFoundAt >= 500
      if (settled || Date.now() >= deadline) {
        resolve(
          results.map(({ selector, found, invalid }) =>
            invalid ? { selector, found, invalid } : { selector, found },
          ),
        )
      } else {
        setTimeout(tick, 50)
      }
    }
    tick()
  })

/**
 * Click a button whose aria-label matches one of the patterns
 * (self-contained for page.evaluate). The search is limited to the
 * composer container around the input element, so that unrelated buttons
 * elsewhere on the page (e.g. "Delete chat" in a sidebar) are never
 * clicked. When the composer cannot be located, nothing is clicked.
 */
const clickComposerButtonByLabel = (args: {
  inputSelectors: string[]
  patterns: string[]
}): boolean => {
  let input: Element | null = null
  for (const sel of args.inputSelectors) {
    try {
      input = document.querySelector(sel)
    } catch {
      input = null
    }
    if (input) break
  }
  if (!input) return false
  // The composer is the form around the input, or a few ancestors up when
  // there is no form.
  let root: Element = input
  for (let i = 0; i < 5 && root.parentElement; i++) {
    root = root.parentElement
    if (root.tagName === "FORM") break
  }
  const patterns = args.patterns.map((p) => new RegExp(p, "i"))
  const target = Array.from(root.querySelectorAll("button")).find(
    (button) => {
      const label = button.getAttribute("aria-label") ?? ""
      return patterns.some((pattern) => pattern.test(label))
    },
  )
  target?.click()
  return target != null
}

/**
 * Index of the first file input that accepts images, or -1
 * (self-contained for page.evaluate). Attaching to an input meant for
 * something else (documents, folders) would not exercise the uploading
 * state the selectors describe.
 */
const findImageFileInputIndex = (): number => {
  const inputs = Array.from(
    document.querySelectorAll<HTMLInputElement>('input[type="file"]'),
  )
  return inputs.findIndex((input) => {
    const accept = (input.getAttribute("accept") ?? "").toLowerCase()
    return (
      accept === "" ||
      accept.includes("image") ||
      accept.includes(".png") ||
      accept.includes("*/*")
    )
  })
}

/**
 * Check `uploadingSelectors` by attaching a dummy file. The attachment is
 * removed from the composer once the upload finishes and is never
 * submitted. When attaching is not possible (no file input, e.g. signed
 * out), the group is skipped instead of failing. Any unexpected error
 * also skips the group, so the input / submit results already collected
 * are not lost.
 */
const checkUploading = async (
  page: Page,
  selectors: string[],
  inputSelectors: string[],
): Promise<SelectorGroupResult> => {
  const skipped: SelectorGroupResult = {
    kind: SELECTOR_KIND.UPLOADING,
    matches: [],
    skipped: true,
  }
  try {
    const dummyFile = {
      name: "selector-check.png",
      mimeType: "image/png",
      buffer: makeDummyPng(),
    }
    const attachViaFileInput = async (): Promise<boolean> => {
      const index = await page.evaluate(findImageFileInputIndex)
      if (index < 0) return false
      await page
        .locator('input[type="file"]')
        .nth(index)
        .setInputFiles(dummyFile)
      return true
    }

    let attached = await attachViaFileInput()
    if (!attached) {
      // Some composers only render the file input (or open the native file
      // dialog) after the attach button is clicked.
      const chooserPromise = page
        .waitForEvent("filechooser", { timeout: SETTLE_MS })
        .catch(() => null)
      const clicked = await page
        .evaluate(clickComposerButtonByLabel, {
          inputSelectors,
          patterns: ["attach", "upload", "添付"],
        })
        .catch(() => false)
      const chooser = await chooserPromise
      if (chooser) {
        await chooser.setFiles(dummyFile)
        attached = true
      } else if (clicked) {
        await page.waitForTimeout(SETTLE_MS)
        attached = await attachViaFileInput()
      }
    }
    if (!attached) return skipped

    const matches = await page.evaluate(observeUploadingMatches, {
      selectors,
      timeoutMs: UPLOAD_OBSERVE_TIMEOUT_MS,
    })
    // Let the upload finish, then remove the attachment from the chat
    // composer so nothing is left behind.
    await waitForNone(page, selectors, UPLOAD_SETTLE_TIMEOUT_MS)
    await page
      .evaluate(clickComposerButtonByLabel, {
        inputSelectors,
        patterns: ["remove", "削除", "取り消"],
      })
      .catch(() => {})
    return { kind: SELECTOR_KIND.UPLOADING, matches }
  } catch {
    return skipped
  }
}

const checkService = async (
  page: Page,
  service: AiServiceJson,
): Promise<ServiceCheckResult> => {
  const base = { id: service.id, name: service.name, url: service.url }
  const inputSelectors = service.inputSelectors ?? []
  const submitSelectors = service.submitSelectors ?? []
  const autoSubmitWhen = service.autoSubmitWhen ?? []
  const uploadingSelectors = service.uploadingSelectors ?? []

  await page.goto(service.url, {
    waitUntil: "domcontentloaded",
    timeout: NAVIGATION_TIMEOUT_MS,
  })

  // Give the SPA a chance to render the composer before judging.
  const inputFound = await waitForAny(page, inputSelectors, INPUT_TIMEOUT_MS)
  const inputGroup: SelectorGroupResult = {
    kind: SELECTOR_KIND.INPUT,
    matches: await matchSelectors(page, inputSelectors),
  }
  const matchSubmit = async () => {
    await waitForAny(page, submitSelectors, SUBMIT_TIMEOUT_MS)
    return matchSelectors(page, submitSelectors)
  }

  if (inputFound) {
    const initial: SelectorGroupResult = {
      kind: SELECTOR_KIND.SUBMIT_INITIAL,
      matches: await matchSubmit(),
    }
    const groups: SelectorGroupResult[] = [inputGroup, initial]
    if (autoSubmitWhen.length > 0) {
      groups.push({
        kind: SELECTOR_KIND.AUTO_SUBMIT_WHEN,
        matches: await matchSelectors(page, autoSubmitWhen),
      })
    }
    // Type into the input so that the submit button switches its state.
    await page.evaluate(
      (sel) => (document.querySelector(sel) as HTMLElement | null)?.focus(),
      inputSelectors.join(", "),
    )
    await page.keyboard.type(DUMMY_TEXT)
    await page.waitForTimeout(SETTLE_MS)
    groups.push({
      kind: SELECTOR_KIND.SUBMIT_AFTER_INPUT,
      matches: await matchSubmit(),
    })
    if (uploadingSelectors.length > 0) {
      groups.push(
        await checkUploading(page, uploadingSelectors, inputSelectors),
      )
    }
    return {
      ...base,
      finalUrl: page.url(),
      pageState: PAGE_STATE.OK,
      groups,
      verdict: decideVerdict(PAGE_STATE.OK, groups),
    }
  }

  const groups: SelectorGroupResult[] = [
    inputGroup,
    {
      kind: SELECTOR_KIND.SUBMIT_INITIAL,
      matches: await matchSelectors(page, submitSelectors),
    },
    { kind: SELECTOR_KIND.SUBMIT_AFTER_INPUT, matches: [], skipped: true },
  ]
  if (autoSubmitWhen.length > 0) {
    groups.push({
      kind: SELECTOR_KIND.AUTO_SUBMIT_WHEN,
      matches: [],
      skipped: true,
    })
  }
  if (uploadingSelectors.length > 0) {
    groups.push({
      kind: SELECTOR_KIND.UPLOADING,
      matches: [],
      skipped: true,
    })
  }

  // The input was not found: classify the page to tell a broken selector
  // from a challenge / login page.
  const snapshot = await page.evaluate(takePageSnapshot, SNAPSHOT_TEXT_LENGTH)
  return classifyResult(
    {
      ...base,
      finalUrl: page.url(),
      pageState: PAGE_STATE.UNCLASSIFIED,
      snapshot,
      groups,
      verdict: decideVerdict(PAGE_STATE.UNCLASSIFIED, groups),
    },
    {
      apiKey: process.env.GEMINI_API_KEY,
      screenshot: {
        mimeType: "image/png",
        data: (await page.screenshot()).toString("base64"),
      },
    },
  )
}

const writeGithubOutput = (results: ServiceCheckResult[]) => {
  const outputPath = process.env.GITHUB_OUTPUT
  if (!outputPath) return
  const has = (...verdicts: string[]) =>
    results.some((r) => verdicts.includes(r.verdict))
  fs.appendFileSync(
    outputPath,
    [
      `broken=${has(VERDICT.FAIL)}`,
      `blocked=${has(VERDICT.BLOCKED, VERDICT.ERROR)}`,
      `broken_services=${results
        .filter((r) => r.verdict === VERDICT.FAIL)
        .map((r) => r.id)
        .join(",")}`,
      "",
    ].join("\n"),
  )
}

const main = async () => {
  const { only, headless } = parseArgs()
  console.log(
    `Page classification: ${process.env.GEMINI_API_KEY ? "Gemini" : "disabled (set GEMINI_API_KEY to use Gemini)"}`,
  )
  const services = (
    JSON.parse(fs.readFileSync(AI_SERVICES_PATH, "utf-8")) as AiServiceJson[]
  ).filter((s) =>
    only ? only.includes(s.id) : !EXCLUDED_SERVICE_IDS.includes(s.id),
  )

  fs.rmSync(OUT_DIR, { recursive: true, force: true })
  fs.mkdirSync(OUT_DIR, { recursive: true })

  // CI always passes --headless; omit it locally to watch the browser.
  const browser = await chromium.launch({
    headless,
    // "chromium" channel uses the new headless mode (full browser), which is
    // harder to tell apart from a normal browser than headless shell.
    channel: "chromium",
    args: ["--disable-blink-features=AutomationControlled"],
  })
  // Headless Chromium advertises "HeadlessChrome" in its UA, which bot
  // protection (e.g. Cloudflare) blocks outright.
  // Real Chrome reports only the major version ("Chrome/151.0.0.0").
  const majorVersion = browser.version().split(".")[0]
  const userAgent = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${majorVersion}.0.0.0 Safari/537.36`
  const context = await browser.newContext({
    userAgent,
    locale: "en-US",
    viewport: { width: 1280, height: 900 },
  })

  const results: ServiceCheckResult[] = []
  for (const service of services) {
    const page = await context.newPage()
    let result: ServiceCheckResult
    try {
      result = await checkService(page, service)
    } catch (e) {
      result = {
        id: service.id,
        name: service.name,
        url: service.url,
        finalUrl: page.url(),
        groups: [],
        verdict: VERDICT.ERROR,
        error: e instanceof Error ? e.message : String(e),
      }
    }
    await page
      .screenshot({ path: path.join(OUT_DIR, `${service.id}.png`) })
      .catch(() => { })
    await page.close()
    console.log(`[${result.verdict}] ${service.name}`)
    results.push(result)
  }
  await browser.close()

  const markdown = toMarkdown(results)
  fs.writeFileSync(
    path.join(OUT_DIR, "result.json"),
    JSON.stringify(results, null, 2),
  )
  fs.writeFileSync(path.join(OUT_DIR, "summary.md"), markdown + "\n")
  console.log("\n" + markdown)
  writeGithubOutput(results)

  // On GitHub Actions the workflow decides how to notify from $GITHUB_OUTPUT,
  // so the exit code is only used for local runs.
  if (
    !process.env.GITHUB_ACTIONS &&
    results.some((r) => r.verdict !== VERDICT.PASS)
  )
    process.exitCode = 1
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
