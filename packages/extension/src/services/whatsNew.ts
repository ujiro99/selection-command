import { UTM_MEDIUM, UTM_SOURCE, withUtmParams } from "@shared"
import { NEW_HUB_URL, SCREEN, VERSION } from "@/const"
import {
  ANALYTICS_EVENTS,
  sendEvent,
  toErrorMessageParam,
} from "@/services/analytics"

/**
 * URL of the Hub's What's New page, scrolled to the section of `version`.
 * The language-less path lets the Hub pick the language from its cookie or
 * `Accept-Language`; the fragment survives that redirect (#563).
 */
export const getWhatsNewUrl = (version: string): string => {
  const url = withUtmParams(`${NEW_HUB_URL}/whats-new`, {
    source: UTM_SOURCE.EXTENSION,
    medium: UTM_MEDIUM.LINK,
    campaign: "whats-new",
  })
  return `${url}#v${version}`
}

/**
 * The "major.minor" part of a version string, or undefined when it does not
 * start with two numeric components.
 */
const toMinorVersion = (version: string): string | undefined => {
  const match = /^(\d+)\.(\d+)(?:\D|$)/.exec(version)
  if (!match) return undefined
  return `${Number(match[1])}.${Number(match[2])}`
}

/**
 * Whether an update from `previousVersion` to `currentVersion` should show
 * the What's New page. Only a change of the major or minor version counts:
 * patch releases contain bug fixes only, so they do not open the page
 * (#649). A downgrade across minor versions (e.g. a rollback on the store)
 * still lands on the installed version's notes. Reloading the same version
 * (e.g. an unpacked build during development) does not count.
 * Versions that cannot be parsed fall back to a plain inequality check.
 */
export const shouldShowWhatsNew = (
  previousVersion: string | undefined,
  currentVersion: string,
): boolean => {
  if (!previousVersion) return false
  const previousMinor = toMinorVersion(previousVersion)
  const currentMinor = toMinorVersion(currentVersion)
  if (previousMinor === undefined || currentMinor === undefined) {
    return previousVersion !== currentVersion
  }
  return previousMinor !== currentMinor
}

/**
 * Open the What's New page after an update, if the version has changed.
 * Never throws, so a failure here does not break the rest of onInstalled.
 */
export const openWhatsNewTab = async (
  previousVersion: string | undefined,
): Promise<void> => {
  if (!shouldShowWhatsNew(previousVersion, VERSION)) return
  try {
    await chrome.tabs.create({ url: getWhatsNewUrl(VERSION) })
    sendEvent(
      ANALYTICS_EVENTS.WHATS_NEW_TAB_OPENED,
      { success: "true", previous_version: previousVersion },
      SCREEN.SERVICE_WORKER,
    )
  } catch (error) {
    console.error("Failed to open the What's New tab:", error)
    sendEvent(
      ANALYTICS_EVENTS.WHATS_NEW_TAB_OPENED,
      {
        success: "false",
        previous_version: previousVersion,
        error_message: toErrorMessageParam(error),
      },
      SCREEN.SERVICE_WORKER,
    )
  }
}
