import { Storage, LOCAL_STORAGE_KEY } from "@/services/storage"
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

const isFresh = (rates: ExchangeRates, now: number) =>
  now - rates.fetchedAt < EXCHANGE_RATES_FRESH_MS

// Concurrent requests share one fetch, e.g. when the menu and the window ask
// at the same time.
let inFlight: Promise<FetchExchangeRatesResult> | null = null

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
    const result = await fetchExchangeRates()
    if (result.status === "ok") {
      await Storage.set(LOCAL_STORAGE_KEY.EXCHANGE_RATES, result.data)
    }
    return result
  })().finally(() => {
    inFlight = null
  })
  return inFlight
}

export class ExchangeRatesUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ExchangeRatesUnavailableError"
  }
}

// The menu items of one page share a load.
let pageLoad: Promise<ExchangeRates> | null = null

async function load(): Promise<ExchangeRates> {
  const stored = await readStored()
  const now = Date.now()
  if (stored && isFresh(stored, now)) return stored
  let message = "No exchange rates"
  try {
    const res = await Ipc.send<undefined, FetchExchangeRatesResult>(
      ServiceWorkerCommand.fetchExchangeRates,
    )
    if (res?.status === "ok") return res.data
    if (res?.status === "error") message = res.message
  } catch (e) {
    message = String(e)
  }
  // Better a rate of a few days ago, which the card dates, than none.
  if (stored && now - stored.fetchedAt < EXCHANGE_RATES_STALE_MAX_MS) {
    return stored
  }
  throw new ExchangeRatesUnavailableError(message)
}

/**
 * The rate table, for the menu and the hover card window: the stored one
 * while it is fresh, otherwise one the service worker fetches.
 * Throws ExchangeRatesUnavailableError when there is none to use.
 */
export function loadExchangeRates(): Promise<ExchangeRates> {
  pageLoad ??= load().finally(() => {
    pageLoad = null
  })
  return pageLoad
}
