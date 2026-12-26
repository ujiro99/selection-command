import {
  Storage,
  LOCAL_STORAGE_KEY,
  SESSION_STORAGE_KEY,
} from "@/services/storage"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import {
  EXCHANGE_RATES_FRESH_MS,
  EXCHANGE_RATES_STALE_MAX_MS,
  fetchExchangeRates,
  isExchangeRates,
  type ExchangeRates,
  type FetchExchangeRatesResult,
} from "./rates"

const readStored = async (): Promise<ExchangeRates | null> => {
  const stored = await Storage.get<unknown>(LOCAL_STORAGE_KEY.EXCHANGE_RATES)
  return isExchangeRates(stored) ? stored : null
}

// A time in the future was saved while the clock was wrong: not recent.
const isWithin = (time: number, now: number, ms: number) =>
  time <= now && now - time < ms

const isFresh = (rates: ExchangeRates, now: number) =>
  isWithin(rates.fetchedAt, now, EXCHANGE_RATES_FRESH_MS)

// Concurrent requests share one fetch, e.g. when the menu and the window ask
// at the same time.
let inFlight: Promise<FetchExchangeRatesResult> | null = null

/**
 * After a failed fetch, e.g. offline, the next one waits this long: each
 * fetch may try every endpoint with its timeout. An older table is used
 * meanwhile. The time of the failure is in the session storage, as the
 * service worker is stopped sooner than this.
 */
const RETRY_AFTER_MS = 5 * 60 * 1000

/**
 * Service worker: fetch the rate table unless a fresh one is stored, and
 * store it. Returns the stored one when it is fresh.
 */
export function refreshExchangeRates(): Promise<FetchExchangeRatesResult> {
  inFlight ??= (async (): Promise<FetchExchangeRatesResult> => {
    const stored = await readStored()
    if (stored && isFresh(stored, Date.now())) {
      return { status: "ok", data: stored }
    }
    const failedAt = await Storage.get<number | null>(
      SESSION_STORAGE_KEY.EXCHANGE_RATES_FAILED_AT,
    )
    if (failedAt != null && isWithin(failedAt, Date.now(), RETRY_AFTER_MS)) {
      return { status: "error", message: "Failed recently; retrying later" }
    }
    const result = await fetchExchangeRates()
    if (result.status === "ok") {
      // The rates are usable even when they cannot be kept, e.g. when the
      // storage is full.
      await Storage.set(LOCAL_STORAGE_KEY.EXCHANGE_RATES, result.data).catch(
        (e) => console.warn("Failed to store the exchange rates", e),
      )
    } else {
      await Storage.set(
        SESSION_STORAGE_KEY.EXCHANGE_RATES_FAILED_AT,
        Date.now(),
      )
    }
    return result
  })().finally(() => {
    inFlight = null
  })
  return inFlight
}

/**
 * With an older table to use, a new one is waited for only this long: a
 * stalled network takes the timeout of every endpoint. The service worker
 * still stores the new one for the next load.
 */
const REFRESH_WAIT_MS = 3_000

// The menu items of one page share a load.
let pageLoad: Promise<ExchangeRates> | null = null

// The last fresh table, so that each selection does not read the storage.
let loaded: ExchangeRates | null = null

async function load(): Promise<ExchangeRates> {
  const now = Date.now()
  if (loaded && isFresh(loaded, now)) return loaded
  const stored = await readStored()
  if (stored && isFresh(stored, now)) return (loaded = stored)
  // Better a rate of a few days ago, which the card dates, than none.
  const older =
    stored && now - stored.fetchedAt < EXCHANGE_RATES_STALE_MAX_MS
      ? stored
      : null
  let message = "No exchange rates"
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const request = Ipc.send<undefined, FetchExchangeRatesResult>(
      ServiceWorkerCommand.fetchExchangeRates,
    )
    const res = await (older
      ? Promise.race([
          request,
          new Promise<null>((resolve) => {
            timer = setTimeout(() => resolve(null), REFRESH_WAIT_MS)
          }),
        ])
      : request)
    if (res?.status === "ok") return (loaded = res.data)
    if (res?.status === "error") message = res.message
  } catch (e) {
    message = String(e)
  } finally {
    clearTimeout(timer)
  }
  if (older) return older
  throw new Error(message)
}

/**
 * The rate table, for the menu and the hover card window: the stored one
 * while it is fresh, otherwise one the service worker fetches.
 * Throws when there is none to use.
 */
export function loadExchangeRates(): Promise<ExchangeRates> {
  pageLoad ??= load().finally(() => {
    pageLoad = null
  })
  return pageLoad
}

/** Test-only exports. Do not use in production code. */
export const __test = {
  reset() {
    inFlight = null
    pageLoad = null
    loaded = null
  },
}
