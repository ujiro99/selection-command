/**
 * Exchange rates for the currency conversion.
 *
 * One table of rates against the US dollar is fetched in the service worker
 * and kept in local storage for a day; amounts are converted locally. The
 * selected text is never sent: only the table is requested.
 */

/** Where a rate table came from, shown in the card. */
export type ExchangeRateSource = "exchangeApi" | "frankfurter"

export type ExchangeRates = {
  /** Date the rates are for, as the source tells it: "2026-12-11". */
  date: string
  /** When it was fetched, in ms since the epoch. */
  fetchedAt: number
  source: ExchangeRateSource
  /** Units of each currency per US dollar, keyed by ISO code; USD is 1. */
  rates: Record<string, number>
}

export type FetchExchangeRatesResult =
  { status: "ok"; data: ExchangeRates } | { status: "error"; message: string }

/** A fetched table is used without asking again for this long. */
export const EXCHANGE_RATES_FRESH_MS = 12 * 60 * 60 * 1000

/** When no table can be fetched, an older one is used up to this age. */
export const EXCHANGE_RATES_STALE_MAX_MS = 7 * 24 * 60 * 60 * 1000

/** Where the rates come from, named and linked in the card. */
export const EXCHANGE_RATE_SOURCES: Record<
  ExchangeRateSource,
  { name: string; url: string }
> = {
  exchangeApi: {
    name: "fawazahmed0/exchange-api",
    url: "https://github.com/fawazahmed0/exchange-api",
  },
  frankfurter: { name: "Frankfurter", url: "https://frankfurter.dev/" },
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  v != null && typeof v === "object" && !Array.isArray(v)

/** Rates keyed by uppercase ISO code, without non-currency entries. */
function normalizeRates(raw: Record<string, unknown>): Record<string, number> {
  const rates: Record<string, number> = {}
  for (const [code, value] of Object.entries(raw)) {
    if (!/^[a-zA-Z]{3}$/.test(code)) continue
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0)
      continue
    rates[code.toUpperCase()] = value
  }
  rates.USD = 1
  return rates
}

/** Whether a stored value is a usable rate table. */
export function isExchangeRates(v: unknown): v is ExchangeRates {
  return (
    isRecord(v) &&
    typeof v.date === "string" &&
    typeof v.fetchedAt === "number" &&
    typeof v.source === "string" &&
    Object.hasOwn(EXCHANGE_RATE_SOURCES, v.source) &&
    isRecord(v.rates)
  )
}

type Endpoint = {
  source: ExchangeRateSource
  url: string
  /** The date and the rates per US dollar, or null if unexpected. */
  parse: (
    json: unknown,
  ) => { date: string; rates: Record<string, unknown> } | null
}

const parseExchangeApi = (json: unknown) =>
  isRecord(json) && typeof json.date === "string" && isRecord(json.usd)
    ? { date: json.date, rates: json.usd }
    : null

/**
 * Tried in order. fawazahmed0/exchange-api needs no key and covers about
 * 200 currencies; its Cloudflare mirror serves the same files when jsDelivr
 * fails. Frankfurter (European Central Bank rates) covers about 30.
 */
const ENDPOINTS: Endpoint[] = [
  {
    source: "exchangeApi",
    url: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json",
    parse: parseExchangeApi,
  },
  {
    source: "exchangeApi",
    url: "https://latest.currency-api.pages.dev/v1/currencies/usd.min.json",
    parse: parseExchangeApi,
  },
  {
    source: "frankfurter",
    url: "https://api.frankfurter.dev/v1/latest?base=USD",
    parse: (json) =>
      isRecord(json) && typeof json.date === "string" && isRecord(json.rates)
        ? { date: json.date, rates: json.rates }
        : null,
  },
]

// Give up on a stalled request so that the next endpoint is tried.
const FETCH_TIMEOUT_MS = 8_000

/**
 * Fetch the rate table from the first endpoint that answers.
 * Runs in the service worker, which can fetch regardless of the page's CORS
 * and CSP.
 */
export async function fetchExchangeRates(
  now: () => number = Date.now,
): Promise<FetchExchangeRatesResult> {
  const errors: string[] = []
  for (const endpoint of ENDPOINTS) {
    try {
      const res = await fetch(endpoint.url, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      })
      if (!res.ok) {
        errors.push(`${endpoint.url}: HTTP ${res.status}`)
        continue
      }
      const parsed = endpoint.parse(await res.json())
      if (parsed == null) {
        errors.push(`${endpoint.url}: unexpected response`)
        continue
      }
      return {
        status: "ok",
        data: {
          date: parsed.date,
          fetchedAt: now(),
          source: endpoint.source,
          rates: normalizeRates(parsed.rates),
        },
      }
    } catch (e) {
      errors.push(`${endpoint.url}: ${String(e)}`)
    }
  }
  return { status: "error", message: errors.join("; ") }
}

/**
 * The amount in another currency, or null when either currency is not in
 * the table.
 */
export function convertAmount(
  rates: ExchangeRates,
  amount: number,
  from: string,
  to: string,
): number | null {
  const fromRate = rates.rates[from]
  const toRate = rates.rates[to]
  if (fromRate == null || toRate == null) return null
  return (amount / fromRate) * toRate
}
