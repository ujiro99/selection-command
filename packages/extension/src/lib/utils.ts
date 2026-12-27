import { v7 } from "uuid"

// Import and re-export shared utilities
import { cn, capitalize, isEmpty, sleep } from "@shared"

// Re-export for other files to use
export { cn, capitalize, isEmpty, sleep }
import { APP_ID, KEYBOARD, POPUP_ENABLED } from "@/const"
// Imported from the standalone module (not the barrel) to avoid a cycle back
// into this file through @/services/pageAction.
import { InsertSymbol } from "@/services/pageAction/insertSymbols"
import type { Version, Command, PageRule } from "@/types"
import { isPageActionCommand } from "@/lib/commandGuards"

// cn function is now imported from shared package

// sleep function is now imported from shared package

/**
 * Removes duplicate values from an array and returns a new array containing only unique values.
 *
 * @template T - The type of elements in the array.
 * @param {T[]} arr - The input array from which duplicates will be removed.
 * @returns {T[]} A new array containing only the unique values from the input array.
 */
export function unique<T>(arr: T[]): T[] {
  return [...new Set(arr)]
}

export function escapeJson(str: string) {
  return JSON.stringify(str).slice(1, -1)
}

/**
 * Check if the string is a valid SVG.
 */
export const isValidSVG = (text: string): boolean => {
  return text.trim().startsWith("<svg") && text.trim().endsWith("</svg>")
}

/**
 * Check if the string is empty.
 */
// isEmpty function is now imported from shared package

/**
 * Check if the value is a string.
 */
export function isValidString(val: unknown): val is string {
  return typeof val === "string" && val.length > 0
}

/**
 * Returns the website a command targets, or undefined when it has none.
 * Lives here rather than in favicon.ts so callers can name a command's target
 * without pulling in the Public Suffix List that module carries.
 */
export function getCommandTargetUrl(command: Command): string | undefined {
  if (isPageActionCommand(command)) {
    return command.pageActionOption?.startUrl
  }
  return command.searchUrl
}

export function isPopup(elm: Element): boolean {
  if (elm == null) return false
  if (elm.id === APP_ID) return true
  if (elm.nodeName === "body") return false
  return isPopup(elm.parentElement as Element)
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255
  g /= 255
  b /= 255

  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  let h = 0,
    s = 0,
    l = (max + min) / 2

  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0)
        break
      case g:
        h = (b - r) / d + 2
        break
      case b:
        h = (r - g) / d + 4
        break
    }
    h /= 6
  }
  return [h * 360, s * 100, l * 100]
}

function hexToRgb(hex: string): [number, number, number] {
  const bigint = parseInt(hex.slice(1), 16)
  const r = (bigint >> 16) & 255
  const g = (bigint >> 8) & 255
  const b = bigint & 255
  return [r, g, b]
}

export function hexToHsl(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex)
  return rgbToHsl(r, g, b)
}

/**
 * Capitalize the first letter of each word in a string.
 *
 * @param {string} phrase The string to capitalize.
 * @returns {string} The capitalized string.
 */
// capitalize function is now imported from shared package

/**
 * Whether the page rule, if any, lets the menu show on the page.
 */
export function isPopupAllowed(pageRule: PageRule | undefined): boolean {
  return pageRule == null || pageRule.popupEnabled === POPUP_ENABLED.ENABLE
}

/**
 * Check if the user is using a Mac.
 * @returns {boolean} True if the user is using a Mac.
 */
export function isMac(): boolean {
  return navigator.userAgent.indexOf("Mac") !== -1
}

/**
 * Whether the user made the event, rather than a script, e.g. a running page
 * action.
 */
export function isUserEvent(e: Event): boolean {
  return e.isTrusted
}

/**
 * Check whether the modifier key of the setting is pressed in the event.
 * On Mac, CTRL also matches the Command (meta) key.
 */
export function isModifierPressed(
  key: string | undefined,
  e: MouseEvent,
): boolean {
  switch (key) {
    case KEYBOARD.SHIFT:
      return e.shiftKey
    case KEYBOARD.CTRL:
      return e.ctrlKey || (isMac() && e.metaKey)
    case KEYBOARD.ALT:
      return e.altKey
    case KEYBOARD.META:
      return e.metaKey
    default:
      return false
  }
}

export enum VersionDiff {
  New = 1,
  Same = 0,
  Old = -1,
}

/**
 * Compare the version of the settings.
 *
 * @param {Version} a The version to compare.
 * @param {Version} b The version to compare.
 * @returns {VersionDiff} The result of the comparison.
 *   If a > b, return VersionDiff.New.
 *   If a < b, return VersionDiff.Old.
 */
export function versionDiff(a: Version, b: Version): VersionDiff {
  if (!a || !b) {
    return VersionDiff.Old
  }
  const aVer = a.split(".").map((v) => Number.parseInt(v))
  const bVer = b.split(".").map((v) => Number.parseInt(v))
  for (let i = 0; i < aVer.length; i++) {
    if (aVer[i] === bVer[i]) {
      continue
    }
    return aVer[i] > bVer[i] ? VersionDiff.New : VersionDiff.Old
  }
  return VersionDiff.Same
}

