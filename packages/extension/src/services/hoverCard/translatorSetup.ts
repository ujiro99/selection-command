import { logHoverCard } from "./log"
import { toTranslatorLanguage } from "./language"
import type { NavigatorWithUAData } from "@/services/analytics"

/**
 * What the user has to do in the browser before its Translator API can
 * translate:
 * - enableAi: turn on Opera's on-device AI ("Enable Web AI API").
 * - downloadModel: download the model in Opera's settings.
 * - modelDownloading: wait for the model being downloaded.
 */
export type TranslatorSetup = "enableAi" | "downloadModel" | "modelDownloading"

/** Opera's settings page of its AI features. */
export const OPERA_AI_SETTINGS_URL = "opera://settings/ai"

/** Whether the browser is Opera, which names itself in the brands. */
function isOpera(): boolean {
  const nav = globalThis.navigator as NavigatorWithUAData | undefined
  const brands = nav?.userAgentData?.brands
  if (brands != null) return brands.some((b) => /\bOpera\b/.test(b.brand))
  return /\bOPR\//.test(nav?.userAgent ?? "")
}

// A pair that Opera's model translates once it is set up, to tell whether
// the model is not set up, or the target language is not supported.
const REFERENCE_PAIR = { sourceLanguage: "en", targetLanguage: "es" }

const availabilityOf = (pair: {
  sourceLanguage: string
  targetLanguage: string
}): Promise<AIAvailability | null> =>
  Translator!.availability(pair).catch((e) => {
    logHoverCard("availability() failed:", pair, e)
    return null
  })

// The recent checks by target language, shared by the backends of a load.
const CHECK_TTL_MS = 5_000
const checked = new Map<
  string,
  { setup: Promise<TranslatorSetup | null>; at: number }
>()

/**
 * The setup that Opera needs before its Translator API can translate into
 * the target language, or null when none is needed or it is not Opera.
 * Opera exposes the API, but it is "unavailable" until its on-device AI is
 * turned on in its settings, and the model is downloaded there: the API
 * does not download it.
 */
export function translatorSetupNeeded(
  targetLanguage: string,
): Promise<TranslatorSetup | null> {
  if (typeof Translator === "undefined" || !isOpera()) {
    return Promise.resolve(null)
  }
  const target = toTranslatorLanguage(targetLanguage)
  // Shared by the backends of a load, which ask one after the other; not
  // longer, as the user may set it up meanwhile.
  const recent = checked.get(target)
  if (recent && performance.now() - recent.at < CHECK_TTL_MS) {
    return recent.setup
  }
  const setup = checkSetup(target)
  checked.set(target, { setup, at: performance.now() })
  return setup
}

async function checkSetup(target: string): Promise<TranslatorSetup | null> {
  const pair = {
    sourceLanguage: target === "en" ? "es" : "en",
    targetLanguage: target,
  }
  const availability = await availabilityOf(pair)
  const setup = await toSetup(availability)
  logHoverCard("translator setup:", `${pair.sourceLanguage}>${target}`, {
    availability,
    setup,
  })
  return setup
}

async function toSetup(
  availability: AIAvailability | null,
): Promise<TranslatorSetup | null> {
  // Not known: translate as before.
  if (availability == null || availability === "available") return null
  if (availability === "downloading") return "modelDownloading"
  if (availability !== "unavailable") return "downloadModel"
  // Every pair is "unavailable" while the AI is off. When another pair is
  // not, only the target language is not supported: nothing to set up.
  const reference = await availabilityOf(REFERENCE_PAIR)
  return reference === "unavailable" ? "enableAi" : null
}

/** Test-only exports. Do not use in production code. */
export const __test = {
  isOpera,
  clearChecked: () => checked.clear(),
}