export const onHover = (
  func: (val: any) => void,
  enterVal: any,
  leaveVal?: any,
) => {
  if (typeof enterVal === "string" && leaveVal === undefined) {
    leaveVal = ""
  } else if (typeof enterVal === "boolean" && leaveVal === undefined) {
    leaveVal = !enterVal
  }
  return {
    onMouseEnter: () => func(enterVal),
    onMouseLeave: () => func(leaveVal),
  }
}

/**
 * Convert an enum to an array.
 * @param {any} e The enum to convert.
 * @returns {string[]} The array of the enum.
 */
export function e2a(e: any): string[] {
  return Object.values(e)
}

/**
 * Convert hyphen to underscore.
 *
 * @param {string} input The string to convert.
 * @returns {string} The converted string.
 */
export function hyphen2Underscore(input: string): string {
  if (!input || typeof input !== "string") {
    return input
  }
  return input.replace(/-/g, "_")
}

/**
 * Generate a random ID.
 * @returns {string} The random ID.
 */
export function generateRandomID(): string {
  return Math.random().toString(36).substring(2, 11)
}

export function generateId(): string {
  return v7()
}

export function isUUIDv7(id: unknown): boolean {
  if (id == null || typeof id !== "string") return false
  return /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    id,
  )
}

/**
 * Interpolate a string with variables.
 * @param {string} template The template string.
 * @param {object} variables The variables to interpolate.
 * @returns {string} The interpolated string.
 */
export function safeInterpolate(
  template: string,
  variables: { [key: string]: string },
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (match, variableName) => {
    if (Object.prototype.hasOwnProperty.call(variables, variableName)) {
      return variables[variableName]
    }
    return match
  })
}

/**
 * Truncates a string to a specified maximum length
 * @param str - The string to truncate
 * @param maxLength - Maximum length of the string (default: 100)
 * @param suffix - String to append at the end when truncated (default: '...')
 * @return The truncated string
 */
export function truncate(
  str: string,
  maxLength: number = 100,
  suffix: string = "...",
): string {
  // Return the original string if it's already shorter than or equal to the maximum length
  if (str.length <= maxLength) {
    return str
  }
  // Truncate the string to (maxLength - suffix.length) and append the suffix
  return str.slice(0, maxLength - suffix.length) + suffix
}

/**
 * Truncates a string to a specified maximum length by omitting its middle,
 * so that both the beginning and the end remain (e.g. the host and the last
 * path segment of a URL).
 * @param str - The string to truncate
 * @param maxLength - Maximum length of the string including the separator
 * @param separator - String to insert in place of the omitted part (default: '...')
 * @return The truncated string
 */
export function truncateMiddle(
  str: string,
  maxLength: number,
  separator: string = "...",
): string {
  if (str.length <= maxLength) {
    return str
  }
  const keep = maxLength - separator.length
  // Keep one more character at the beginning when the length is odd.
  const head = Math.ceil(keep / 2)
  const tail = keep - head
  return str.slice(0, head) + separator + (tail > 0 ? str.slice(-tail) : "")
}

/**
 * Check if the string exceeds a specified byte size.
 * @param str - The string to check.
 * @param byte - The byte size to check against.
 * @returns {boolean} True if the string exceeds the byte size, false otherwise.
 */
export function isOverBytes(str: string, byte: number): boolean {
  const encoder = new TextEncoder()
  const byteLength = encoder.encode(str).length
  return byteLength > byte
}

/**
 * Check if the current execution context is a service worker.
 * @returns {boolean} True if the current execution context is a service worker, false otherwise.
 */
export function isServiceWorker(): boolean {
  if (typeof window !== "undefined" && typeof document !== "undefined") {
    return false
  }
  if (typeof self !== "undefined" && typeof window === "undefined") {
    return true
  }
  return false
}

/**
 * Check if the variable name collides with a built-in placeholder.
 * Placeholders are substituted by exact name, so only an exact match collides.
 * @param {string} name The variable name to check.
 * @returns {boolean} True if the name is reserved for a built-in placeholder.
 */
export function isReservedVariableName(name: string): boolean {
  return Object.values(InsertSymbol).includes(name)
}

const SCROLL_OFFSET = 80

/**
 * Smoothly scrolls the page so that the element matching `selector` is visible,
 * accounting for a fixed header offset.
 */
export function scrollToSelector(selector: string): void {
  if (!selector) return
  const elm = document.querySelector(selector)
  if (elm == null) return
  const targetPosition =
    elm.getBoundingClientRect().top + window.scrollY - SCROLL_OFFSET
  window.scrollTo({ top: targetPosition, behavior: "smooth" })
}

/**
 * Whether the pointer is on the extension's UI in the page, e.g. the menu or
 * a result: all of it is in the shadow root of one host.
 */
export const isPointerOnPopup = (): boolean =>
  document.getElementById(APP_ID)?.matches(":hover") === true
